import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA_DIR = Path(os.environ.get("PRITHVI_DATA_DIR", REPO / "data" / "processed"))
CORS_ORIGINS = [o.strip() for o in os.environ.get(
    "PRITHVI_CORS_ORIGINS",
    "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173").split(",") if o.strip()]
AREA_ID = "pilot_kakinada_01"
# Civic module (citizen reports + municipal desk). SQLite file; on a host with a temporary disk the data is lost on restart.
DB_PATH = os.environ.get("PRITHVI_DB_PATH", str(REPO / "backend" / "var" / "civic.sqlite3"))
# salt for the hourly report limit; set a private value on a public host. Not a password.
RATE_SALT = os.environ.get("PRITHVI_RATE_SALT", "dev-salt")
SEED_DEMO = os.environ.get("PRITHVI_SEED_DEMO", "") == "1"
VERSION = "0.1.0"

# make the in-repo ai-engine packages importable without installing them
for sub in ("ai-engine",):  # risk_scoring + rag packages
    p = str(REPO / sub)
    if p not in sys.path:
        sys.path.insert(0, p)
