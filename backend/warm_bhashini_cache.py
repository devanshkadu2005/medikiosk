"""
Pre-generates Bhashini TTS audio for every phrase the kiosk can actually
speak (decision-tree questions/options, onboarding greetings, the 4 static
voice prompts) across all 6 languages, so a demo never pays a live API
round-trip mid-conversation — every phrase is already in bhashini_tts_cache.json.

Needs BHASHINI_USER_ID + BHASHINI_UDYAT_KEY (or BHASHINI_ULCA_API_KEY) set in
.env. Safe to re-run any time — text_to_speech() skips anything already
cached, so this only ever fetches what's new (e.g. after a translation edit).

Usage:
    python warm_bhashini_cache.py
"""
import json
import subprocess
import sys
import time
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bhashini_service import bhashini_client

HERE = os.path.dirname(os.path.abspath(__file__))

if not bhashini_client.is_live_available():
    print("BHASHINI_USER_ID / BHASHINI_UDYAT_KEY not set in .env - nothing to warm.")
    print("(Run verify_bhashini.py first to confirm your keys actually authenticate.)")
    sys.exit(1)

print("Extracting every spoken phrase from the frontend source...")
result = subprocess.run(
    ["node", os.path.join(HERE, "extract_spoken_strings.mjs")],
    capture_output=True, text=True, encoding="utf-8", check=True,
)
phrases = json.loads(result.stdout)
print(f"Found {len(phrases)} (language, phrase) pairs.")

cached, fetched, failed = 0, 0, 0
for i, item in enumerate(phrases, 1):
    lang, text = item["lang"], item["text"]
    before = f"{lang}|female|{text}" in bhashini_client._tts_cache
    r = bhashini_client.text_to_speech(text, lang)
    if r.get("from_cache") or before:
        cached += 1
    elif r.get("success"):
        fetched += 1
        # ponytail: a flat sleep, not backoff/rate-limit tracking — good enough
        # for a one-time few-hundred-call warm run against a free-tier key.
        time.sleep(0.2)
    else:
        failed += 1
        print(f"  [{i}/{len(phrases)}] FAILED ({lang}): {text[:50]!r} -> {r.get('reason')}")

print(f"\nDone. {cached} already cached, {fetched} newly fetched, {failed} failed.")
if failed == 0:
    print("Every spoken phrase in all 6 languages is now cached for instant playback.")
