import json
import logging
import os
from datetime import datetime, timedelta
from functools import lru_cache
from urllib.request import Request, urlopen

import azure.functions as func
from azure.core.exceptions import ResourceExistsError, ResourceNotFoundError
from azure.identity import ManagedIdentityCredential
from azure.mgmt.compute import ComputeManagementClient
from azure.storage.blob import BlobServiceClient

from session import IST, market_windows, power_action

app = func.FunctionApp()


@lru_cache(maxsize=1)
def compute():
    return ComputeManagementClient(ManagedIdentityCredential(), os.environ["VM_SUBSCRIPTION_ID"]).virtual_machines


@lru_cache(maxsize=1)
def cache_blob():
    service = BlobServiceClient.from_connection_string(os.environ["AzureWebJobsStorage"])
    container = service.get_container_client("options-schedule")
    try:
        container.create_container()
    except ResourceExistsError:
        pass
    return container.get_blob_client("calendar.json")


def todays_windows(now):
    blob = cache_blob()
    cached = None
    try:
        record = json.loads(blob.download_blob().readall())
        fetched = datetime.fromisoformat(record["checked"])
        if fetched.date() == now.date():
            cached = market_windows(record["response"], now.date())
            if now - fetched < timedelta(minutes=15):
                return cached
    except ResourceNotFoundError:
        pass

    req = Request(f"https://api.upstox.com/v2/market/timings/{now.date()}", headers={
        "User-Agent": "StockOptions/1.0",
        "Accept": "application/json", "Authorization": "Bearer " + os.environ["UPSTOX_ANALYTICS_TOKEN"],
    })
    try:
        with urlopen(req, timeout=10) as response:
            payload = json.load(response)
        windows = market_windows(payload, now.date())
    except (OSError, KeyError, ValueError, TypeError):
        logging.exception("Calendar lookup failed")
        # Use only today's verified hours. Without them the dedicated VM stays off.
        return cached or []
    blob.upload_blob(json.dumps({"checked": now.isoformat(), "response": payload}), overwrite=True)
    return windows


@app.timer_trigger(schedule="0 * * * * *", arg_name="tick", use_monitor=True)
def market_power(tick: func.TimerRequest):
    group, name = os.environ["VM_RESOURCE_GROUP"], os.environ["VM_NAME"]
    windows = todays_windows(datetime.now(IST))
    vm = compute()
    status = vm.instance_view(group, name).statuses or []
    state = next((s.code.split("/")[1] for s in status if s.code and s.code.startswith("PowerState/")), "")
    action = power_action(datetime.now(IST), windows, state)
    if action == "start":
        vm.begin_start(group, name, polling=False)
    elif action == "deallocate":
        vm.begin_deallocate(group, name, polling=False)
    if action:
        logging.info("Requested %s for %s", action, name)
