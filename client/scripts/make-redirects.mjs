// Runs on Netlify right after `vite build` and writes dist/_redirects.
//   RENDER_API_URL = the public URL of the backend on Render, e.g. https://fleetiq-api.onrender.com
// The browser only ever talks to the Netlify site; Netlify forwards /api and /uploads to Render server-side,
// so the login cookie stays same-site and no CORS/SameSite problems appear.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const raw = (process.env.RENDER_API_URL || '').trim().replace(/\/+$/, '');
const onNetlify = process.env.NETLIFY === 'true';

if (!raw) {
  if (onNetlify) {
    console.error('\nMissing environment variable RENDER_API_URL.\nIn Netlify: Site configuration > Environment variables > add RENDER_API_URL = https://<your-service>.onrender.com\n');
    process.exit(1);
  }
  console.log('[redirects] RENDER_API_URL not set; writing only the single-page-app fallback.');
}
if (raw && !/^https:\/\/[^\s/]+$/i.test(raw)) {
  console.error(`RENDER_API_URL must look like https://your-service.onrender.com (got "${raw}")`);
  process.exit(1);
}

const lines = [];
if (raw) {
  lines.push(`/api/*      ${raw}/api/:splat      200!`);
  lines.push(`/uploads/*  ${raw}/uploads/:splat  200!`);
}
lines.push('/*          /index.html            200');

fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, '_redirects'), lines.join('\n') + '\n');
console.log('[redirects] wrote dist/_redirects\n' + lines.join('\n'));
