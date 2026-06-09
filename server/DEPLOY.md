# Deploying the Code Craft SEO Suite to seo.coodecraft.com

The web app = the Vite frontend (built to static files) served by a small
Node/Express backend that also handles the crawl / SERP / backlink work a
browser can't do directly. One Node process serves the whole thing.

## 1. Build the frontend
From the project root (`codecraft-seo-suite/`):
```bash
npm install
npm run build          # outputs ./dist — the server serves this
```

## 2. Configure & install the server
```bash
cd server
npm install
cp .env.example .env
# edit .env:
#   PORT=8787
#   SERPER_API_KEY=...               # serper.dev — powers Rank Tracker
#   DATAFORSEO_KEY=login:password    # DataForSEO — powers Backlink Gap
```
Keys live only in `.env` on the server — they are never sent to the browser.

## 3. Run it (kept alive with PM2)
```bash
npm i -g pm2
pm2 start index.mjs --name seo-suite
pm2 save && pm2 startup
```
The app is now live on `http://localhost:8787`.

## 4. Point seo.coodecraft.com at it (nginx + HTTPS)
DNS: add an `A` record `seo` → your server's IP.

`/etc/nginx/sites-available/seo.coodecraft.com`:
```nginx
server {
  server_name seo.coodecraft.com;
  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
```bash
ln -s /etc/nginx/sites-available/seo.coodecraft.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d seo.coodecraft.com      # free HTTPS
```

## 5. Updating later
```bash
git pull
npm run build                  # rebuild frontend
cd server && pm2 restart seo-suite
```

## Enabling payments (card + crypto)
The 10-day trial works with no setup. To take payments, set these in `server/.env`:
- **Card (Stripe):** `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`. In the Stripe dashboard, add a webhook to `https://seo.coodecraft.com/api/billing/webhook/stripe` for the `checkout.session.completed` event.
- **Crypto (Coinbase Commerce):** `COINBASE_COMMERCE_KEY` + `COINBASE_WEBHOOK_SECRET`. In Coinbase Commerce, add a webhook to `https://seo.coodecraft.com/api/billing/webhook/coinbase`.
- Set `SITE_URL=https://seo.coodecraft.com` so checkout redirects resolve.

Until a provider's keys are set, its button returns a clear "not configured yet" message and everything else keeps working. On a confirmed payment the webhook flips the account from `trial` to the paid plan automatically.

## Notes
- The crawler respects `robots.txt` and rate-limits (250 ms between requests).
- On a real host the crawler reaches external sites normally. (In a locked-down
  sandbox with no outbound network it can only reach local targets — that's an
  environment limit, not a code one.)
- **White-hat scope:** this suite analyzes sites, tracks rankings, and helps you
  *earn* links. It does not auto-create backlinks, fabricate traffic/views/
  signals, or post to third-party sites.
