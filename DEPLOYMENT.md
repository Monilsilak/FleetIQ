# Hosting FleetIQ: GitHub + MongoDB Atlas + Cloudinary + Render + Netlify

```
Browser --> Netlify (React site)
              |  /api/* and /uploads/*  forwarded by Netlify (same-site, so login cookies work)
              v
           Render (Express API, Docker) --> MongoDB Atlas (data)
                                        --> Cloudinary (photos, KYC documents)
```
All five services have free tiers. Do the steps in this order. Total time: about 45 minutes.

> Test locally first (`docker compose up --build`, see README). Hosting adds new places for things to go wrong, so it helps to know the app itself works.

---

## 0. What you need
- A GitHub, MongoDB Atlas, Cloudinary, Render and Netlify account (sign up with GitHub where offered).
- Git installed.
- Two random secrets. Make them in PowerShell (run twice, keep both results):
  ```
  [Convert]::ToBase64String((1..48 | % { Get-Random -Maximum 256 }) -as [byte[]])
  ```
  (Render can also generate them for you in step 4.)

## 1. Put the code on GitHub (private repo)
```
cd fleet-rental
git init
git add .
git status          # check: no .env, no node_modules, no uploads-backup
git commit -m "FleetIQ"
```
Create a **private** repository on github.com (no README), then:
```
git remote add origin https://github.com/<you>/<repo>.git
git branch -M main
git push -u origin main
```

## 2. MongoDB Atlas (database)
1. Create a free **M0** cluster (pick a region near Render's, e.g. Singapore).
2. **Database Access** > Add user > username + strong password (avoid `@ : / #` in the password, or URL-encode them).
3. **Network Access** > Add IP address > **Allow access from anywhere** (`0.0.0.0/0`). Render's free service has no fixed IP.
4. **Connect** > Drivers > copy the string and add the database name before the `?`:
   ```
   mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/fleet_rental?retryWrites=true&w=majority
   ```
   Atlas is a replica set, so booking transactions work.

## 3. Cloudinary (photos and KYC documents)
1. Create a free account. On the dashboard copy **Cloud name**, **API Key**, **API Secret**.
2. Build one value: `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`
3. Vehicle and inspection photos are stored as normal images. KYC documents are stored as **authenticated** assets (not reachable by URL) and are only shown through the app to the owner and staff.

## 4. Render (backend)
1. Render dashboard > **New > Blueprint** > connect your GitHub repo. It reads `render.yaml` and proposes the `fleetiq-api` service.
   (Or: New > Web Service > Docker, Dockerfile path `./server/Dockerfile`, Docker context `./server`, health check path `/api/health`.)
2. Fill in the variables it asks for:

| Variable | Value |
|---|---|
| `MONGO_URI` | the Atlas string from step 2 |
| `CLOUDINARY_URL` | from step 3 |
| `CLIENT_URL` | your Netlify address with **https**, no trailing slash. You don't have it yet: type `https://placeholder.netlify.app` now and fix it in step 6 |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | generated automatically by the blueprint (or paste your two secrets; they must differ) |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | the first admin login you want (password 8+ characters) |
| `RAZORPAY_*` | leave empty for simulated payments (see step 8) |

3. Deploy. When it is live, open `https://<your-service>.onrender.com/api/health`. You should see `"status":"ok"` and `"db":"connected"`.
4. In the **Logs** you should see `[storage] Cloudinary` and `[bootstrap] First admin created`.

The server **refuses to start** with a clear message if the JWT secrets are missing, short or placeholders, so a misconfiguration can't silently ship.

## 5. Netlify (frontend)
1. Netlify > **Add new site > Import an existing project** > pick the repo.
2. Settings:
   - **Base directory:** `client`
   - Build command and publish directory are read from `client/netlify.toml` (`npm run build && node scripts/make-redirects.mjs`, `dist`).
3. **Environment variables:**

| Variable | Value |
|---|---|
| `RENDER_API_URL` | `https://<your-service>.onrender.com` (no trailing slash, no `/api`) |
| `VITE_RAZORPAY_KEY_ID` | optional, your Razorpay **test** Key ID |

4. Deploy. Your site address looks like `https://something.netlify.app` (you can rename it in Site configuration).

## 6. Tell the backend the Netlify address
Back in Render > the service > **Environment**: set `CLIENT_URL` to the exact Netlify address (`https://something.netlify.app`, no trailing slash). Render redeploys automatically.

This must match exactly: the API only accepts requests from that origin, and it also decides whether the login cookie is marked `Secure`.

## 7. First login
Open the Netlify site and sign in with the `BOOTSTRAP_ADMIN_*` email and password. Then:
1. In Render, **delete** `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`. (It is harmless to leave them, because it only runs when no admin exists, but there is no reason to keep a password there.)
2. Create branches (**Branches**), staff (**Users**) and vehicles (**Manage fleet**) from the admin pages.

### Optional: load the demo data instead
This wipes the Atlas `fleet_rental` database and creates demo accounts with **publicly known passwords** (`admin@fleet.test / Admin@123` ...). Only do it for a throw-away demo, and change those passwords afterwards from **Users**.
```
cd server
npm install
$env:MONGO_URI="mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/fleet_rental"   # PowerShell
npm run seed -- --force
```
The demo customers' KYC records point at files that don't exist, so "View" on those shows "file missing". Real uploads work normally.

## 8. Razorpay (optional)
- Without keys, checkout runs in **simulated mode** (no money, a "Test mode payment" dialog). This is fine for a portfolio demo.
- Real test mode: in Razorpay (Test Mode) copy Key ID and Key Secret into Render `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, and the Key ID into Netlify `VITE_RAZORPAY_KEY_ID`. Then redeploy both.
- Webhook: Razorpay > Settings > Webhooks > URL `https://<your-service>.onrender.com/api/payments/razorpay/webhook` (use the Render address directly, not Netlify), pick a secret, and put the same secret in Render as `RAZORPAY_WEBHOOK_SECRET`. Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.

## 9. Free-tier behaviour you should know
- **Render sleeps after 15 minutes without traffic.** The next visit waits 30-60 seconds, and Netlify cuts proxied requests off at about 26 seconds, so the first click can show an error. Reload and it works. To avoid it, create a free monitor at uptimerobot.com that requests `https://<your-service>.onrender.com/api/health` every 5 minutes (Render's free instance-hours are enough for one service).
- Atlas M0 and Cloudinary free have storage and bandwidth limits. Plenty for a demo.

## 10. Updating the live site
Change code, then:
```
git add .
git commit -m "describe the change"
git push
```
Render and Netlify rebuild automatically on every push to `main`.

## Troubleshooting
| Symptom | Cause and fix |
|---|---|
| Render logs `Refusing to start. Fix these environment variables` | A JWT secret is missing, under 32 characters or a placeholder, or both are equal. Set two different random values. |
| Render logs `MongoServerSelectionError` | Atlas Network Access doesn't allow `0.0.0.0/0`, or the password in `MONGO_URI` has unescaped special characters. |
| Netlify build fails with `Missing environment variable RENDER_API_URL` | Add it in Netlify environment variables and redeploy. |
| Site loads but every request fails or login says "Failed to fetch" | `RENDER_API_URL` is wrong, or Render is asleep (wait a minute and reload). |
| Login works, then you are signed out on refresh | `CLIENT_URL` on Render doesn't exactly equal your Netlify address (check `https`, no trailing slash). |
| Image upload says "Could not store the file" | `CLOUDINARY_URL` is wrong. Check the key, secret and cloud name. |
| Photos disappear after a redeploy | Cloudinary is not configured, so files went to Render's temporary disk. |
| Razorpay webhook returns 400/401 | `RAZORPAY_WEBHOOK_SECRET` differs from the one in the Razorpay dashboard, or the URL points at Netlify instead of Render. |

## Before real customers (this is still a portfolio-grade deployment)
- Never commit `.env`. Use long unique secrets and rotate them if they leak.
- KYC files are private and only reach the owner and staff, but you are still storing identity documents. Check the data-protection rules that apply to you and add a privacy policy before collecting real IDs.
- There is no email or SMS, no password-reset email and no automated test suite. Admins reset passwords from **Users**.
- The rate limiter and cache are per-instance (fine for one Render service).
- Set up Atlas backups (paid tiers) or export with `mongodump` regularly.
