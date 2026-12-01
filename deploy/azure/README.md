# Vercel dashboard and scheduled Azure options engine

The Azure gateway serves the dashboard from /srv/stock-options-ui during the VM window. Vercel can also serve the dashboard and recorded Demo Lab outside these hours once connected. A dedicated Ubuntu VM runs the Express API, Redis, PDF reader, Upstox recorder and paper signal engine. A separate Azure Function checks the dated NFO calendar every minute, requests VM startup at 08:00 IST and requests deallocation at 17:00 IST on dates with an NFO session. Boot and shutdown take additional time. The managed OS disk retains the ledger, reports and recordings. Live APIs are unavailable while the VM is off.

## 1. Select the Azure resources

**Zero out-of-pocket spending is required for this deployment.** Before creating resources, sign in and run this read-only check in PowerShell. Verify that the selected subscription is your credit-backed free offer in the Azure portal and that all resources are covered by that offer. Skip separately billed Marketplace products, support plans and upgrades. Stop here if the offer or coverage is unknown. A free trial may disable the backend when its credit expires. [Azure free account](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/avoid-charges-free-account) · [Spending limit and exceptions](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/spending-limit)

```powershell
$subscriptionId = az account show --query id -o tsv
if ($LASTEXITCODE -ne 0 -or !$subscriptionId) { throw 'Sign in to the intended Azure subscription first.' }
$details = az rest --method get --url "https://management.azure.com/subscriptions/${subscriptionId}?api-version=2022-12-01"
if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the Azure subscription.' }
$subscription = $details | ConvertFrom-Json
if ($subscription.state -ne 'Enabled' -or $subscription.subscriptionPolicies.spendingLimit -ne 'On') {
    throw 'Provisioning requires an enabled credit-backed subscription with its Azure spending limit on.'
}
$subscription | Select-Object displayName, subscriptionId, subscriptionPolicies
```

In the Azure portal, select your Free subscription and check its remaining free services by region, VM size and disk type. Check public IP, Functions, storage and logging charges too. A free subscription alone does not establish a zero-cost deployment. Use a dedicated VM because the timer controls the whole machine. The small free VM sizes need a real-session memory and feed-lag check for the Python and Node processes. [Azure free usage](https://learn.microsoft.com/azure/cost-management-billing/manage/check-free-service-usage) Â· [VM billing states](https://learn.microsoft.com/azure/virtual-machines/states-billing)

Create a resource group and an Ubuntu 24.04 VM with a **persistent managed OS disk**, SSH-key access and a stable public DNS name (an Azure public IP DNS label works). Allow ports 80 and 443 for Caddy and restrict SSH to your administration IP. Keep ports 4000, 5005, 6379 and 8000 private. Record the subscription ID, resource group, VM name and DNS name.

## 2. Install the backend once

From the repository root, run the packaging command below. It packages runtime source and strategy configuration. Each Azure deployment begins with a fresh paper ledger. Use the same persistent disk across sessions.

```powershell
python deploy/azure/package.py build/cloud
scp build/cloud/options-vm.tar.gz admin@YOUR_VM_HOST:~/
```

On the dedicated VM, install Node.js 22.12+ or Node.js 24 and Caddy 2.8+ as system-wide commands. Unpack the release.

```bash
sudo install -d /opt/stock-options
sudo tar -xzf ~/options-vm.tar.gz -C /opt/stock-options
sudo install -m 600 /dev/null /etc/stock-options.env
sudo install -m 600 /dev/null /etc/stock-options-gateway.env
```

For first setup, use `sudoedit /etc/stock-options.env` to set `UPSTOX_ANALYTICS_TOKEN` on one `NAME=value` line. Generate this credential in Upstox Developer Apps ? Analytics. The Analytics Token supports market-data WebSockets for one year. Rotate it on the VM and in the Function before expiry. Keep the VM in simulation mode. [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/)

Run `caddy hash-password` interactively. In `/etc/stock-options-gateway.env`, set `OPTIONS_API_HOST` to the VM DNS name and `OPTIONS_OWNER_HASH` to the resulting bcrypt hash. The owner password protects the live API and shared paper ledger. Browser-local app users alone do not authenticate API requests.

```bash
sudo bash /opt/stock-options/deploy/azure/install-vm.sh
```

The installer enables the four systemd services for boot. Deallocate the VM from Azure after setup. On the next scheduled startup, the services launch automatically. To inspect capture during a session, use `systemctl status stock-options@{api,research,recorder,runner}`, `journalctl -u stock-options@recorder -b` and `sudo cat /opt/stock-options/OPTIONS/runtime/heartbeat.json`. Verify the message counter increases and current-day Parquet files appear. The existing strategy-specific entry and exit rules still apply.

## 3. Enable the independent timer

In the same subscription, create a dedicated Python 3.11 Azure Function App on Flex Consumption, with a standard storage account and a system-assigned managed identity. The timer uses the `AzureWebJobsStorage` **connection string** supplied by a key-based host storage configuration to persist today's calendar across cold starts. In the Function App environment settings add `VM_SUBSCRIPTION_ID`, `VM_RESOURCE_GROUP`, `VM_NAME` and `UPSTOX_ANALYTICS_TOKEN`. Use a secret app setting or a Key Vault reference for the token.

At the **VM's** Access control (IAM) page, assign the Function's managed identity **Desktop Virtualization Power On Off Contributor**. That role grants the instance-view, start and deallocate operations. Grant the role at the dedicated VM's scope. [Azure compute roles](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/compute)

Upload `build/cloud/options-timer.zip` to Azure Cloud Shell. After selecting the subscription, publish the timer to the dedicated Function App.

```bash
az account set --subscription YOUR_SUBSCRIPTION_ID
az functionapp deployment source config-zip --resource-group YOUR_FUNCTION_GROUP --name YOUR_FUNCTION_APP --src options-timer.zip --build-remote true
```

Verify that `market_power` appears under Functions and has a successful invocation. The timer checks all seven days so it can run special weekend sessions and skip holidays. It refreshes the calendar every 15 minutes. During a broker calendar outage, it follows today's last verified schedule, or the regular 08:00-17:00 IST weekday window (and deallocates outside it) when no verified schedule is available. Logs distinguish calendar failures from announced holidays. To pause automation for maintenance, set `AzureWebJobs.market_power.Disabled=true` in the Function App. [Azure Functions deployment](https://learn.microsoft.com/azure/azure-functions/flex-consumption-how-to) · [Upstox market timings](https://upstox.com/developer/api-documentation/get-market-timings/)

## 4. Publish the dashboard

For the Azure gateway, build `web/app` with `VITE_READ_ONLY_FEED=true` and copy the contents of `dist/` to `/srv/stock-options-ui` on the VM. The authenticated API is served from the same HTTPS origin. The timer extends the window for special sessions to include 30 minutes before opening and at least one hour after closing.

Use a confirmed **personal Hobby** project for non-commercial use and the included `vercel.app` address. Keep optional paid services disabled. Vercel pauses Hobby usage when its included limits are exhausted. [Vercel plans](https://vercel.com/docs/plans)

Use `web/app` as the Vercel project root. Set the production environment variable `AZURE_API_ORIGIN=https://YOUR_VM_HOST`. The project's `vercel.ts` builds the Vite app and forwards `/api/*` to the protected Azure gateway. Only browser-publishable Supabase settings belong in `VITE_*` variables. If using Supabase email login, add the Vercel production URL to its allowed authentication redirects. [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-ts)

For a CLI deployment from `web/app`, run `npx vercel link`, set `AZURE_API_ORIGIN` in the linked project's production settings, then run `npx vercel deploy --prod`. For a Git deployment, confirm the frontend sources and public replay fixtures exist in the selected branch before importing.

During a market session, open `https://YOUR_VERCEL_HOST/api/upstox/status`, sign in to the gateway as `owner` and confirm `connected: true`. Open `/#/options` on the same host and verify that quotes advance. After the scheduled shutdown, confirm Azure reports **Stopped (deallocated)** and that the last recording and paper ledger are present on the next boot.
