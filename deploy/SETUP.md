# Deploying Code Craft SEO Suite to seo.coodecraft.com

End-to-end, from nothing to a live HTTPS site taking crypto payments. ~20 minutes.

## What you need
- A small **Linux VPS** (Ubuntu 22.04/24.04). 1 GB RAM is enough; 2 GB is comfortable.
  Good cheap options: **Hetzner** (~€4/mo), **DigitalOcean** ($6/mo), **Vultr**, **Contabo**.
- Access to your **DNS** for coodecraft.com.
- Your **NOWPayments** API key + IPN secret.

---

## Step 1 — Create the VPS
Spin up an Ubuntu 24.04 server. Note its **public IP** (e.g. `203.0.113.10`).
SSH in:
```bash
ssh root@203.0.113.10      # or: ssh youruser@IP
```

## Step 2 — Point DNS (do this first so HTTPS works)
In your DNS provider, add an **A record**:

| Type | Name  | Value (IP)     |
|------|-------|----------------|
| A    | `seo` | `203.0.113.10` |

Wait a few minutes for it to propagate (`ping seo.coodecraft.com` should show your IP).

## Step 3 — Run the one-shot deploy
```bash
# get the script
curl -fsSL https://raw.githubusercontent.com/codecraftlko-max/Seo-Software-code-craft/main/deploy/deploy.sh -o deploy.sh
nano deploy.sh        # edit DOMAIN / REPO / EMAIL in the CONFIG block, then save
bash deploy.sh
```
This installs Node + nginx + PM2 + Certbot, builds the app, runs it, and turns on HTTPS.
> **Private repo?** Put a GitHub token in the `REPO` URL (see the comment in the script), or make the repo public.

## Step 4 — Add your keys
```bash
nano /opt/seo-suite/server/.env
```
Fill in:
```
ADMIN_EMAILS=your@email.com            # so YOU are the admin
NOWPAYMENTS_API_KEY=81EKCKG-...        # your key
NOWPAYMENTS_IPN_SECRET=                # from NOWPayments -> Settings -> IPN
SERPER_API_KEY=                        # optional (live rank tracking)
DATAFORSEO_KEY=                        # optional (live backlinks)
```
Then restart:
```bash
pm2 restart seo-suite --update-env
```

## Step 5 — Turn on auto-upgrade (NOWPayments IPN)
In the NOWPayments dashboard → **Settings → IPN**:
- Generate/copy the **IPN secret key** → paste into `NOWPAYMENTS_IPN_SECRET` (Step 4).
- The callback URL is already sent by the app: `https://seo.coodecraft.com/api/billing/webhook/nowpayments`.

Now a paid invoice auto-upgrades the customer. (Before this, you can upgrade anyone manually from `/admin`.)

## Step 6 — Go live
- Visit **https://seo.coodecraft.com** — marketing site.
- **https://seo.coodecraft.com/admin** — sign up first → you're the admin (or use ADMIN_EMAILS).
- **https://seo.coodecraft.com/app** — the product; new users get a 10-day trial.
- Drop your Mac `.dmg` (from the GitHub release) at `/opt/seo-suite/server/downloads/CodeCraftSEOSuite-Setup-Mac.dmg` to enable the Mac download button.

## Updating later
```bash
cd /opt/seo-suite && git pull && npm install && npm run build
cd server && npm install && pm2 restart seo-suite --update-env
```

## Handy commands
```bash
pm2 logs seo-suite          # app logs
pm2 restart seo-suite       # restart
sudo nginx -t && sudo systemctl reload nginx
sudo certbot renew --dry-run
```
