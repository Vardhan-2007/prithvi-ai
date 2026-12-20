"""Checks the IBM watsonx settings with one tiny request:  python backend/check_ai.py"""
import sys

from services import granite

if not granite.configured():
    sys.exit("Not set up: put WATSONX_API_KEY and WATSONX_PROJECT_ID in the .env file (see docs/ai-setup.md).")
print(f"Asking {granite.setting('WATSONX_MODEL_ID')} at {granite.setting('WATSONX_URL')} ...")
try:
    print("Answer:", granite.chat([{"role": "user", "content": "Reply with the single word: ready"}], max_tokens=50))
except granite.GraniteUnavailable as exc:
    sys.exit(f"Failed: {exc}")
print("IBM Granite is working.")
