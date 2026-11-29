#!/usr/bin/env bash
# Run on the dedicated Ubuntu VM after unpacking the release in /opt/stock-options.
set -euo pipefail
cd /opt/stock-options
test -s /etc/stock-options.env
test -s /etc/stock-options-gateway.env
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)'
command -v caddy >/dev/null
apt-get update
apt-get install -y python3-venv redis-server
id stockoptions >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin stockoptions
python3 -m venv .venv
.venv/bin/pip install -r OPTIONS/requirements.txt numba numpy pyyaml -r web/python_service/requirements.txt
chgrp -R stockoptions .venv
chmod -R g+rX .venv
(cd web/server && npm ci --omit=dev)
install -d -o stockoptions -g stockoptions web/server/data OPTIONS/{data,reports,runtime}
# The engine also writes its instrument cache, paper state and telemetry here.
chown -R stockoptions:stockoptions OPTIONS/config OPTIONS/data OPTIONS/reports OPTIONS/runtime web/server/data
chmod 600 /etc/stock-options{,-gateway}.env
install -m 644 deploy/azure/stock-options@.service /etc/systemd/system/
install -m 644 deploy/azure/stock-options-market.service /etc/systemd/system/
install -m 644 deploy/azure/stock-options-market.timer /etc/systemd/system/
install -d /etc/systemd/system/caddy.service.d
install -m 644 deploy/azure/Caddyfile /etc/caddy/stock-options.Caddyfile
cat > /etc/systemd/system/caddy.service.d/stock-options.conf <<'UNIT'
[Service]
EnvironmentFile=/etc/stock-options-gateway.env
ExecStart=
ExecStart=/usr/bin/caddy run --config /etc/caddy/stock-options.Caddyfile --adapter caddyfile
ExecReload=
ExecReload=/usr/bin/caddy reload --config /etc/caddy/stock-options.Caddyfile --adapter caddyfile
UNIT
systemctl daemon-reload
systemctl enable --now redis-server caddy
systemctl restart caddy
for service in research api; do
    systemctl enable --now "stock-options@$service"
done
for service in recorder runner; do
    systemctl disable --now "stock-options@$service" >/dev/null 2>&1 || true
done
systemctl enable --now stock-options-market.timer
# Website, API, and Telegram bot stay online 24/7; stock-options-market.timer starts recorder/runner only on active NSE sessions.
