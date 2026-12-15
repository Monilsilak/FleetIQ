# FleetIQ - Smart Vehicle Rental & Fleet Intelligence Platform

MERN + Redux Toolkit/RTK Query + JWT (refresh rotation, RBAC) + Razorpay + Docker.

## 1. Start everything

```bash
cp .env.example .env          # edit secrets (see section 6)
docker compose up --build     # first run takes a few minutes
```

In a second terminal, load demo data (once the backend is healthy):

```bash
docker compose exec backend npm run seed
```

- App: http://localhost:8080
- API: http://localhost:5000/api (also proxied at http://localhost:8080/api)

Demo logins (created by the seed):

| Role | Email | Password |
|---|---|---|
| Admin | admin@fleet.test | Admin@123 |
| Inspector | inspector@fleet.test | Inspector@123 |
| Customer (KYC verified) | customer@fleet.test | Customer@123 |
| Customer (KYC pending) | pending@fleet.test | Customer@123 |

Note: `npm run seed` wipes all collections first. Do not run it against real data.

## 2. Local development (without Docker for the apps)

MongoDB must be a replica set (booking transactions need it). Easiest: run only Mongo from compose.

```bash
docker compose up -d mongo mongo-init
cd server && npm install && MONGO_URI="mongodb://localhost:27017/fleet_rental?replicaSet=rs0&directConnection=true" npm run seed && npm run dev
cd client && npm install && npm run dev      # http://localhost:5173, proxies /api to :5000
```

## 3. Verify the API

```bash
# Health
curl -s localhost:5000/api/health

# Login (stores refresh cookie in jar.txt)
curl -s -c jar.txt -H 'Content-Type: application/json' \
  -d '{"email":"customer@fleet.test","password":"Customer@123"}' localhost:5000/api/auth/login

# Refresh rotation: works once per cookie...
curl -s -b jar.txt -c jar.txt -X POST localhost:5000/api/auth/refresh
# ...replaying the OLD cookie is detected as reuse (401 REFRESH_REUSED) and revokes the family.

# Price simulator (public)
curl -s -H 'Content-Type: application/json' localhost:5000/api/vehicles/simulate \
  -d '{"vehicleId":"<id from GET /api/vehicles>","startAt":"2026-12-20T10:00:00Z","endAt":"2026-12-21T16:00:00Z","estimatedKm":500,"insuranceTier":"Standard"}'
```

### Overlap-proof booking

Log in as the customer, create a booking, then repeat the same request from a second terminal at the same time
(or with an overlapping window). Exactly one succeeds; the others return `409 BOOKING_OVERLAP`.
The turnaround buffer is enforced: a window starting inside `endAt + bufferMinutes` of an existing booking is also rejected.

### Document / maintenance watchdog

Seed vehicle `GJ06XX9001` has expired insurance and `GJ06XX9002` is past its service km. Both show `rentable: false`
and `POST /api/bookings` for them returns `409 VEHICLE_BLOCKED`.

## 4. Test Razorpay

### Simulated mode (default, no keys)
Leave `RAZORPAY_KEY_ID/SECRET` empty. The checkout shows a "Test mode payment" dialog; the server issues `order_SIM...` ids and
accepts only the simulated signature. The backend log prints `Razorpay mode: SIMULATED`.

### Real Razorpay test mode
1. Put your **test** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` in `.env`, then `docker compose up -d --build`.
2. Pay with Razorpay test cards. The server recomputes the amount in paise and verifies the HMAC-SHA256 signature.
3. Webhook: in the Razorpay dashboard add `https://<public-host>/api/payments/razorpay/webhook`
   (use a tunnel such as ngrok locally), set a secret, copy it to `RAZORPAY_WEBHOOK_SECRET`, and enable
   `order.paid`, `payment.captured`, `payment.failed`, `refund.processed`.

### Test the webhook by hand (real secret configured)

```bash
BODY='{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_TEST1","order_id":"<razorpayOrderId of an unpaid booking>"}}}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$RAZORPAY_WEBHOOK_SECRET" | sed 's/^.* //')
curl -s -X POST localhost:5000/api/payments/razorpay/webhook \
  -H "X-Razorpay-Signature: $SIG" -H "X-Razorpay-Event-Id: evt_demo_1" -d "$BODY"
# Sending the same event id again returns {"duplicate":true} (idempotent). A wrong signature returns 400.
```

Without a webhook secret and with `NODE_ENV` not set to `production` (local dev), the signature `simulated_signature` is accepted.

## 4b. Adding vehicles (admin) and photo uploads

Sign in as **admin** and open **Manage fleet** in the top bar.

- **Add vehicle:** fill in plate, branch, make/model, fuel type (EV shows battery, range and connector fields), pricing,
  and insurance / PUC / permit expiry dates. Use the **Vehicle photo** box to upload a picture (JPG, PNG or WEBP).
- **Edit:** change any field, replace the photo, or tick "Remove current photo". The old image file is deleted from disk.
- **Retire / Reactivate:** hides the vehicle from customers. A vehicle with upcoming or active bookings cannot be retired.
- Plate numbers are stored upper-case without spaces and must be unique.
- API: `POST /api/vehicles` and `PATCH /api/vehicles/:id` accept `multipart/form-data` (file field `image`) or JSON.
  `GET /api/vehicles/admin/list` returns all vehicles including retired ones.

**Pickup / return photos.** Photos are resized to at most 1600 px (JPEG) in the browser before upload, so six phone photos
upload in a couple of seconds even on mobile data. The server also checks the real file type (not just the extension),
limits each file to 10 MB, and deletes any saved files if the request fails. HEIC photos from iPhones are converted to JPEG
by Safari; on browsers that cannot read HEIC, set the iPhone camera to "Most Compatible".

If images show as broken after an upgrade, rebuild the frontend image: `docker compose up -d --build`
(the nginx config now serves `/uploads/` correctly and allows request bodies up to 60 MB).

## 4c. Managing branches and users (admin)

Admins get two more items in the top bar: **Branches** and **Users**.

**Branches**
- Add a branch with name, unique code, city, address, latitude/longitude (used to find nearby EV chargers),
  opening hours and the default turnaround buffer between trips.
- Edit, deactivate or activate a branch. A branch that still has non-retired vehicles cannot be deactivated.
- Delete works only for a branch with no vehicles, users or bookings (deactivate it instead).
- Cards show how many vehicles and staff each branch has.

**Users**
- Filter by role and status, or search by name, email or phone.
- **Add user** creates an admin, inspector or customer with a password (a generator button makes a strong one).
  Use this to onboard staff; public sign-up only creates customers.
- **Edit** name, phone, role and branch, or deactivate and reactivate an account.
- **Password** sets a new password for any user (there is no self-service password change or email reset yet).
- Safety rules enforced on the server: you cannot demote or deactivate yourself, and the last active admin cannot be removed.
  Deactivating a user, changing a role or resetting a password signs that user out of every device.
- API (admin only): `GET/POST /api/admin/branches`, `PATCH/DELETE /api/admin/branches/:id`,
  `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id`, `POST /api/admin/users/:id/reset-password`.

## 4d. Hosting (Netlify + Render + Atlas + Cloudinary)

See **DEPLOYMENT.md** for the full step-by-step guide. What is included for it:

- `render.yaml` Render Blueprint for the API (Docker) and `client/netlify.toml` + `client/scripts/make-redirects.mjs` for the Netlify site (Netlify forwards `/api` and `/uploads` to Render so login cookies stay same-site).
- **Cloudinary storage.** Set `CLOUDINARY_URL` and photos go to Cloudinary instead of local disk; leave it empty and local Docker keeps using the `uploads_data` volume.
- **Private KYC documents.** They are never served as public files (`/uploads/kyc` returns 404). Admin and inspectors open them through `GET /api/kyc/:userId/documents/:docId/file`, and the owner can too. In Cloudinary they are stored as `authenticated` assets.
- **Startup checks.** With `NODE_ENV=production` and an `https` `CLIENT_URL`, the server refuses to start on missing, short, placeholder or identical JWT secrets. On a local `http://localhost` run it only warns.
- **First admin without the seed.** Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` and an admin is created once, only if no admin exists. Or run `npm run create-admin -- you@example.com "Password123" "Your Name"` from `server/` (add `--reset` to change an existing account).
- **Seed safety.** `npm run seed` now refuses to run when users already exist; use `npm run seed -- --force` to wipe on purpose.

## 5. End-to-end walkthrough

1. Customer: Vehicles -> pick dates -> open a car -> see the live itemised quote -> Reserve -> Pay (slot held 15 min).
2. Inspector/Admin: Bookings -> **Pickup check** (6 photos, odometer, fuel/battery) -> **Hand over**.
3. Dashboard shows the active trip, the 48h turnaround timeline and any late-return alert with a standby vehicle.
4. Return: **Return check** -> **Complete** -> suggested deductions -> **Settle deposit** (partial/full Razorpay refund).
5. Compare: before/after viewer with distance, fuel/battery delta, new damage and extra charges.
6. KYC: new customer uploads documents -> staff approves in the KYC queue -> customer can book.
7. Fleet tools: challan matcher (plate + timestamp -> renter) and maintenance scheduling.

## 6. Production hardening checklist

- Replace both JWT secrets with long random values (`openssl rand -hex 48`); never reuse them across environments.
- Serve over HTTPS behind a TLS-terminating proxy. Set `CLIENT_URL` to the https origin so the refresh cookie gets `Secure`.
  Keep API and UI on one origin (as nginx does here) so the `SameSite=Strict` cookie works.
- Set `RAZORPAY_WEBHOOK_SECRET`. In production with no secret the webhook rejects every request (the `simulated_signature` shortcut works only when `NODE_ENV` is not `production`).
- Do not publish port 5000 or Mongo to the internet; remove the `5000:5000` mapping and add Mongo auth (`MONGO_INITDB_ROOT_*`) plus TLS.
- Use a real replica set (3 nodes or Atlas) rather than the single-node dev replica set.
- The rate limiter and external-API cache are in-memory; use Redis if you run more than one backend replica.
- KYC documents are no longer public (they are served only through the authenticated KYC route, and are `authenticated` assets in Cloudinary).
  Vehicle and inspection photos are still ordinary public image URLs. For real KYC data also add malware scanning and retention rules.
- Add database backups for `mongo_data` and `uploads_data`, log shipping and alerting on `/api/health`.
- Refund and deposit actions are admin-only by design; review who holds the admin role.
- Pricing weekend/peak rules are in `server/src/services/pricingService.js` and use server local time; set `TZ` for your region.

## 7. Layout

```
client/   React (Vite) + Redux Toolkit + RTK Query + Tailwind + Recharts, served by nginx
server/   Express + Mongoose; src/{models,services,controllers,routes,middleware}
docker-compose.yml, .env.example
```
