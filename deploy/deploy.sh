#!/usr/bin/env bash
#
# One-shot deploy for the Code Craft SEO Suite on a fresh Ubuntu 22.04/24.04 VPS.
# Installs Node + nginx + PM2 + Certbot, pulls the app, builds it, runs it, and
# puts HTTPS in front of it. Safe to re-run (it updates an existing install).
#
#   1) Edit the CONFIG block below.
#   2) Point your DNS A record (seo -> VPS IP) FIRST.
#   3) Run:  bash deploy.sh
#
set -euo pipefail

# ===================== CONFIG =====================
DOMAIN="seo.coodecraft.com"
REPO="https://github.com/codecraftlko-max/Seo-Software-code-craft.git"
EMAIL="you@coodecraft.com"          # for Let's Encrypt / admin
APP_DIR="/opt/seo-suite"
# If your GitHub repo is PRIVATE, use a token URL instead, e.g.:
#   REPO="https://YOUR_TOKEN@github.com/codecraftlko-max/Seo-Software-code-craft.git"
# ==================================================

echo "==> [1/7] System packages"
sudo apt-get update -y
sudo apt-get install -y curl git nginx ca-certificates

echo "==> [2/7] Node.js 20 LTS + PM2"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo npm install -g pm2

echo "==> [3/7] Fetch the app into $APP_DIR"
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER":"$USER" "$APP_DIR"
if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull --ff-only; else git clone "$REPO" "$APP_DIR"; fi

echo "==> [4/7] Build frontend + install server deps"
cd "$APP_DIR" && npm install && npm run build
cd "$APP_DIR/server" && npm install

if [ ! -f "$APP_DIR/server/.env" ]; then
  cat > "$APP_DIR/server/.env" <<EOF
PORT=8787
SITE_URL=https://$DOMAIN
ADMIN_EMAILS=$EMAIL
NOWPAYMENTS_API_KEY=
NOWPAYMENTS_IPN_SECRET=
SERPER_API_KEY=
DATAFORSEO_KEY=
EOF
  echo "   -> Created server/.env. EDIT IT with your NOWPayments key + IPN secret, then: pm2 restart seo-suite --update-env"
fi

echo "==> [5/7] Run with PM2 (auto-restart + boot persistence)"
pm2 start index.mjs --name seo-suite --update-env 2>/dev/null || pm2 restart seo-suite --update-env
pm2 save
echo "   -> For restart-on-reboot, run the command PM2 prints from:  pm2 startup"

echo "==> [6/7] nginx reverse proxy for $DOMAIN"
sudo tee "/etc/nginx/sites-available/$DOMAIN" >/dev/null <<EOF
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 5m;
  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
EOF
sudo ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
sudo nginx -t && sudo systemctl reload nginx

echo "==> [7/7] HTTPS via Let's Encrypt"
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect \
  || echo "   -> Certbot didn't complete (DNS must point here first). Re-run: sudo certbot --nginx -d $DOMAIN"

echo ""
echo "==================================================="
echo " Done.  Site:   https://$DOMAIN"
echo "        Admin:  https://$DOMAIN/admin   (first signup = admin, unless ADMIN_EMAILS is set)"
echo "        App:    https://$DOMAIN/app"
echo "==================================================="
pm2 status
