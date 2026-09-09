import os
import sys
import json
import requests
from datetime import datetime, timezone
from flask import Flask, request, jsonify, render_template_string
from flask_cors import CORS
from pymongo import MongoClient

from PIL import Image
import io
import base64
import pypdf

try:
    import pytesseract
    tesseract_paths = [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        os.environ.get("TESSERACT_CMD", "")
    ]
    for t_path in tesseract_paths:
        if t_path and os.path.exists(t_path):
            pytesseract.pytesseract.tesseract_cmd = t_path
            break
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Load .env if present. Nothing else in the app reads it, and the Gemini key has to
# come from somewhere that is not the repo.
try:
    _env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if os.path.exists(_env):
        for _line in open(_env, encoding="utf-8"):
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _v = _line.split("=", 1)
                os.environ.setdefault(_k.strip(), _v.split("#")[0].strip())
except Exception:
    pass

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
# A ladder, not one model. The free tier is quota-limited per model and we hit 429 on
# gemini-3.5-flash during a single evening of testing; on demo day that would silently
# drop OCR back to Tesseract. Lite first: transcription does not need the big model,
# and it has its own quota. Each rung is tried on 429 or any error.
GEMINI_OCR_MODELS = [m.strip() for m in os.environ.get(
    "MK_GEMINI_OCR_MODELS",
    "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash,gemini-flash-lite-latest"
).split(",") if m.strip()]


def gemini_read_document(image_bytes, mime_type="image/jpeg"):
    """Transcribe a photographed prescription with Gemini.

    WHY THIS EXISTS: Tesseract is an OCR engine trained on printed type. On a phone
    photo of Indian handwritten OPD notes it returned "y Tob pugrert on 6157)" for
    "1 Tab Augmentin 625mg" — damage no downstream regex can undo. A multimodal model
    reads the same image with document context, which is the actual problem here.

    Returns plain text, or "" so the caller falls through to Tesseract. Never raises:
    an OCR provider being down must not take the scan endpoint with it.
    """
    if not GEMINI_API_KEY or not image_bytes:
        return ""

    prompt = (
        "Transcribe this medical prescription or lab report EXACTLY as written. "
        "Preserve the original line breaks and the order of lines. "
        "Keep drug names, dosages (mg/ml/tsp), frequencies (1-0-1, BD, TDS, SOS, tid) "
        "and durations exactly as they appear. "
        "Do not summarise, do not translate, do not add any commentary, and do not "
        "correct or complete anything you cannot actually read — transcribe only what "
        "is on the page. Output the raw text and nothing else."
    )
    body = {
        "contents": [{"parts": [
            {"text": prompt},
            {"inline_data": {"mime_type": mime_type,
                             "data": base64.b64encode(image_bytes).decode()}}
        ]}],
        "generationConfig": {"temperature": 0}
    }
    for model in GEMINI_OCR_MODELS:
        try:
            r = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                params={"key": GEMINI_API_KEY}, json=body, timeout=45)
            if r.status_code == 200:
                parts = r.json()["candidates"][0]["content"]["parts"]
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    print(f"OCR: read by Gemini ({model}), {len(text)} chars")
                    return text
            else:
                # 429 = that model's free quota is spent for now; try the next rung.
                print(f"OCR: {model} HTTP {r.status_code}, trying next")
        except Exception as err:
            print(f"OCR: {model} unavailable ({type(err).__name__}), trying next")
    return ""


from models_mongo import create_patient_document, create_encounter_document, create_vitals_telemetry_document
from ocr_parser import parse_medical_text
# Module D (Consent, Privacy & ABDM Integration): abdm_service.py was fully
# built (dual-mode — real NHA Gateway when credentials are set, high-fidelity
# simulator otherwise) but only ever imported by app.py, the SQLite/SQLAlchemy
# backend that isn't the one this project actually runs (package.json's
# dev:backend script points at this file). It sat disconnected from every
# request the app actually serves. Wired in below.
from abdm_service import abdm_client
# Module A (Voice): same dual-mode pattern as abdm_service — real Bhashini
# ULCA pipeline when BHASHINI_USER_ID/BHASHINI_ULCA_API_KEY are set, graceful
# is_live=False fallback otherwise so the existing browser Web Speech API
# (src/services/speech.js) keeps working completely undisturbed.
from bhashini_service import bhashini_client

app = Flask(__name__)
CORS(app)

# MongoDB Database Connection Setup
MONGO_URI = os.environ.get('MONGO_URI', 'mongodb://localhost:27017/medikiosk')
try:
    mongo_client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
    db = mongo_client.get_database()
    mongo_client.server_info() # Test connection
    print(f"Connected to MongoDB at {MONGO_URI}")
    IS_MONGO_ONLINE = True
except Exception as err:
    print(f"MongoDB connection warning ({err}). Operating in Mongo-fallback mode.")
    IS_MONGO_ONLINE = False

fallback_db = {
    "patients": [],
    "encounters": [],
    "vitals": [{
        "temperature_c": 37.0,
        "heart_rate_bpm": 72,
        "spo2_percent": 98,
        "source": "MongoDB Standby Stream",
        "timestamp": datetime.now(timezone.utc).isoformat()
    }]
}

def serialize_mongo(doc):
    """Recursively convert ObjectId and datetime objects to JSON-serializable types."""
    if doc is None:
        return None
    if isinstance(doc, list):
        return [serialize_mongo(item) for item in doc]
    if isinstance(doc, dict):
        res = {}
        for k, v in doc.items():
            if k == '_id':
                res[k] = str(v)
            elif isinstance(v, datetime):
                res[k] = v.isoformat()
            elif isinstance(v, (dict, list)):
                res[k] = serialize_mongo(v)
            else:
                res[k] = v
        return res
    return doc

# --- 1. MONGODB HEALTH & DASHBOARD ROUTE ---

@app.route('/', methods=['GET'])
def mongo_dashboard():
    return render_template_string("""
    <!DOCTYPE html>
    <html>
    <head>
        <title>MediKiosk MongoDB API Server</title>
        <link href="https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css" rel="stylesheet">
    </head>
    <body class="bg-slate-950 text-slate-100 p-8">
        <div class="max-w-4xl mx-auto space-y-6">
            <div class="p-6 bg-slate-900 border border-slate-800 rounded-2xl flex items-center justify-between">
                <div>
                    <h1 class="text-2xl font-bold text-teal-400">🍃 MediKiosk MongoDB REST API Server</h1>
                    <p class="text-slate-400 text-xs mt-1">Database & API Service connected to MongoDB</p>
                </div>
                <span class="px-3 py-1 bg-emerald-500/20 text-emerald-300 font-mono text-xs rounded-lg font-bold">
                    MONGODB: {{ 'ONLINE' if is_mongo else 'STANDBY DEMO' }}
                </span>
            </div>

            <div class="p-6 bg-slate-900 border border-slate-800 rounded-2xl space-y-3 font-mono text-xs">
                <h2 class="text-sm font-bold text-slate-300">MongoDB API Endpoints</h2>
                <a href="/api/mongo/health" target="_blank" class="block p-3 bg-slate-950 rounded-xl border border-slate-800 text-teal-300">GET /api/mongo/health - MongoDB Status</a>
                <a href="/api/mongo/vitals" target="_blank" class="block p-3 bg-slate-950 rounded-xl border border-slate-800 text-cyan-300">GET / POST /api/mongo/vitals - Telemetry Collection</a>
                <a href="/api/mongo/encounters" target="_blank" class="block p-3 bg-slate-950 rounded-xl border border-slate-800 text-purple-300">GET / POST /api/mongo/encounters - Encounters Collection</a>
                <a href="/api/mongo/patients" target="_blank" class="block p-3 bg-slate-950 rounded-xl border border-slate-800 text-amber-300">GET / POST /api/mongo/patients - Patients Collection</a>
            </div>
        </div>
    </body>
    </html>
    """, is_mongo=IS_MONGO_ONLINE)

@app.route('/api/mongo/health', methods=['GET'])
@app.route('/api/health', methods=['GET'])
def health_check():
    return jsonify({
        "status": "online",
        "database": "MongoDB",
        "mongo_connected": IS_MONGO_ONLINE,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }), 200

# --- 2. MONGODB VITALS TELEMETRY API ---

@app.route('/api/mongo/vitals', methods=['GET', 'POST'])
@app.route('/api/vitals', methods=['GET', 'POST'])
def mongo_vitals():
    req_json = request.get_json(silent=True) or {}
    if request.method == 'POST':
        data = req_json or request.form or {}
        doc = create_vitals_telemetry_document(
            data.get("temperature_c", 37.0),
            data.get("heart_rate_bpm", 72),
            data.get("spo2_percent", 98),
            data.get("respiratory_rate", 16),
            data.get("source", "MongoDB Hardware Sensor")
        )
        if IS_MONGO_ONLINE:
            db.vitals.insert_one(doc)
        else:
            fallback_db["vitals"].append(doc)
        return jsonify({"message": "Vitals saved to MongoDB collection", "vitals": serialize_mongo(doc)}), 200

    if IS_MONGO_ONLINE:
        latest = db.vitals.find_one(sort=[("timestamp", -1)])
    else:
        latest = fallback_db["vitals"][-1] if fallback_db["vitals"] else None

    return jsonify(serialize_mongo(latest or fallback_db["vitals"][0])), 200

# --- 3. MONGODB PATIENTS API ---

@app.route('/api/mongo/patients', methods=['GET', 'POST'])
@app.route('/api/patients', methods=['GET', 'POST'])
def mongo_patients():
    req_json = request.get_json(silent=True) or {}
    if request.method == 'POST':
        data = req_json or request.form or {}
        doc = create_patient_document(
            data.get("abha_id", "91-8840-2910-4491"),
            data.get("full_name", "Rajesh Verma"),
            data.get("age", 52),
            data.get("gender", "Male"),
            data.get("phone", "9876543210"),
            data.get("preferred_language", "en")
        )
        if IS_MONGO_ONLINE:
            existing = db.patients.find_one({"abha_id": doc["abha_id"]})
            if not existing:
                res = db.patients.insert_one(doc)
                doc["_id"] = str(res.inserted_id)
            else:
                doc["_id"] = str(existing["_id"])
        else:
            doc["_id"] = f"mongo-pat-{len(fallback_db['patients']) + 1}"
            fallback_db["patients"].append(doc)

        return jsonify(serialize_mongo(doc)), 200

    if IS_MONGO_ONLINE:
        patients = list(db.patients.find())
    else:
        patients = fallback_db["patients"]

    return jsonify(serialize_mongo(patients)), 200

# --- 3B. ABDM ABHA V3 SERVICES (Module D) ---
# Ported from app.py verbatim except where noted — abdm_client's own methods
# are untouched; only the ONE route that persists a patient record
# (enroll/verify-otp) is adapted from app.py's SQLAlchemy/SQLite call to this
# file's actual Mongo-or-fallback pattern, matching /api/mongo/patients above.

@app.route('/api/abdm/enroll/request-otp', methods=['POST'])
def abdm_enroll_request_otp():
    """Section 3.0 Step 1: Generate Aadhaar OTP for ABHA creation."""
    data = request.get_json(silent=True) or {}
    aadhaar_number = data.get("aadhaar", "")
    result = abdm_client.request_aadhaar_enroll_otp(aadhaar_number)
    return jsonify(result), 200 if result.get("success") else 400


def _persist_abdm_patient(profile, full_name, age, mobile, consent, kyc_verified):
    """Shared by both enrollment routes below (Aadhaar and mobile-only) —
    same dedupe-by-abha_id / Mongo-or-fallback persistence either way."""
    doc = create_patient_document(
        profile.get("ABHANumber"),
        profile.get("name", full_name or "New Patient"),
        age,
        profile.get("gender", "M"),
        profile.get("mobile", mobile),
        "en",
    )
    doc.update({
        "abha_number": profile.get("ABHANumber"),
        "phr_address": (profile.get("phrAddress") or [None])[0],
        "profile_photo": profile.get("photo"),
        "kyc_verified": kyc_verified,
        "address_details": {
            "address": profile.get("address"),
            "stateName": profile.get("stateName"),
            "districtName": profile.get("districtName"),
            "pinCode": profile.get("pinCode"),
        },
        "consent_record": consent,
    })
    if IS_MONGO_ONLINE:
        existing = db.patients.find_one({"abha_id": doc["abha_id"]})
        if not existing:
            res = db.patients.insert_one(doc)
            doc["_id"] = str(res.inserted_id)
        else:
            doc["_id"] = str(existing["_id"])
    else:
        existing = next((p for p in fallback_db["patients"] if p.get("abha_id") == doc["abha_id"]), None)
        if not existing:
            doc["_id"] = f"mongo-pat-{len(fallback_db['patients']) + 1}"
            fallback_db["patients"].append(doc)


@app.route('/api/abdm/enroll/verify-otp', methods=['POST'])
def abdm_enroll_verify_otp():
    """Section 3.0 Step 3: Enrol ABHA via Aadhaar OTP with mandatory v1.4 consent."""
    data = request.get_json(silent=True) or {}
    txn_id = data.get("txnId", "")
    otp = data.get("otp", "")
    mobile = data.get("mobile", "")
    consent = data.get("consent", {})
    full_name = data.get("full_name", "")

    result = abdm_client.enrol_by_aadhaar(
        txn_id=txn_id, otp=otp, mobile=mobile, consent=consent, full_name=full_name
    )

    if result.get("success"):
        profile = result.get("ABHAProfile", {})
        # ABHA profile doesn't return age; unknown until the patient states it.
        _persist_abdm_patient(profile, full_name, 30, mobile, consent, kyc_verified=True)
        return jsonify(result), 200
    return jsonify(result), 400

@app.route('/api/abdm/enroll/mobile', methods=['POST'])
def abdm_enroll_mobile():
    """
    ABHA creation via mobile number + self-declared demographics — no
    Aadhaar, no eKYC. The default new-patient path: collecting a full
    Aadhaar number on a public kiosk is a real privacy cost the Aadhaar
    flow above pays for a stronger identity guarantee this doesn't need
    for most first-time OPD visits. Uses the same OTP txn issued by
    /api/abdm/login/request-otp (identical mobile-OTP mechanics), so the
    frontend only ever calls one OTP-request endpoint regardless of which
    enrollment method follows it.
    """
    data = request.get_json(silent=True) or {}
    txn_id = data.get("txnId", "")
    otp = data.get("otp", "")
    full_name = data.get("full_name", "")
    year_of_birth = data.get("year_of_birth", "")
    gender = data.get("gender", "M")
    consent = data.get("consent", {})

    current_year = datetime.now(timezone.utc).year
    try:
        age = current_year - int(year_of_birth)
    except (TypeError, ValueError):
        age = 30

    result = abdm_client.enrol_by_mobile(
        txn_id=txn_id, otp=otp, full_name=full_name, year_of_birth=year_of_birth,
        gender=gender, consent=consent
    )

    if result.get("success"):
        profile = result.get("ABHAProfile", {})
        _persist_abdm_patient(profile, full_name, age, profile.get("mobile", ""), consent, kyc_verified=False)
        return jsonify(result), 200
    return jsonify(result), 400

@app.route('/api/abdm/enroll/suggestions', methods=['GET'])
def abdm_address_suggestions():
    """Section 3.0 Step 6a: Get suggested custom ABHA addresses."""
    txn_id = request.args.get("txnId", "")
    name = request.args.get("name", "Rajesh Verma")
    result = abdm_client.get_address_suggestions(txn_id, name)
    return jsonify(result), 200

@app.route('/api/abdm/enroll/create-address', methods=['POST'])
def abdm_create_custom_address():
    """Section 3.0 Step 6b: Link custom preferred ABHA address."""
    data = request.get_json(silent=True) or {}
    txn_id = data.get("txnId", "")
    abha_address = data.get("abhaAddress", "")
    result = abdm_client.create_custom_abha_address(txn_id, abha_address)
    return jsonify(result), 200

@app.route('/api/abdm/login/request-otp', methods=['POST'])
def abdm_login_request_otp():
    """Section 6.3 Step 1: Generate Login OTP via Mobile/ABHA."""
    data = request.get_json(silent=True) or {}
    identifier = data.get("identifier", "")
    login_hint = data.get("loginHint", "mobile")
    result = abdm_client.request_login_otp(identifier, login_hint)
    return jsonify(result), 200 if result.get("success") else 400

@app.route('/api/abdm/login/verify-otp', methods=['POST'])
def abdm_login_verify_otp():
    """Section 6.3 Step 2: Verify Login OTP and fetch ABHA accounts."""
    data = request.get_json(silent=True) or {}
    txn_id = data.get("txnId", "")
    otp = data.get("otp", "")
    consent = data.get("consent", {"code": "abha-enrollment", "version": "1.4"})
    result = abdm_client.verify_login_otp(txn_id, otp, consent)
    return jsonify(result), 200 if result.get("success") else 400

@app.route('/api/abdm/card', methods=['POST'])
def abdm_generate_card():
    """Section 9.0 & 10.0: Generate Digital ABHA Health Card payload & QR."""
    data = request.get_json(silent=True) or {}
    result = abdm_client.generate_abha_card_data(data)
    return jsonify(result), 200

# --- 3C. BHASHINI VOICE SERVICES (Module A) ---
# Not yet called by the frontend — src/services/speech.js's browser-based
# Web Speech API is the live voice path and stays untouched. These routes
# exist so going live is a paste-in-the-key operation (set BHASHINI_USER_ID
# + BHASHINI_ULCA_API_KEY) with no further backend/frontend rewiring needed.

@app.route('/api/bhashini/status', methods=['GET'])
def bhashini_status():
    return jsonify({"is_live": bhashini_client.is_live_available()}), 200

@app.route('/api/bhashini/asr', methods=['POST'])
def bhashini_asr():
    data = request.get_json(silent=True) or {}
    result = bhashini_client.speech_to_text(
        data.get("audioContent", ""), data.get("language", "en"),
        data.get("audioFormat", "wav"), data.get("samplingRate", 16000)
    )
    return jsonify(result), 200 if result.get("success") else 503

@app.route('/api/bhashini/translate', methods=['POST'])
def bhashini_translate():
    data = request.get_json(silent=True) or {}
    result = bhashini_client.translate(
        data.get("text", ""), data.get("sourceLanguage", "en"), data.get("targetLanguage", "en")
    )
    return jsonify(result), 200 if result.get("success") else 503

@app.route('/api/bhashini/tts', methods=['POST'])
def bhashini_tts():
    data = request.get_json(silent=True) or {}
    result = bhashini_client.text_to_speech(
        data.get("text", ""), data.get("language", "en"), data.get("gender", "female")
    )
    return jsonify(result), 200 if result.get("success") else 503

# --- 4. MONGODB ENCOUNTERS & TRIAGE API ---

@app.route('/api/mongo/encounters', methods=['GET', 'POST'])
@app.route('/api/encounters', methods=['GET', 'POST'])
def mongo_encounters():
    req_json = request.get_json(silent=True) or {}
    if request.method == 'POST':
        data = req_json or request.form or {}
        patient_info = data.get("patient", {})
        answers = data.get("answers", {})
        # Answers the patient gave to the AI-generated follow-up questions. Merged
        # into the same answers dict (mirroring how backend/app.py stores them) so
        # they land on the record rather than being dropped on submit.
        ai_answers = data.get("aiAnswers", {})
        if ai_answers:
            answers = {**answers, "ai_follow_up": ai_answers}
        vitals = data.get("vitals", {})
        triage = data.get("triage", {})
        scanned_doc = data.get("scannedDoc", {})
        fhir_payload = data.get("fhirPayload", {})

        doc = create_encounter_document(
            patient_info.get("abha_id", "91-8840-2910-4491"),
            patient_info.get("abha_id", "91-8840-2910-4491"),
            data.get("careMode", "allopathy"),
            data.get("symptomCategory", "Routine Checkup"),
            answers,
            vitals,
            triage,
            scanned_doc,
            fhir_payload,
            patient_info=patient_info,
            chief_complaint=data.get("chief_complaint", ""),
            scanned_docs=data.get("scannedDocs", [])
        )

        if IS_MONGO_ONLINE:
            res = db.encounters.insert_one(doc)
            doc["_id"] = str(res.inserted_id)
        else:
            doc["_id"] = f"mongo-enc-{len(fallback_db['encounters']) + 1}"
            fallback_db["encounters"].append(doc)

        return jsonify({"success": True, "encounter": serialize_mongo(doc)}), 201

    if IS_MONGO_ONLINE:
        encounters = list(db.encounters.find().sort("triage.risk_percentage", -1))
    else:
        encounters = fallback_db["encounters"]

    return jsonify(serialize_mongo(encounters)), 200

@app.route('/api/mongo/encounters/<enc_id>/approve', methods=['PUT', 'POST'])
@app.route('/api/encounters/<enc_id>/approve', methods=['PUT', 'POST'])
def approve_encounter(enc_id):
    """Doctor sign-off route: updates status to COMPLETED_SIGNED_OFF and attaches notes."""
    req_json = request.get_json(silent=True) or {}
    notes = req_json.get("doctor_notes", "") if req_json else request.form.get("doctor_notes", "")
    
    if IS_MONGO_ONLINE:
        db.encounters.update_one(
            {"encounter_id": enc_id},
            {"$set": {
                "status": "COMPLETED_SIGNED_OFF",
                "doctor_notes": notes,
                "signed_at": datetime.now(timezone.utc).isoformat()
            }}
        )
    else:
        for enc in fallback_db["encounters"]:
            if enc.get("encounter_id") == enc_id or enc.get("_id") == enc_id:
                enc["status"] = "COMPLETED_SIGNED_OFF"
                enc["doctor_notes"] = notes
                enc["signed_at"] = datetime.now(timezone.utc).isoformat()

    return jsonify({
        "success": True,
        "message": f"Encounter {enc_id} successfully signed off and saved to MongoDB.",
        "status": "COMPLETED_SIGNED_OFF"
    }), 200

# --- 5. REAL PDF & IMAGE OCR SCAN API ENDPOINT ---

@app.route('/api/ocr/scan', methods=['POST'])
def ocr_scan():
    """Python Real PDF, Written Notes & Image OCR API Endpoint."""
    try:
        extracted_text = ""
        req_json = request.get_json(silent=True) or {}

        # 1. Process PDF or Image File Upload
        if 'file' in request.files:
            file = request.files['file']
            filename = file.filename.lower()

            if filename.endswith('.pdf'):
                # Extract text directly from PDF pages using PyPDF
                reader = pypdf.PdfReader(file.stream)
                text_runs = []
                for page in reader.pages:
                    txt = page.extract_text()
                    if txt: text_runs.append(txt)
                extracted_text = "\n".join(text_runs)
            else:
                # Process image file. Gemini first: it reads handwriting, Tesseract
                # does not. Tesseract stays as the offline fallback.
                file.stream.seek(0)
                raw_bytes = file.stream.read()
                extracted_text = gemini_read_document(raw_bytes, file.mimetype or "image/jpeg")
                if not extracted_text:
                    img = Image.open(io.BytesIO(raw_bytes))
                    try:
                        import pytesseract
                        from PIL import ImageEnhance
                        img_gray = img.convert('L')
                        enhancer = ImageEnhance.Contrast(img_gray)
                        img_enhanced = enhancer.enhance(2.0)
                        extracted_text = pytesseract.image_to_string(img_enhanced, config='--psm 6')
                        if not extracted_text.strip():
                            extracted_text = pytesseract.image_to_string(img_enhanced)
                    except Exception:
                        extracted_text = f"Scanned Image File ({img.width}x{img.height}px)"

        elif ('image_base64' in req_json) or (request.form and 'image_base64' in request.form):
            b64_val = req_json.get('image_base64') or request.form.get('image_base64')
            b64_str = b64_val.split(',')[-1]
            img_data = base64.b64decode(b64_str)
            # The live camera path — the one that produced unreadable Tesseract output.
            extracted_text = gemini_read_document(img_data, "image/jpeg")
            if not extracted_text:
                img = Image.open(io.BytesIO(img_data))
                try:
                    import pytesseract
                    from PIL import ImageEnhance
                    img_gray = img.convert('L')
                    enhancer = ImageEnhance.Contrast(img_gray)
                    img_enhanced = enhancer.enhance(2.0)
                    extracted_text = pytesseract.image_to_string(img_enhanced, config='--psm 6')
                    if not extracted_text.strip():
                        extracted_text = pytesseract.image_to_string(img_enhanced)
                except Exception:
                    extracted_text = f"Captured Camera Snapshot ({img.width}x{img.height}px)"

        elif ('raw_text' in req_json or 'text' in req_json) or (request.form and ('raw_text' in request.form or 'text' in request.form)):
            extracted_text = req_json.get('raw_text') or req_json.get('text') or request.form.get('raw_text') or request.form.get('text', '')

        # Parse extracted text using Medical NLP Engine
        parsed_result = parse_medical_text(extracted_text)

        return jsonify({
            "success": True,
            "docType": parsed_result["docType"],
            "rawText": extracted_text,
            "extracted": parsed_result
        }), 200

    except Exception as err:
        print("OCR Scan Endpoint Error:", err)
        return jsonify({"success": False, "error": str(err)}), 500

# --- LOCAL OLLAMA DYNAMIC QUESTIONING ---
# Ported from backend/app.py so the whole app can run on ONE backend. app.py is the
# SQLite build: it has no Gemini OCR, no /api/translations route and no doctor
# sign-off route, so running it to get this feature would have cost all three.
# The import stays inside the try: with Ollama absent this route 503s and the
# frontend falls back to the deterministic decision tree, which is the intended
# degrade path — the kiosk must never hard-fail because a local model is missing.

@app.route('/api/ai/next-question', methods=['POST'])
def generate_next_ai_question():
    """Generate one validated local Ollama question or signal frontend fallback."""
    data = request.get_json(silent=True) or {}

    try:
        from ollama_question_harness import generate_question

        result = generate_question(
            chief_complaint=data.get('chief_complaint', ''),
            track=data.get('track', 'allopathy'),
            module=data.get('module', 'general'),
            prior_qa=data.get('prior_qa', []),
            last_answer=data.get('last_answer', ''),
        )
        return jsonify({"success": True, "question": result}), 200
    except Exception as err:
        app.logger.warning("[AI_FALLBACK] %s", err)
        return jsonify({
            "success": False,
            "fallback": "decision_tree",
            "error": "Local AI question generation unavailable",
        }), 503

@app.route('/api/ai/summarize-encounter', methods=['POST'])
def summarize_encounter():
    """Module C: draft the structured physician-facing summary via Ollama.
    On-demand only (doctor clicks a button) — never blocks loading the
    queue, and always lands in an editable field, never auto-saved."""
    data = request.get_json(silent=True) or {}
    try:
        from ollama_question_harness import generate_case_summary
        summary = generate_case_summary(data)
        return jsonify({"success": True, "summary": summary}), 200
    except Exception as err:
        app.logger.warning("[AI_SUMMARY_FALLBACK] %s", err)
        return jsonify({
            "success": False,
            "error": "Local AI summary generation unavailable",
        }), 503

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    print(f"MediKiosk MongoDB API Server running on http://0.0.0.0:{port}")
    app.run(host='0.0.0.0', port=port, debug=False, use_reloader=False)
