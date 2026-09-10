"""
MediKiosk Bhashini (ULCA/AI4Bharat) Integration Service
Speech-to-Text, Translation and Text-to-Speech for Indian languages.

Same dual-mode pattern as abdm_service.py:
- Live mode: calls the real Bhashini ULCA pipeline when BHASHINI_USER_ID +
  BHASHINI_ULCA_API_KEY are configured.
- Fallback mode (default, no credentials): every method returns
  success=False with is_live=False so callers keep using the existing
  browser Web Speech API (src/services/speech.js) untouched.

Flow (per https://bhashini.gitbook.io/bhashini-apis):
  1. Pipeline Config Call (mandatory) -> returns callback_url + per-task
     serviceId + a compute-call authorization key.
  2. Pipeline Compute Call (mandatory) -> does the actual ASR/MT/TTS.

To go live: the newer dashboard.bhashini.co.in "Udyat" flow shows two values
per app - UDYAT KEY and INFERENCE. Set BHASHINI_USER_ID (the app id) and
BHASHINI_UDYAT_KEY (= the UDYAT KEY value) in .env; run verify_bhashini.py
once to confirm the compute-call auth this account actually needs. If it
turns out to be the static INFERENCE key rather than the Config response's
dynamic key, also set BHASHINI_INFERENCE_KEY and _get_pipeline_config below
will use it instead - no other code changes needed either way.
"""

import os
import json
import threading
import requests

# Load .env so this module works when imported directly (warm_bhashini_cache.py,
# a REPL), not only when app_mongo.py has already populated os.environ.
_env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
if os.path.exists(_env):
    for _line in open(_env, encoding="utf-8"):
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.split("#")[0].strip())

CONFIG_URL = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"
# Public default pipeline covering ASR + Translation + TTS for the 6 kiosk languages.
DEFAULT_PIPELINE_ID = "64392f96daac500b55c543cd"

BHASHINI_USER_ID = os.environ.get("BHASHINI_USER_ID", "")
# BHASHINI_UDYAT_KEY is the newer dashboard's name for the same credential
# ULCA's docs call ulcaApiKey - accept either env var name.
BHASHINI_ULCA_API_KEY = (
    os.environ.get("BHASHINI_ULCA_API_KEY", "") or os.environ.get("BHASHINI_UDYAT_KEY", "")
)
# Optional: only set this if verify_bhashini.py finds the dynamic per-Config-
# response key does NOT authenticate the Compute call for this account.
BHASHINI_INFERENCE_KEY = os.environ.get("BHASHINI_INFERENCE_KEY", "")
BHASHINI_PIPELINE_ID = os.environ.get("BHASHINI_PIPELINE_ID", DEFAULT_PIPELINE_ID)

# kiosk language code -> Bhashini/ULCA language code (same ISO codes we already use)
LANG_MAP = {"en": "en", "hi": "hi", "ta": "ta", "te": "te", "mr": "mr", "bn": "bn"}

# TTS is asked to say the same finite pool of prompts over and over (decision
# tree questions/options, onboarding greetings) - caching the audio means a
# demo only ever pays the network round-trip once per phrase, not once per
# question asked. One JSON file is plenty at kiosk scale (a few hundred
# phrases x 6 languages); a per-key file store would only matter past that.
# ponytail: single process-wide lock guards the file; fine for this dev
# server's single-process Flask run, would need per-key locking under gunicorn.
_CACHE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bhashini_tts_cache.json")
_cache_lock = threading.Lock()


def _load_tts_cache() -> dict:
    if os.path.exists(_CACHE_PATH):
        try:
            with open(_CACHE_PATH, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


class BhashiniService:
    def __init__(self):
        self.user_id = BHASHINI_USER_ID
        self.api_key = BHASHINI_ULCA_API_KEY
        self.inference_key = BHASHINI_INFERENCE_KEY
        self.pipeline_id = BHASHINI_PIPELINE_ID
        self._config_cache = {}  # task_type -> config call response
        self._tts_cache = _load_tts_cache()

    def is_live_available(self) -> bool:
        return bool(self.user_id and self.api_key)

    def _get_pipeline_config(self, task_type: str, source_lang: str, target_lang: str = None) -> dict:
        """Pipeline Config Call: fetch callback_url, serviceId and auth key for a task."""
        cache_key = f"{task_type}:{source_lang}:{target_lang or ''}"
        if cache_key in self._config_cache:
            return self._config_cache[cache_key]

        language = {"sourceLanguage": source_lang}
        if target_lang:
            language["targetLanguage"] = target_lang

        resp = requests.post(
            CONFIG_URL,
            json={
                "pipelineTasks": [{"taskType": task_type, "config": {"language": language}}],
                "pipelineRequestConfig": {"pipelineId": self.pipeline_id},
            },
            headers={"userID": self.user_id, "ulcaApiKey": self.api_key},
            timeout=8,
        )
        resp.raise_for_status()
        data = resp.json()

        task_config = data["pipelineResponseConfig"][0]["config"][0]
        if self.inference_key:
            # verify_bhashini.py determined this account's Compute call needs
            # the dashboard's static INFERENCE key, not the dynamic one below.
            auth_header = {"Authorization": self.inference_key}
        else:
            auth = data["pipelineInferenceAPIEndPoint"]["inferenceApiKey"]
            auth_header = {auth["name"]: auth["value"]}
        result = {
            "serviceId": task_config["serviceId"],
            "callback_url": data["pipelineInferenceAPIEndPoint"]["callbackUrl"],
            "auth_header": auth_header,
        }
        self._config_cache[cache_key] = result
        return result

    def speech_to_text(self, audio_base64: str, language: str, audio_format: str = "wav",
                        sampling_rate: int = 16000) -> dict:
        """ASR: spoken audio (base64) -> recognized text, in the patient's own language."""
        lang = LANG_MAP.get(language, "en")
        if not self.is_live_available():
            return {"success": False, "is_live": False, "reason": "Bhashini credentials not configured"}
        try:
            cfg = self._get_pipeline_config("asr", lang)
            resp = requests.post(
                cfg["callback_url"],
                json={
                    "pipelineTasks": [{
                        "taskType": "asr",
                        "config": {
                            "language": {"sourceLanguage": lang},
                            "serviceId": cfg["serviceId"],
                            "audioFormat": audio_format,
                            "samplingRate": sampling_rate,
                        },
                    }],
                    "inputData": {"audio": [{"audioContent": audio_base64}]},
                },
                headers=cfg["auth_header"],
                timeout=15,
            )
            resp.raise_for_status()
            text = resp.json()["pipelineResponse"][0]["output"][0]["source"]
            return {"success": True, "is_live": True, "text": text}
        except Exception as e:
            print(f"[Bhashini Service] ASR fallback to browser: {e}")
            return {"success": False, "is_live": False, "reason": str(e)}

    def translate(self, text: str, source_lang: str, target_lang: str) -> dict:
        """MT: translate text between any two of the 6 kiosk languages."""
        src, tgt = LANG_MAP.get(source_lang, "en"), LANG_MAP.get(target_lang, "en")
        if src == tgt:
            return {"success": True, "is_live": False, "text": text}
        if not self.is_live_available():
            return {"success": False, "is_live": False, "reason": "Bhashini credentials not configured"}
        try:
            cfg = self._get_pipeline_config("translation", src, tgt)
            resp = requests.post(
                cfg["callback_url"],
                json={
                    "pipelineTasks": [{
                        "taskType": "translation",
                        "config": {
                            "language": {"sourceLanguage": src, "targetLanguage": tgt},
                            "serviceId": cfg["serviceId"],
                        },
                    }],
                    "inputData": {"input": [{"source": text}]},
                },
                headers=cfg["auth_header"],
                timeout=15,
            )
            resp.raise_for_status()
            translated = resp.json()["pipelineResponse"][0]["output"][0]["target"]
            return {"success": True, "is_live": True, "text": translated}
        except Exception as e:
            print(f"[Bhashini Service] Translation fallback: {e}")
            return {"success": False, "is_live": False, "reason": str(e)}

    def text_to_speech(self, text: str, language: str, gender: str = "female",
                        sampling_rate: int = 8000) -> dict:
        """TTS: text -> base64 WAV audio, spoken in the patient's own language."""
        lang = LANG_MAP.get(language, "en")
        if not text:
            return {"success": False, "is_live": False, "reason": "empty text"}

        cache_key = f"{lang}|{gender}|{text}"
        cached = self._tts_cache.get(cache_key)
        if cached:
            return {"success": True, "is_live": True, "audioContent": cached, "from_cache": True}

        if not self.is_live_available():
            return {"success": False, "is_live": False, "reason": "Bhashini credentials not configured"}
        try:
            cfg = self._get_pipeline_config("tts", lang)
            resp = requests.post(
                cfg["callback_url"],
                json={
                    "pipelineTasks": [{
                        "taskType": "tts",
                        "config": {
                            "language": {"sourceLanguage": lang},
                            "serviceId": cfg["serviceId"],
                            "gender": gender,
                            "samplingRate": sampling_rate,
                        },
                    }],
                    "inputData": {"input": [{"source": text}]},
                },
                headers=cfg["auth_header"],
                timeout=15,
            )
            resp.raise_for_status()
            audio_b64 = resp.json()["pipelineResponse"][0]["audio"][0]["audioContent"]
            self._cache_tts(cache_key, audio_b64)
            return {"success": True, "is_live": True, "audioContent": audio_b64}
        except Exception as e:
            print(f"[Bhashini Service] TTS fallback to browser voice: {e}")
            return {"success": False, "is_live": False, "reason": str(e)}

    def _cache_tts(self, cache_key: str, audio_b64: str) -> None:
        with _cache_lock:
            self._tts_cache[cache_key] = audio_b64
            try:
                with open(_CACHE_PATH, "w", encoding="utf-8") as f:
                    json.dump(self._tts_cache, f)
            except Exception as e:
                print(f"[Bhashini Service] Could not persist TTS cache: {e}")


# Singleton service instance
bhashini_client = BhashiniService()


def _demo():
    """ponytail self-check: fallback mode never crashes and always reports is_live=False.
    Forces fallback regardless of whether .env has real keys."""
    svc = BhashiniService()
    svc.user_id = ""
    svc.api_key = ""
    assert svc.is_live_available() is False
    assert svc.speech_to_text("", "hi") == {"success": False, "is_live": False,
                                             "reason": "Bhashini credentials not configured"}
    assert svc.translate("hello", "en", "en") == {"success": True, "is_live": False, "text": "hello"}
    r = svc.translate("hello", "en", "hi")
    assert r["success"] is False and r["is_live"] is False
    r = svc.text_to_speech("uncached phrase for the self-check", "hi")
    assert r["success"] is False and r["is_live"] is False
    assert svc.text_to_speech("", "hi") == {"success": False, "is_live": False, "reason": "empty text"}
    print("bhashini_service self-check passed (fallback mode)")


if __name__ == "__main__":
    _demo()
