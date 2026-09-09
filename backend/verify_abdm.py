"""
One-time local check: run this the day real ABDM_CLIENT_ID/ABDM_CLIENT_SECRET
land, so going live is a five-minute checklist instead of a debugging
session under demo pressure. Mirrors verify_bhashini.py's approach.

Deliberately does NOT fire a real Aadhaar/mobile OTP request with a guessed
identity - NHA's sandbox needs a specific whitelisted test Aadhaar/mobile
number (published in your NHA sandbox onboarding docs / dev console, not
something to guess here), and firing OTP requests against arbitrary numbers
is exactly the kind of live side effect this script should never cause
silently. Pass one via --aadhaar or --mobile if you have it; otherwise this
still verifies everything that needs no test identity at all.

Usage:
    python verify_abdm.py                      # session token + RSA cert only
    python verify_abdm.py --aadhaar 999941057...  # + real Aadhaar OTP request
    python verify_abdm.py --mobile 9999999999     # + real mobile OTP request
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

_env = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
if os.path.exists(_env):
    for _line in open(_env, encoding="utf-8"):
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.split("#")[0].strip())

import abdm_service as m  # noqa: E402  (must import after .env load above)

parser = argparse.ArgumentParser(add_help=False)
parser.add_argument("--aadhaar")
parser.add_argument("--mobile")
args, _ = parser.parse_known_args()

client = m.ABDMService()


def fail(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


def check(label, condition, detail=""):
    status = "OK" if condition else "FAIL"
    print(f"  [{status}] {label}" + (f" - {detail}" if detail else ""))
    return condition


if not client.is_live_available():
    fail("ABDM_CLIENT_ID / ABDM_CLIENT_SECRET not set in .env - nothing to verify yet.")

print("=== [1] Gateway Session Token ===")
token = client.get_session_token()
is_real = ".simulated" not in token and ".fallback" not in token
check("Got a session token that isn't the simulator/fallback sentinel", is_real, token[:40] + "...")
if not is_real:
    fail("get_session_token() fell back - client_id/secret were rejected by the real gateway, "
         "or the gateway is unreachable. Check credentials before continuing.")

print("\n=== [2] Public Certificate + RSA-OAEP Encryption (real NHA cert, no PII sent) ===")
try:
    ciphertext = client._encrypt_sensitive("999941057123")  # dummy 12-digit value, never sent anywhere
    check("Fetched real public cert and encrypted a dummy value with no exception", True,
          f"ciphertext length={len(ciphertext)} chars (base64)")
except Exception as e:
    check("Fetched real public cert and encrypted a dummy value with no exception", False, str(e))
    print("  This blocks EVERY live write call in abdm_service.py (Aadhaar/OTP/mobile encryption) - "
          "fix this before anything else.")

print("\n=== [3] enrol_by_mobile's flagged endpoint (informational only - no real OTP needed) ===")
try:
    import requests
    headers = client._generate_v3_headers(token)
    resp = requests.post(f"{m.SBX_BASE_URL}/v3/enrollment/enrol/byMobile",
                          json={}, headers=headers, timeout=8)
    if resp.status_code == 404:
        print(f"  [INFO] HTTP 404 - confirms this session's earlier finding: this URL likely doesn't "
              f"exist. enrol_by_mobile() will keep falling back to the simulator; find the real "
              f"self-declared-mobile-creation endpoint (check your NHA sandbox docs/support) and "
              f"update abdm_service.py before relying on it live.")
    else:
        print(f"  [INFO] HTTP {resp.status_code} (not 404) - this URL may actually exist. Inspect the "
              f"response body below and update enrol_by_mobile()'s payload shape to match if so:")
        print(f"  {resp.text[:500]}")
except Exception as e:
    print(f"  [INFO] Request failed ({e}) - inconclusive, not a pass/fail.")

if args.aadhaar:
    print(f"\n=== [4] Real Aadhaar OTP Request ({args.aadhaar[:4]}********) ===")
    result = client.request_aadhaar_enroll_otp(args.aadhaar)
    check("request_aadhaar_enroll_otp succeeded and is_live", result.get("success") and result.get("is_live"),
          result.get("message") or result.get("error"))
else:
    print("\n=== [4] Real Aadhaar OTP Request - SKIPPED (pass --aadhaar <sandbox test number> to run) ===")

if args.mobile:
    print(f"\n=== [5] Real Mobile Login OTP Request ({args.mobile[:4]}******) ===")
    result = client.request_login_otp(args.mobile, "mobile")
    check("request_login_otp succeeded and is_live", result.get("success") and result.get("is_live"),
          result.get("message") or result.get("error"))
else:
    print("\n=== [5] Real Mobile OTP Request - SKIPPED (pass --mobile <sandbox test number> to run) ===")

print("\nDone. Sections marked OK are confirmed live against the real ABDM gateway.")
