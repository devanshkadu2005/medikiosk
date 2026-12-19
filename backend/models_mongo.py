"""
MediKiosk MongoDB Collections & Document Schemas
Schema reference definitions for MongoDB BSON records.
"""

from datetime import datetime, timezone

def create_patient_document(abha_id, full_name, age, gender, phone, language="en"):
    """MongoDB Document Schema for Patient Collection."""
    return {
        "abha_id": abha_id,
        "full_name": full_name,
        "age": int(age) if age else None,
        "gender": gender,
        "phone": phone,
        "preferred_language": language,
        "created_at": datetime.now(timezone.utc).isoformat()
    }

def create_encounter_document(patient_id, abha_id, care_mode, symptom_category, answers, vitals, triage, scanned_doc, fhir_payload, patient_info=None, chief_complaint=None, scanned_docs=None):
    """MongoDB Document Schema for Encounters Collection.

    patient_info: the full {full_name, age, gender, phone} the frontend sends —
    previously accepted here but never actually stored, only patient_id/abha_id
    were kept. Every GET /api/encounters (which the doctor queue re-fetches on
    every login/navigation, not just once) reconstructed encounters from this
    document and had no real name to work with, so the frontend's own fallback
    chain silently defaulted every encounter to "Rajesh Verma" regardless of
    who actually submitted it — confirmed live: a freshly signed-up patient's
    submitted encounter showed the demo default name in the doctor's queue
    the moment anything else triggered a queue refresh.

    chief_complaint: the patient's own words, kept separate from
    symptom_category (the categorized bucket, e.g. "Chest Pain / Heart") —
    the caller previously collapsed both into the single symptom_category
    slot, preferring chief_complaint when present, so a GET refresh replaced
    the clean category label the doctor queue displays with a raw sentence.
    """
    return {
        "encounter_id": f"ENC-{int(datetime.now(timezone.utc).timestamp())}",
        "patient_id": str(patient_id),
        "abha_id": abha_id,
        "patient": patient_info or {},
        "chief_complaint": chief_complaint or "",
        "care_mode": care_mode, # "allopathy" | "ayush"
        "symptom_category": symptom_category,
        "answers": answers, # SOCRATES & AYUSH Dashavidha Pariksha
        "vitals": vitals, # { temperature_c, heart_rate_bpm, spo2_percent }
        "triage": {
            "priority": triage.get("priority", "ROUTINE"),
            "is_red_flag": triage.get("isRedFlag", False),
            "risk_percentage": triage.get("riskPercentage", 15),
            "risk_level": triage.get("riskLevel", "LOW_ROUTINE"),
            "red_flags": triage.get("redFlags", [])
        },
        "scanned_doc": scanned_doc, # AI OCR extracted medications & lab flags
        "scanned_docs": scanned_docs or [], # Module B: full chronologically-sorted document list (may be empty/single-item; scanned_doc above is unchanged and still the one every existing reader uses)
        "fhir_payload": fhir_payload, # ABDM HL7 FHIR R4 Bundle JSON
        "status": "PRIORITY_ALERT" if triage.get("isRedFlag") else "QUEUED",
        "doctor_notes": "",
        "created_at": datetime.now(timezone.utc).isoformat()
    }

def create_vitals_telemetry_document(temperature_c, heart_rate_bpm, spo2_percent, respiratory_rate=16, source="Peripheral Sensors"):
    """MongoDB Document Schema for Real-time Hardware Vitals Stream Collection."""
    return {
        "temperature_c": float(temperature_c),
        "heart_rate_bpm": int(heart_rate_bpm),
        "spo2_percent": int(spo2_percent),
        "respiratory_rate": int(respiratory_rate),
        "source": source,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
