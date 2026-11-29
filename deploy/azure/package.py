"""Package runtime sources from the working tree for a first cloud deployment."""
from pathlib import Path
import sys
import tarfile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[2]


def package(destination):
    destination.mkdir(parents=True, exist_ok=True)
    sources = [
        "OPTIONS/requirements.txt", "OPTIONS/runner.py", "OPTIONS/recorder.py",
        "OPTIONS/backtest/execution.py", "OPTIONS/config/*.yaml",
        "web/python_service/app.py", "web/python_service/requirements.txt",
        "web/server/package*.json", "web/server/index.js", "web/server/optionsService.js",
        "web/server/mlScreener.js", "web/server/routes/**/*.js", "web/server/services/**/*.js",
        "deploy/azure/start.sh", "deploy/azure/install-vm.sh", "deploy/azure/Caddyfile",
        "deploy/azure/stock-options@.service", "deploy/azure/market_workers.py",
        "deploy/azure/stock-options-market.service", "deploy/azure/stock-options-market.timer",
        "deploy/azure/timer/session.py",
    ]
    for directory in ("auth", "core", "market", "trade", "opportunities", "strategies", "features", "research"):
        sources.append(f"OPTIONS/{directory}/**/*.py")
    with tarfile.open(destination / "options-vm.tar.gz", "w:gz") as bundle:
        for pattern in sources:
            for file in sorted(ROOT.glob(pattern)):
                bundle.add(file, arcname=file.relative_to(ROOT), recursive=False)
    timer = ROOT / "deploy/azure/timer"
    with ZipFile(destination / "options-timer.zip", "w", ZIP_DEFLATED) as bundle:
        for name in ("host.json", "requirements.txt", "function_app.py", "session.py"):
            bundle.write(timer / name, name)


if __name__ == "__main__":
    package(Path(sys.argv[1]))
