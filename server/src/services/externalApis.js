import crypto from 'crypto';
import { env } from '../config/env.js';

/** Tiny TTL cache (in-memory). */
const cache = new Map();
async function cached(key, ttlMs, loader) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return { ...hit.value, cached: true };
  const value = await loader();
  cache.set(key, { value, exp: Date.now() + ttlMs });
  return { ...value, cached: false };
}

async function fetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

const hashNum = (s) => parseInt(crypto.createHash('md5').update(s).digest('hex').slice(0, 8), 16);

// ---------------- Maps / Distance Matrix ----------------
export async function getRouteDistance(origin, destination) {
  const key = `dist:${origin.toLowerCase()}|${destination.toLowerCase()}`;
  return cached(key, 6 * 3600 * 1000, async () => {
    if (env.maps.googleKey) {
      try {
        const url =
          'https://maps.googleapis.com/maps/api/distancematrix/json?units=metric' +
          `&origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(destination)}&key=${env.maps.googleKey}`;
        const j = await fetchJson(url);
        const el = j.rows?.[0]?.elements?.[0];
        if (el?.status === 'OK') {
          return { distanceKm: Math.round(el.distance.value / 100) / 10, durationMin: Math.round(el.duration.value / 60), source: 'google' };
        }
      } catch (e) {
        console.warn('[maps] falling back to mock:', e.message);
      }
    }
    // Deterministic mock so the UI behaves consistently without API keys.
    const km = 20 + (hashNum(origin.toLowerCase() + destination.toLowerCase()) % 380);
    return { distanceKm: km, durationMin: Math.round((km / 55) * 60), source: 'mock' };
  });
}

// ---------------- EV chargers ----------------
export async function getNearbyChargers(lat, lng, radiusKm = 25) {
  const key = `chg:${lat.toFixed(2)},${lng.toFixed(2)},${radiusKm}`;
  return cached(key, 30 * 60 * 1000, async () => {
    if (env.chargers.openChargeMapKey) {
      try {
        const url =
          `https://api.openchargemap.io/v3/poi/?output=json&latitude=${lat}&longitude=${lng}` +
          `&distance=${radiusKm}&distanceunit=KM&maxresults=10&compact=true&verbose=false&key=${env.chargers.openChargeMapKey}`;
        const j = await fetchJson(url);
        return {
          source: 'openchargemap',
          stations: j.map((p) => ({
            id: String(p.ID),
            name: p.AddressInfo?.Title,
            address: [p.AddressInfo?.AddressLine1, p.AddressInfo?.Town].filter(Boolean).join(', '),
            lat: p.AddressInfo?.Latitude,
            lng: p.AddressInfo?.Longitude,
            distanceKm: p.AddressInfo?.Distance != null ? Math.round(p.AddressInfo.Distance * 10) / 10 : null,
            powerKw: Math.max(0, ...(p.Connections || []).map((c) => c.PowerKW || 0)) || null,
            connectors: [...new Set((p.Connections || []).map((c) => c.ConnectionTypeID).filter(Boolean).map(String))],
          })),
        };
      } catch (e) {
        console.warn('[chargers] falling back to mock:', e.message);
      }
    }
    const base = hashNum(`${lat.toFixed(1)},${lng.toFixed(1)}`);
    const types = ['CCS2', 'Type2', 'CHAdeMO', 'Bharat AC-001'];
    return {
      source: 'mock',
      stations: Array.from({ length: 5 }, (_, i) => ({
        id: `mock-${base % 1000}-${i}`,
        name: `FastCharge Hub ${i + 1}`,
        address: `Sector ${((base >> i) % 40) + 1}, Highway Plaza`,
        lat: lat + ((i - 2) * 0.02),
        lng: lng + (((base >> (i + 3)) % 5) - 2) * 0.02,
        distanceKm: Math.round((2 + i * 4.5) * 10) / 10,
        powerKw: [22, 50, 60, 120, 30][i],
        connectors: [types[i % 4], types[(i + 1) % 4]],
      })),
    };
  });
}

// ---------------- Currency / tax ----------------
const MOCK_RATES = { INR: 1, USD: 0.012, EUR: 0.011, GBP: 0.0095, AED: 0.044, SGD: 0.016 };

export async function getRates(base = 'INR') {
  return cached(`fx:${base}`, 6 * 3600 * 1000, async () => {
    if (env.fx.apiKey) {
      try {
        const j = await fetchJson(`https://v6.exchangerate-api.com/v6/${env.fx.apiKey}/latest/${base}`);
        if (j.conversion_rates) return { base, rates: j.conversion_rates, source: 'exchangerate-api' };
      } catch (e) {
        console.warn('[fx] falling back to mock:', e.message);
      }
    }
    const b = MOCK_RATES[base] || 1;
    return { base, rates: Object.fromEntries(Object.entries(MOCK_RATES).map(([k, v]) => [k, v / b])), source: 'mock' };
  });
}

export const taxDefaults = () => ({ currency: env.business.currency, gstPercent: env.business.gstPercent });

/** EV range check against a trip distance (round trip optional). */
export function evRangeCheck(vehicle, distanceKm, { roundTrip = false } = {}) {
  const needed = roundTrip ? distanceKm * 2 : distanceKm;
  const usable = (vehicle.estimatedRangeKm || 0) * ((vehicle.currentChargePercent ?? 100) / 100) * 0.9; // 10% safety reserve
  const fullRange = (vehicle.estimatedRangeKm || 0) * 0.9;
  const stops = needed <= usable ? 0 : Math.ceil((needed - usable) / Math.max(1, fullRange * 0.8));
  return {
    neededKm: Math.round(needed),
    usableRangeKm: Math.round(usable),
    withinRange: needed <= usable,
    chargingStopsNeeded: stops,
    advice: needed <= usable ? 'Trip fits within current charge.' : `Plan about ${stops} charging stop(s) or charge to 100% before pickup.`,
  };
}
