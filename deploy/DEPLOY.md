# Deploying Sophia on a VPS (server mode: Google sign-in + database)

Tested target: Ubuntu 22.04/24.04 on a BDIX VPS. In server mode only people who sign in with Google can use
the app, and each account's progress is stored in SQLite on the server.

## 0. What the VPS needs
| | Minimum | Better |
|---|---|---|
| CPU / RAM | 4 vCPU / 8 GB (gemma3:4b on CPU, ~3–6 s replies) | 8 vCPU / 16 GB, or use an API key |
| Disk | 20 GB free | 40 GB |
| Node.js | 22.5+ (built-in SQLite) | 24 LTS |
| Domain | a domain/subdomain pointing at the VPS (HTTPS is required for the microphone) | |

A CPU-only VPS is slow for big models. If replies are too slow, choose **Cloud AI with an API key**
(e.g. OpenRouter) in the setup screen instead of a local model.

## 1. Google sign-in (one time)
1. https://console.cloud.google.com → create a project → **APIs & Services → OAuth consent screen**:
   External, app name "Sophia", support email, scopes `openid email profile`. Publish it (or add test users).
2. **Credentials → Create credentials → OAuth client ID → Web application**
   - Authorized JavaScript origin: `https://YOUR-DOMAIN`
   - Authorized redirect URI: `https://YOUR-DOMAIN/auth/google/callback`
3. Copy the **client ID** and **client secret** into `/etc/sunny.env` (step 3).

## 2. Install
```bash
# as root
apt update && apt install -y git curl caddy
curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt install -y nodejs
curl -fsSL https://ollama.com/install.sh | sh          # only if you will use a local model

useradd --system --create-home --home-dir /opt/sunny sunny
mkdir -p /var/lib/sunny /var/log/sunny && chown sunny:sunny /var/lib/sunny /var/log/sunny
sudo -u sunny git clone https://github.com/YOUR/REPO.git /opt/sunny
cd /opt/sunny && sudo -u sunny npm ci && sudo -u sunny bash scripts/fetch-assets.sh
ollama pull gemma3:4b                                  # optional now – the admin can also download it in the setup screen
```

## 3. Configure
```bash
cp /opt/sunny/deploy/env.example /etc/sunny.env && chmod 600 /etc/sunny.env
nano /etc/sunny.env        # PUBLIC_URL, GOOGLE_CLIENT_ID/SECRET, ADMIN_EMAILS
cp /opt/sunny/deploy/Caddyfile /etc/caddy/Caddyfile && nano /etc/caddy/Caddyfile   # your domain
cp /opt/sunny/deploy/sunny.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now sunny && systemctl reload caddy
```

## 4. First run
1. Open `https://YOUR-DOMAIN` → **Sign in with Google** using an `ADMIN_EMAILS` account.
2. The setup screen opens (admins only): it checks the VPS and recommends a brain. Choose, download/test, **Save**.
3. Other users just sign in and start learning – they never see the setup screen.

## Operations
- Logs: `journalctl -u sunny -f`, app logs in `/var/log/sunny/*.jsonl` (contain children's speech – private).
- Database: `/var/lib/sunny/sunny.db` (back it up: `sqlite3 /var/lib/sunny/sunny.db ".backup /root/sunny-$(date +%F).db"`).
- Update: `cd /opt/sunny && sudo -u sunny git pull && sudo -u sunny npm ci && systemctl restart sunny`.
- Change the brain later: sign in as admin → `https://YOUR-DOMAIN/?setup=1`.
- Make the brain permanent: set `LLM_BACKEND`, `LLM_MODEL` and `SETUP_LOCKED=1` in `/etc/sunny.env`, then
  `systemctl restart sunny`. The setup screen and `/api/setup/*` are then off for everyone, admins included.

## Privacy checklist (children's data)
- Tell parents what is stored: Google name + email, lesson progress, and conversation logs on this server.
- Keep `/etc/sunny.env`, the database and logs readable only by root/sunny.
- With a cloud API brain, conversations are sent to that provider – say so in your privacy notice.
- Chrome's speech recognition sends audio to Google (browser behaviour).
