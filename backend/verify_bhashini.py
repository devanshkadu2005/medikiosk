"""
One-time local check: which header combination actually authenticates against
the real Bhashini ULCA pipeline, using the Udyat dashboard's two keys.

The dashboard shows "UDYAT KEY" and "INFERENCE" — the classic ULCA docs talk
about userID + ulcaApiKey (for the Config call) and a per-response
inferenceApiKey (for the Compute call). This script does not guess which
maps to which: it tries the documented combination, prints exactly what
happened, and — if the Config call succeeds — also tries the Compute call
two ways (the dynamic key the Config response hands back, and the
dashboard's static INFERENCE key) so we know for certain before touching
bhashini_service.py.

Run locally, after adding to your .env (never paste these into chat):
    BHASHINI_USER_ID=<the app id under "medi_kiosk", e.g. 6638c568...>
    BHASHINI_UDYAT_KEY=<the UDYAT KEY value from dashboard.bhashini.co.in>
    BHASHINI_INFERENCE_KEY=<the INFERENCE value from the same card>

    python verify_bhashini.py
"""
import os
import sys
import requests

# Windows consoles default to cp1252 and crash printing Hindi/Tamil output.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

# Load .env the same way app_mongo.py does.
_env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
if os.path.exists(_env):
    for _line in open(_env, encoding="utf-8"):
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.split("#")[0].strip())

USER_ID = os.environ.get("BHASHINI_USER_ID", "")
UDYAT_KEY = os.environ.get("BHASHINI_UDYAT_KEY", "")
INFERENCE_KEY = os.environ.get("BHASHINI_INFERENCE_KEY", "")

CONFIG_URL = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"
PIPELINE_ID = "64392f96daac500b55c543cd"  # public pipeline covering ASR+NMT+TTS


def fail(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


if not USER_ID or not UDYAT_KEY:
    fail("Set BHASHINI_USER_ID and BHASHINI_UDYAT_KEY in .env first (see this file's docstring).")

print(f"Using USER_ID={USER_ID[:8]}...  UDYAT_KEY={UDYAT_KEY[:6]}...")

# ── Step 1: Pipeline Config Call ────────────────────────────────────────────
print("\n[1] Pipeline Config Call (translation en->hi, to get a real serviceId)...")
resp = requests.post(
    CONFIG_URL,
    json={
        "pipelineTasks": [{
            "taskType": "translation",
            "config": {"language": {"sourceLanguage": "en", "targetLanguage": "hi"}},
        }],
        "pipelineRequestConfig": {"pipelineId": PIPELINE_ID},
    },
    headers={"userID": USER_ID, "ulcaApiKey": UDYAT_KEY},
    timeout=10,
)
print(f"    HTTP {resp.status_code}")
if resp.status_code != 200:
    print(f"    Body: {resp.text[:500]}")
    fail("Config call rejected userID+UDYAT_KEY as userID+ulcaApiKey. "
         "Check the values were copied correctly from the dashboard.")

data = resp.json()
service_id = data["pipelineResponseConfig"][0]["config"][0]["serviceId"]
callback_url = data["pipelineInferenceAPIEndPoint"]["callbackUrl"]
dynamic_auth = data["pipelineInferenceAPIEndPoint"]["inferenceApiKey"]
print(f"    OK - serviceId={service_id}")
print(f"    callbackUrl={callback_url}")
print(f"    dynamic inferenceApiKey name={dynamic_auth['name']!r}, value={dynamic_auth['value'][:10]}...")
print("    => CONFIRMED: BHASHINI_USER_ID + BHASHINI_UDYAT_KEY are userID + ulcaApiKey. Good.")

# ── Step 2: Pipeline Compute Call, two candidate auth headers ───────────────
def try_compute(label, headers):
    print(f"\n[2] Pipeline Compute Call using {label}...")
    r = requests.post(
        callback_url,
        json={
            "pipelineTasks": [{
                "taskType": "translation",
                "config": {
                    "language": {"sourceLanguage": "en", "targetLanguage": "hi"},
                    "serviceId": service_id,
                },
            }],
            "inputData": {"input": [{"source": "How are you feeling today?"}]},
        },
        headers=headers,
        timeout=15,
    )
    print(f"    HTTP {r.status_code}")
    if r.status_code == 200:
        out = r.json()["pipelineResponse"][0]["output"][0]["target"]
        print(f"    OK - translated text: {out!r}")
        return True
    print(f"    Body: {r.text[:500]}")
    return False


ok_dynamic = try_compute("the dynamic key from the Config response",
                          {dynamic_auth["name"]: dynamic_auth["value"]})

ok_static = False
if INFERENCE_KEY:
    ok_static = try_compute("the dashboard's static INFERENCE key as Authorization",
                             {"Authorization": INFERENCE_KEY})
else:
    print("\n[2b] BHASHINI_INFERENCE_KEY not set — skipping the static-key variant.")

print("\n" + "=" * 60)
if ok_dynamic:
    print("RESULT: use the dynamic inferenceApiKey from the Config response.")
    print("bhashini_service.py already does this — no code change needed,")
    print("just set BHASHINI_USER_ID and BHASHINI_ULCA_API_KEY (= your UDYAT KEY) in .env.")
elif ok_static:
    print("RESULT: use the dashboard's static INFERENCE key as a plain Authorization header.")
    print("bhashini_service.py needs a small change — tell Claude this result.")
else:
    fail("Neither auth variant worked on the Compute call — paste this script's full "
         "output (keys are already truncated/redacted above) for debugging.")
