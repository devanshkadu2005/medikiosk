"""
MediKiosk Dynamic Clinical NLP & History Synthesis Engine
Advanced medical OCR text normalizer, Indian & global brand drug entity extractor,
paper vitals parser, and clinical history synthesis engine.
"""

import re
from datetime import datetime, timezone

# Common Brand -> Generic & Class Knowledge Map
KNOWN_DRUG_MAP = {
    "dolo": {"generic": "Paracetamol 650mg", "class": "Antipyretic / Analgesic"},
    "crocin": {"generic": "Paracetamol", "class": "Antipyretic / Analgesic"},
    "pcm": {"generic": "Paracetamol", "class": "Antipyretic / Analgesic"},
    "calpol": {"generic": "Paracetamol", "class": "Antipyretic / Analgesic"},
    "pantocid": {"generic": "Pantoprazole 40mg", "class": "Proton Pump Inhibitor"},
    "pan": {"generic": "Pantoprazole 40mg", "class": "Proton Pump Inhibitor"},
    "pan-d": {"generic": "Pantoprazole + Domperidone", "class": "Anti-Reflux PPI"},
    "omez": {"generic": "Omeprazole 20mg", "class": "Proton Pump Inhibitor"},
    "azithral": {"generic": "Azithromycin 500mg", "class": "Macrolide Antibiotic"},
    "azithromycin": {"generic": "Azithromycin", "class": "Macrolide Antibiotic"},
    "amox": {"generic": "Amoxicillin", "class": "Penicillin Antibiotic"},
    "augmentin": {"generic": "Amoxicillin + Clavulanic Acid 625mg", "class": "Broad-Spectrum Antibiotic"},
    "zifi": {"generic": "Cefixime 200mg", "class": "Cephalosporin Antibiotic"},
    "telma": {"generic": "Telmisartan 40mg", "class": "ARB Antihypertensive"},
    "telmisartan": {"generic": "Telmisartan", "class": "ARB Antihypertensive"},
    "glycomet": {"generic": "Metformin 500mg", "class": "Biguanide Antidiabetic"},
    "metformin": {"generic": "Metformin", "class": "Biguanide Antidiabetic"},
    "amlokind": {"generic": "Amlodipine 5mg", "class": "Calcium Channel Blocker"},
    "amlodipine": {"generic": "Amlodipine", "class": "Calcium Channel Blocker"},
    "atorva": {"generic": "Atorvastatin 10mg", "class": "Statin Lipid Lowering"},
    "atorvastatin": {"generic": "Atorvastatin", "class": "Statin Lipid Lowering"},
    "allegra": {"generic": "Fexofenadine 120mg", "class": "Non-Sedating Antihistamine"},
    "cetirizine": {"generic": "Cetirizine 10mg", "class": "Antihistamine"},
    "montair-lc": {"generic": "Montelukast + Levocetirizine", "class": "Anti-Asthmatic / Antiallergic"},
    "combiflam": {"generic": "Ibuprofen + Paracetamol", "class": "NSAID Analgesic"},
    "voveran": {"generic": "Diclofenac 50mg", "class": "NSAID Anti-inflammatory"},
    "ecosprin": {"generic": "Aspirin 75mg", "class": "Antiplatelet / Blood Thinner"}
}

def looks_like_ocr_garbage(name=""):
    """Reject a candidate drug name that is almost certainly OCR noise, not a drug.

    Reported failure: "Manitat and ontonanatly 15 mcg" — two garbled non-words joined
    by "and" — was accepted as an ACTIVE medication purely because it sat next to a
    unit ("mcg"). A real Indian prescription essentially never writes a combination
    drug as "X and Y"; combinations are written "X + Y" or "X/Y" (see KNOWN_DRUG_MAP —
    not one entry uses "and"). So a bare " and " joining two words, NEITHER of which
    resembles anything in the known-brand map, is treated as camera/OCR noise rather
    than a medicine name.

    This is deliberately narrow. It catches the specific pattern reported, not general
    hallucination — rejecting on "doesn't match our ~24-brand map" alone would also
    reject the vast majority of real, legitimate drugs that map simply does not list.
    General hallucination rejection needs an actual drug formulary (RxNorm / the Ayush
    NAMASTE codes) or the LLM structured-extraction path the roadmap describes; regex
    has no dictionary to check against, and pretending otherwise would be worse than
    admitting the limit.
    """
    import difflib
    m = re.match(r'^(.+?)\s+and\s+(.+)$', (name or '').strip(), re.I)
    if not m:
        return False
    left, right = m.group(1).strip().lower(), m.group(2).strip().lower()
    matches = lambda w: bool(difflib.get_close_matches(w, KNOWN_DRUG_MAP.keys(), n=1, cutoff=0.6))
    return not (matches(left) or matches(right))


def correct_drug_name(name=""):
    """Repair an OCR misread of a drug name against the known-brand map.

    A camera photo of handwriting gave "Augmestin" for Augmentin. Left alone that is a
    drug nobody dispenses, and the class lookup misses too. difflib against the map is
    enough for single-character damage and cannot invent a name that is not already in
    the map.

    Returns (corrected_name, was_corrected). The caller keeps the flag so the doctor is
    told the software changed a drug name rather than being shown a silent edit —
    correcting a medicine behind a clinician's back is not a safe default.
    """
    import difflib

    key = (name or "").strip().lower()
    if not key or key in KNOWN_DRUG_MAP:
        return name, False
    # 0.82 keeps "Augmestin"->"Augmentin" (0.94) and rejects distinct drugs such as
    # "Amlodipine" vs "Amlokind". Tighten before loosening: a wrong correction on a
    # medicine is worse than no correction.
    hit = difflib.get_close_matches(key, KNOWN_DRUG_MAP.keys(), n=1, cutoff=0.82)
    if not hit or len(key) < 5:
        return name, False
    return hit[0].capitalize(), True


# --- Assertion status -------------------------------------------------------------
# A drug on the page is not necessarily a drug the patient is taking. "I am stopping
# his Ibuprofen" was being recorded as ACTIVE Ibuprofen, which is the most dangerous
# thing this parser can do: a discontinued medicine presented as current.
# Scope is the LINE, never the whole document — "stopping" on one line must not
# discontinue the drug started on the next.
_STOP_WORDS = re.compile(
    r'\b(?:stop(?:ped|ping)?|discontinu(?:e|ed|ing)|withhold|withheld|omit(?:ted)?|'
    r'ceas(?:e|ed|ing)|cancel(?:led)?|off\s+(?:the\s+)?(?:tab|cap|drug|med)|'
    r'no\s+longer|do\s+not\s+(?:take|continue)|deprescrib\w*)\b', re.I)
_COND_WORDS = re.compile(
    r'\b(?:SOS|PRN|p\.r\.n|if\s+(?:needed|required|necessary|fever|pain)|'
    r'when\s+(?:needed|required)|as\s+(?:needed|required)|only\s+if|in\s+case\s+of)\b',
    re.I)


def classify_assertion(scope=""):
    """ACTIVE | DISCONTINUED | CONDITIONAL for one prescription line.

    Discontinuation outranks conditional: a drug that has been stopped is stopped,
    even if it was originally an SOS medicine.
    """
    if _STOP_WORDS.search(scope or ""):
        return "DISCONTINUED"
    if _COND_WORDS.search(scope or ""):
        return "CONDITIONAL"
    return "ACTIVE"


# Narrative words that ride along in front of a drug name when the prescription is
# written as prose rather than a numbered list: "Starting Tab Pantocid", "his current
# prescription of Ibuprofen". Stripped repeatedly until the name settles.
_NARRATIVE_PREFIX = re.compile(
    r'^(?:start(?:ing|ed)?|stop(?:ping|ped)?|discontinu\w*|withhold\w*|withheld|'
    r'continu(?:e|ing)|add(?:ing)?|giv(?:e|ing)|'
    r'tak(?:e|ing)|prescrib(?:e|ed|ing)|prescription|patient|his|her|their|the|of|on|'
    r'with|and|also|current(?:ly)?|regular|daily|instead|Tab|Cap|Inj|Syr|Tablet|'
    # "I am stopping his current prescription of Ibuprofen" was never being reduced
    # past "I am ..." because neither pronoun nor "am/is/was" was in this list, so the
    # discontinuation-linker treated the whole sentence as the drug name instead of
    # peeling down to "Ibuprofen".
    r'Capsule|Ointment|Drops|I|am|is|was|he|she|they|we)\b[\s\.:,-]*', re.I)


def clean_drug_name(raw=""):
    """Peel numbering, dosage form and narrative words off the front of a drug name."""
    name = re.sub(r'^\d+[\.\)]\s*', '', (raw or '').strip())
    for _ in range(6):                       # bounded: "his current prescription of X"
        stripped = _NARRATIVE_PREFIX.sub('', name, count=1).strip()
        if stripped == name:
            break
        name = stripped
    return name.strip(' .:,-')


_BARE_DRUG_LINE = re.compile(
    r'^\s*(?:\d+[\.\)]\s*)?(?:Tab|Cap|Inj|Syr|Tablet|Capsule|Ointment|Drops)?\.?\s*'
    r'([A-Za-z][A-Za-z\-]{2,}(?:\s+[A-Za-z\-]{2,}){0,1})', re.I)

# The next line after a truncated stop sentence is not always the drug — it can just
# as easily be the NEXT section starting ("Advice: rest and fluids."). Without this,
# "Advice" itself was matched as a drug name. Anything that reads as one of these
# headers is never a candidate, no matter how drug-name-shaped its first word looks.
_NOT_A_DRUG_LINE = re.compile(
    r'^\s*(?:adv(?:ice|ised)?|plan|notes?|impression|diagnosis|dx|complain\w*|'
    r'symptoms|c/o|h/o|o/e|medications?|rx)\b[\s:.\-]', re.I)


def name_from_bare_line(line=""):
    """Pull a drug-name candidate off a line that names a drug with no full dose.

    "I am stopping his current prescription of\nTab Ibuprofen" splits the verb from
    its object across two lines — the sentence gives classify_assertion nothing to
    resolve, but the drug name is sitting right there on the next line. Deliberately
    narrow: stops at the first digit (so "Tab Ibuprofen 400mg BD" yields "Ibuprofen",
    not "Ibuprofen 400mg"), rejects the line outright if it reads as some OTHER
    section starting (Advice/Plan/C-O/O-E/...), and only ever looks at ONE specific,
    already-identified line — never a general scan — so it cannot attach the wrong
    drug to the wrong instruction.
    """
    if _NOT_A_DRUG_LINE.match(line or ""):
        return ""
    m = _BARE_DRUG_LINE.match(line or "")
    return m.group(1).strip() if m else ""


# --- Tapering / multi-stage schedules ----------------------------------------------
# "2 tabs daily x3, then 1 tab x3, then 1/2 tab daily" is not one dose — it is three.
# The old parser had no idea a taper existed and quietly kept only the first stage,
# so the record understated the actual (higher, then lower) exposure and lost the
# stop point entirely. A steroid taper is exactly where that kind of quiet loss
# causes harm, so this is treated like the duration fix: when we cannot express the
# real instruction in one field, we say so and preserve it whole rather than guess.
DURATION_UNSPECIFIED = "Not specified"

_TAPER_SPLIT = re.compile(r'\bthen\b|(?<=days),(?=\s*\d)', re.I)


def detect_taper(line=""):
    """Return the list of stage-texts if `line` reads as a tapering schedule, else []."""
    segments = [s.strip(" ,.") for s in _TAPER_SPLIT.split(line or "") if s.strip(" ,.")]
    if len(segments) < 2:
        return []
    # Require at least two segments to actually carry a quantity — otherwise "the
    # patient, then the family..." in a narrative note would be misread as a taper.
    with_qty = [s for s in segments if re.search(r'\d', s)]
    if len(with_qty) < 2:
        return []
    # Stage 1 carries the item number and drug name ("4. Tab Prednisolone 10mg: 2
    # tabs..."); the caller already knows the drug, so trim that prefix for display.
    segments[0] = re.sub(r'^\d+[\.\)]\s*', '', segments[0])
    segments[0] = re.sub(r'^[^:]{0,40}:\s*', '', segments[0])
    return segments

# Duration sits anywhere on the line, not necessarily right after the frequency:
#   "1 tab thrice daily (tid) x 5 days. After food."
# Indian charts also use the /7 and /52 shorthands: 3/7 = 3 days, 2/52 = 2 weeks.
_DURATION = re.compile(
    r'(?:\bx\b|\bfor\b|×)?\s*(\d+(?:\.\d+)?)\s*'
    r'(days?|d\b|weeks?|wks?|w\b|months?|mons?|m\b|/7|/52)',
    re.I)
_DUR_UNITS = {"d": "days", "day": "days", "days": "days", "/7": "days",
              "w": "weeks", "wk": "weeks", "wks": "weeks", "week": "weeks",
              "weeks": "weeks", "/52": "weeks",
              "m": "months", "mon": "months", "mons": "months",
              "month": "months", "months": "months"}


# Specific-first: "once at bedtime every day" must resolve to the nocturnal
# instruction, not the generic "every day" that also appears in the same sentence.
_FREQUENCY_PHRASES = [
    (r'\b(?:at\s+)?bed\s*time\b|\bq\.?h\.?s\b', "bedtime"),
    (r'\bevery\s+night\b|\bat\s+night\b|\bnocte\b', "night"),
    (r'\bevery\s+morning\b|\bin\s+the\s+morning\b|\bon\s+(?:rising|waking)\b', "morning"),
    (r'\bempty\s+stomach\b|\bbefore\s+breakfast\b', "before meals"),
    (r'\bafter\s+meals?\b|\bpost[\s-]?prandial\b', "after meals"),
    (r'\bbefore\s+meals?\b|\bpre[\s-]?prandial\b', "before meals"),
    (r'\bfour\s+times\s+(?:a\s+)?day\b|\bqid\b', "four times daily"),
    (r'\bthrice\s+(?:a\s+)?day\b|\btid\b|\btds\b', "thrice daily"),
    (r'\btwice\s+(?:a\s+)?day\b|\bbid\b|\bbd\b', "twice daily"),
    (r'\bonce\s+(?:a\s+)?day\b|\bonce\s+daily\b|\bod\b', "once daily"),
    (r'\balternate\s+days?\b', "alternate days"),
    (r'\bonce\s+(?:a\s+)?week(?:ly)?\b', "once weekly"),
    (r'\bsos\b|\bp\.?r\.?n\.?\b|\bif\s+needed\b', "SOS"),
    (r'\bstat\b', "STAT"),
]
_FREQUENCY = [(re.compile(p, re.I), label) for p, label in _FREQUENCY_PHRASES]


def extract_frequency(line=""):
    """Find dosing timing described in prose, when the structured pattern missed it.

    "Rosuvastatin 20mg once at bedtime every day" fell back to "As directed": the
    words "once at" between the dose and "bedtime" defeated the strict adjacency the
    main regex expects. Same principle as extract_duration — scan the whole line for
    known timing vocabulary rather than requiring it to sit in one exact position.
    """
    for pattern, label in _FREQUENCY:
        if pattern.search(line or ""):
            return label
    return None


def extract_duration(line=""):
    """Find how long the drug is to be taken, or say we do not know.

    The old code defaulted to "5 days" whenever its narrow pattern missed, which meant
    a 30-day antihypertensive and a prescription with no duration at all both rendered
    as a 5-day course. Inventing a duration on a medication record is worse than
    admitting the paper did not say — a doctor can ask; a wrong number gets trusted.
    """
    for m in _DURATION.finditer(line or ""):
        qty, raw = m.group(1), m.group(2).lower().rstrip('.')
        unit = _DUR_UNITS.get(raw)
        if not unit:
            continue
        num = qty.rstrip('0').rstrip('.') if '.' in qty else qty
        # "1 days" reads wrong; singularise when the quantity is exactly one.
        if num == "1":
            unit = unit[:-1]
        return f"{num} {unit}"
    return DURATION_UNSPECIFIED


def normalize_ocr_text(text=""):
    """Corrects common OCR handwriting misread artifacts."""
    if not text or not isinstance(text, str):
        return ""

    replacements = [
        (r'\b1-O-1\b', '1-0-1'),
        (r'\b1-O-O\b', '1-0-0'),
        (r'\bO-O-1\b', '0-0-1'),
        (r'\bO-1-O\b', '0-1-0'),
        (r'(\d+)O\s*mg\b', r'\g<1>0mg'),
        (r'(\d+)O\s*g\b', r'\g<1>0g'),
        (r'\brnmg\b', 'mg'),
        # Confusions observed on an actual phone photo of a handwritten Rx:
        (r'\bhid\b', 'tid'),               # 't' read as 'h'
        (r'\bfab\b', 'tab'),               # 't' read as 'f'
        (r'\(\s*td\s*\)', '(tid)'),        # "(td)" written for thrice daily
        (r'(\d+)\s*mi\b', r'\g<1>ml'),     # 'ml' read as 'mi'
        (r'\bT\.D\.S\b', 'TDS'),
        (r'\bB\.D\b', 'BD'),
        (r'\bO\.D\b', 'OD'),
        (r'\bTab\.\s*', 'Tab '),
        (r'\bCap\.\s*', 'Cap '),
        (r'\bInj\.\s*', 'Inj '),
        (r'\bDr\.\s*', 'Dr. '),
        # Each of these CONSUMES any unit already present before re-adding one.
        # Previously they only appended, producing "130/80 mmHg mmHg" and "88 bpm/min".
        (r'B\.?P\.?\s*[:\-]?\s*([0-9O0]+)\s*[\/\\]\s*([0-9O0]+)\s*(?:mm\s*Hg)?',
         lambda m: f"BP: {m.group(1).replace('O','0').replace('o','0')}/{m.group(2).replace('O','0').replace('o','0')} mmHg"),
        (r'Pulse\s*[:\-]?\s*(\d{2,3})\s*(?:bpm|\/\s*min|per\s*min)?', r'Pulse: \1 bpm'),
        (r'SpO2\s*[:\-]?\s*(\d{2,3})\s*%?', r'SpO2: \1%'),
        # NEVER force the unit. This used to rewrite every temperature as °F, so a
        # perfectly normal "Temp: 37.2 C" was recorded as "37.2°F" — profound
        # hypothermia. Keep the unit that was written; only infer one when it is
        # missing, and infer it from the value (Indian OPD charts use both scales).
        (r'Temp(?:erature)?\s*[:\-]?\s*(\d{2,3}(?:\.\d)?)\s*(?:°\s*)?([FC])?\b',
         lambda m: f"Temp: {m.group(1)}°{(m.group(2) or ('F' if float(m.group(1)) > 50 else 'C')).upper()}")
    ]

    cleaned = text
    for pat, repl in replacements:
        cleaned = re.sub(pat, repl, cleaned, flags=re.I)
    return cleaned

def parse_medical_text(text=""):
    """
    Advanced Medical NLP & Written Prescription Transformer:
    Performs OCR normalization, Indian brand drug matching, vitals extraction from paper,
    clinical OPD note parsing, and safety guardrail synthesis.
    """
    raw_input = text or ""
    text = normalize_ocr_text(raw_input)

    lines = [line.strip() for line in text.split('\n') if line.strip()]

    doc_type = "Medical Document"
    # Was: any mention of test/blood/hba1c. A prescription that merely says "check
    # HbA1c in 3 months" was therefore filed as a lab report. Require markers a lab
    # report actually has, and let an Rx block win when both look plausible.
    has_rx = re.search(r'Rx|Tab|Cap|[0-1]-[0-1]-[0-1]', text, re.I)
    looks_like_lab = re.search(r'pathology|laborator|lab report|reference range|test\s+name', text, re.I)
    if looks_like_lab and not has_rx:
        doc_type = "Pathology Lab Report"
    elif re.search(r'c\/o|h\/o|o\/e|adv|written|handwritten|impression|notes|symptoms', text, re.I):
        doc_type = "Handwritten / Written Clinical Note"
    elif re.search(r'rx|prescription|dr\.|doctor|tablet|capsule|mg|tab|cap|dose', text, re.I):
        doc_type = "Prescription"

    doctor_name = ""
    doc_match = re.search(r'(Dr\.\s+[A-Za-z\.\s]{2,30})(?=\n|$)', text, re.I)
    if doc_match:
        doctor_name = doc_match.group(1).strip()

    # 1. VITALS EXTRACTION FROM PAPER SCAN
    vitals_from_doc = {}
    bp_match = re.search(r'BP[:\s]+(\d{2,3}\/\d{2,3}\s*mmHg|\d{2,3}\/\d{2,3})', text, re.I)
    if bp_match: vitals_from_doc["blood_pressure"] = bp_match.group(1).strip()

    pulse_match = re.search(r'Pulse[:\s]+(\d{2,3}\s*bpm|\d{2,3})', text, re.I)
    if pulse_match: vitals_from_doc["pulse_rate"] = pulse_match.group(1).strip()

    spo2_match = re.search(r'SpO2[:\s]+(\d{2,3}\s*%|\d{2,3})', text, re.I)
    if spo2_match: vitals_from_doc["spo2_percent"] = spo2_match.group(1).strip()

    temp_match = re.search(r'Temp(?:erature)?[:\s]+(\d{2,3}(?:\.\d)?\s*°?[FC]|\d{2,3}(?:\.\d)?)', text, re.I)
    if temp_match: vitals_from_doc["temperature"] = temp_match.group(1).strip()

    # 2. DYNAMIC CLINICAL NOTES & WRITTEN IMPRESSIONS
    clinical_notes = []
    note_patterns = [
        # "Complaints:" is at least as common a heading as the C/O shorthand it was
        # missing entirely — a real header was being ignored in favour of guessing.
        (r'(?:c\/o|complain(?:t|ts|ing of)|chief complaint|presenting complaint|symptoms)[:\s]+(.*)', "Complaints (C/O)"),
        (r'(?:h\/o|history of)[:\s]+(.*)', "History (H/O)"),
        (r'(?:o\/e|on examination|vitals)[:\s]+(.*)', "On Examination (O/E)"),
        (r'(?:adv|advice|advised|plan)[:\s]+(.*)', "Clinical Advice"),
        (r'(?:notes|impression|clinical notes)[:\s]+(.*)', "Clinical Notes")
    ]

    # Advice wraps. "Advice: Steam inhalation twice daily. / Drink warm fluids. Rest."
    # is two lines on paper and two lines out of OCR, and reading only the first threw
    # away half of what the doctor told the patient. Absorb continuation lines until
    # something that starts a new section: another marker, or a numbered drug line.
    # A narrative prescription writes "Start Tab Pantoprazole..." or "I am stopping
    # his current prescription of..." rather than leading with the dosage form. Those
    # verbs never matched here, so a stop instruction or a new drug directive kept
    # being read as MORE of whatever section was already open — an O/E vitals line
    # absorbing the rest of the document, sentence by sentence, into itself.
    _CONTINUES = re.compile(
        r'^(?:\d+[\.\)]|Rx\b|Tab\b|Cap\b|Syr\b|Inj\b|c/o|h/o|o/e|adv|advice|notes|'
        r'impression|diagnosis|dx|medications?|'
        r'start(?:ing|ed)?\b|stop(?:ping|ped)?\b|discontinu\w*|add(?:ing)?\b|'
        r'continu(?:e|ing)\b|withhold\w*|withheld\b|ceas\w*|i\s+am\b|i\'m\b)', re.I)

    # A prescription ends with the prescriber, not with more advice. Without this the
    # continuation above swallowed the sign-off and the doctor's own name, degree and
    # registration number were rendered inside "Clinical Advice":
    #   "Clinical Advice: ... Rest. Dr. Rajiv Mehra, Orthopedics MBBS, MS Ortho
    #    Reg. No. 2019/44210"
    # Anything from the sign-off down belongs to the footer, so stop there.
    _SIGNOFF = re.compile(
        r'^\s*(?:Dr\.?\s|Sign|Signature|Seal|Stamp|Consultant\b|Prof\.?\s)'
        r'|\b(?:MBBS|MD|MS|DNB|DM|MCh|BAMS|BHMS|BUMS|BDS|MPH|DGO|DCH|FRCS|MRCP)\b'
        r'|\bReg(?:d|n|istration)?\.?\s*(?:No|Number)?\.?\s*[:#]?\s*\d'
        r'|\bLic(?:ence|ense)?\.?\s*No\b',
        re.I)

    # Lines already given a home by the header loop below, so the Complaints and Plan
    # fallback passes further down never re-read (and duplicate) the same sentence.
    claimed_lines = set()

    for idx, line in enumerate(lines):
        for pattern, category in note_patterns:
            match = re.search(pattern, line, re.I)
            if match and match.group(1).strip():
                head = match.group(1).strip()
                cut = _SIGNOFF.split(head)[0].strip()
                if cut != head:
                    # A credential or registration number was cut, so we know a sign-off
                    # block starts here — the prescriber's name immediately before it is
                    # part of that block too. Only strip a TRAILING "Dr. Name": advice
                    # legitimately says "review with Dr. Sharma after 5 days", and that
                    # has prose after it, so it survives.
                    cut = re.sub(r'[\s,;-]*\bDr\.?\s+[A-Z][A-Za-z.\s]*$', '', cut).strip()
                first = cut
                parts = [first] if first else []
                claimed_lines.add(idx)
                for j, nxt in enumerate(lines[idx + 1:], start=idx + 1):
                    if _CONTINUES.match(nxt) or _SIGNOFF.search(nxt) or not nxt.strip():
                        break
                    parts.append(nxt.strip())
                    claimed_lines.add(j)
                    if len(" ".join(parts)) > 300:  # a note, not the whole page
                        break
                body = " ".join(parts).strip(" .,;-")
                if body:
                    clinical_notes.append(f"{category}: {body}")

    # A discontinuation instruction has no header of its own ("C/O:", "Adv:" etc.), so
    # without this it either fell into whatever section happened to be open above it
    # (Category Bleed — an O/E vitals note ending with an unrelated stop instruction),
    # or, once that absorption was fixed, floated completely unclassified. Route it to
    # its own category. The safety-critical part — recovering (or honestly flagging
    # the loss of) the drug it refers to — runs after medication extraction below,
    # once `medications` actually exists; this pass only records the note text and
    # remembers which lines to hand off.
    stop_sentences = []  # [(body_text, index_of_line_right_after_the_note)]
    for idx, line in enumerate(lines):
        if idx in claimed_lines or not _STOP_WORDS.search(line):
            continue
        parts = [line.strip()]
        claimed_lines.add(idx)
        last_claimed = idx
        for j, nxt in enumerate(lines[idx + 1:], start=idx + 1):
            if _CONTINUES.match(nxt) or _SIGNOFF.search(nxt) or not nxt.strip():
                break
            parts.append(nxt.strip())
            claimed_lines.add(j)
            last_claimed = j
            if len(" ".join(parts)) > 200:
                break
        body = " ".join(parts).strip(" .,;-")
        clinical_notes.append(f"Discontinued / Plan: {body}")
        # The sentence commonly trails off exactly where the drug name would start —
        # "I am stopping his current prescription of\nTab Ibuprofen" — and that next
        # line is precisely what made _CONTINUES stop the note here (a dosage-form
        # word at line start). Hand its index along so the drug can still be resolved
        # once medication extraction has run, without letting that line's TEXT bleed
        # into the note itself.
        stop_sentences.append((body, last_claimed + 1))

    # A camera crop that clips the top of the page removes the "C/O" header along
    # with everything above it, and the header-anchored loop above then finds no chief
    # complaint at all — not a garbled one, NONE. This was the reported failure: the
    # word "irritation" (the tail of a cropped "throat irritation") produced nothing.
    #
    # Full free-text symptom extraction needs real language understanding — this is
    # exactly the case the roadmap correctly points at an LLM for, and that is the
    # Gemini rewrite this project is moving toward. Regex cannot safely GUESS which
    # sentence is the complaint. What it CAN safely do is recognise symptom vocabulary
    # and say "this looks like a complaint, unconfirmed" — bounded to the region before
    # the prescription starts, and only when no C/O header was found at all, so it
    # never competes with or silently overrides a real header match.
    if not any(n.startswith("Complaints") for n in clinical_notes):
        _SYMPTOM_WORDS = re.compile(
            r'\b(?:fever|chills|cough|cold|headache|nausea|vomit\w*|diarrh[eo]a|'
            r'constipation|pain|ache|irritation|swelling|rash|dizz\w*|fatigue|'
            r'weakness|breathless\w*|dyspnea|palpitation\w*|discharge|bleeding|'
            r'burning|itching|numbness|tingling|cramp\w*|'
            # "mild chest discomfort" was missed entirely — none of these were here.
            r'discomfort|tightness|pressure|heaviness|throb\w*|stiff\w*|'
            r'lethargy|malaise|anxiety|insomnia|drows\w*)\b', re.I)
        # A bare "Rx" is commonly just the page's title, sitting ABOVE Patient details
        # and Complaints — not the start of the drug list. Gating on it stopped the
        # scan on line 1 before it ever reached "Complaints:" further down. Require
        # "Rx" to be followed by a colon or an actual drug line, which is what
        # distinguishes "here is the prescription" from "Rx:\n1. Tab ...".
        _RX_START = re.compile(
            r'^(?:\d+[\.\)]|Rx\s*[:\-]|Medications?\s*:|Tab\b|Cap\b|Syr\b|Inj\b)', re.I)

        candidate = []
        for idx, line in enumerate(lines):
            if _RX_START.match(line) or _SIGNOFF.search(line):
                break  # the prescription (or the footer) has started; stop looking
            if idx in claimed_lines:
                # Already captured under a real header (commonly O/E vitals, which
                # can precede the drug list and — after adding "pressure" to the
                # symptom list for genuine complaints like chest pressure — would
                # otherwise duplicate a blood-pressure reading as an inferred complaint.
                continue
            if _SYMPTOM_WORDS.search(line):
                candidate.append(line)
        if candidate:
            body = " ".join(candidate).strip(" .,;-")
            # Labelled as inferred, never presented as if a header had been read —
            # the same honesty the "Not specified" duration and the OCR-correction
            # note already apply elsewhere in this file.
            clinical_notes.insert(0, f"Complaints (inferred — no header found): {body}")

    # An investigation order ("ECG done tomorrow morning") does not always sit under
    # an explicit "Advice:"/"Plan:" header — it can be its own floating sentence, and
    # the header-anchored loop then drops it entirely. Same bounded, honestly-labelled
    # approach as the complaint inference above: recognise investigation/plan
    # vocabulary rather than guess at prose, and never re-claim a line another
    # category already owns.
    _PLAN_WORDS = re.compile(
        r'\b(?:ECG|EKG|X-?ray|USG|ultrasound|sonograph\w*|MRI|CT\s*scan|biopsy|'
        r'blood\s+test|lab\s+test|follow[\s-]?up|review\s+(?:after|in)|repeat\s+'
        r'(?:visit|test)|admit(?:ted)?|refer(?:red|ral)?|done\s+tomorrow|'
        r'scheduled\s+for|advised\s+for)\b', re.I)
    plan_lines = [
        line.strip() for idx, line in enumerate(lines)
        if idx not in claimed_lines and not _SIGNOFF.search(line)
        and _PLAN_WORDS.search(line)
    ]
    if plan_lines:
        clinical_notes.append(
            f"Plan / Investigations (inferred — no header found): "
            f"{' '.join(plan_lines).strip(' .,;-')}"
        )

    # 3. DYNAMIC MEDICATION EXTRACTION
    medications = []
    seen_drugs = set()

    dosage_pattern = re.compile(
        r'(?:(?:Tab|Cap|Inj|Syr|Tablet|Capsule|Ointment|Drops|\d+[\.\)])\s*)?'
        # Trailing ":" so "Syr Benadryl DR: 2 tsp" keeps its name.
        r'([A-Za-z0-9\-\/]{3,}(?:\s+[A-Za-z0-9\-\/]+){0,2})\s*:?\s+'
        # Syrups are dosed in tsp/tbsp/drops, never mg. Without these units
        # "Syr Benadryl DR: 2 tsp" carried no recognisable dose and the drug was
        # dropped from the list entirely — a missed medication, not a cosmetic miss.
        r'(\d+(?:\.\d+)?\s*(?:mg|g|mcg|ml|iu|units?|tsp|tbsp|teaspoons?|drops?))\b'
        # A prescriber writes "625mg 1 tab thrice daily". That "1 tab" sat between the
        # dose and the frequency, so the frequency never matched and every drug fell
        # back to "As directed" — losing SOS, the one instruction a patient must not
        # have to guess at.
        # Leading separator matters: a clean transcription keeps the prescriber's colon
        # ("625mg : 1 tab thrice daily"), which the damaged OCR had dropped. Without it
        # the filler fails to match and the frequency is lost all over again.
        # "1/2 tab" and "½ tab" as a quantity: without this, "4mg 1/2 tab OD x 5 days"
        # failed to match the filler at all (only a bare digit was allowed), so the
        # frequency and duration after it were never reached and the drug fell back
        # to "As directed" despite OD being right there on the line.
        r'(?:\s*[:\-,]?\s*(?:\d+\/\d+|½|¼|¾|\d*\.?\d*)\s*(?:tab|cap|tsp|tbsp|drops?)s?\.?)?'
        # ...and a parenthetical volume can sit in the same place: "2 tsp (10ml) tid".
        r'(?:\s*\([^)]{0,14}\))?'
        r'(?:\s*(?:--|-|:|,|\()?\s*(?P<freq>[0-1]-[0-1]-[0-1]|1-0-1|1-0-0|0-0-1|1-1-1|once daily|twice daily|thrice daily|four times daily|OD|BD|TDS|TID|QDS|QID|HS|STAT|bedtime|morning|night|SOS|after meals|before meals)\b)?'
        r'(?:\s*(?:x|for)?\s*(\d+\s*days?))?',
        re.I
    )

    written_rx_pattern = re.compile(
        r'(?:(?:Tab|Cap|Inj|Syr|Tablet|Capsule|Ointment|Drops|\d+[\.\)])\s*)?'
        r'([A-Za-z0-9\-\/]{3,}(?:\s+[A-Za-z0-9\-\/]+){0,1})\s+'
        r'(\d+(?:\.\d+)?)\s+'
        r'([0-1]-[0-1]-[0-1]|1-0-1|1-0-0|0-0-1|1-1-1|once daily|twice daily|thrice daily|OD|BD|TDS|QDS|SOS|HS|bedtime|morning|night|after meals|before meals)'
        r'(?:\s*(?:x|for)?\s*(\d+\s*days?))?',
        re.I
    )

    # A prescription line wraps: "Tab Augmentin 625mg : 1 tab thrice daily" /
    # "(tid) x 5 days. After food." The duration belongs to the drug above it, so read
    # one line ahead — but only when that line does not begin a new numbered item or a
    # new section, or drug 1 would inherit drug 2's course length.
    _NEW_ITEM = re.compile(r'^\s*(?:\d+[\.\)]|Tab\b|Cap\b|Syr\b|Inj\b|Rx\b|Adv|C/O|H/O|O/E)', re.I)

    for idx, line in enumerate(lines):
        nxt = lines[idx + 1] if idx + 1 < len(lines) else ""
        scope = line if (not nxt or _NEW_ITEM.match(nxt)) else f"{line} {nxt}"

        # A tapering schedule cannot be told as one dose/frequency/duration triple
        # without discarding stages, and the old code was silently keeping only the
        # first one. Deliberately scoped to LINE, not `scope`: `scope` is built for the
        # duration lookahead, which appends the next physical line whenever it doesn't
        # look like a new drug entry — a following lab-value line ("HbA1c 8.2% ...")
        # is not a new entry either, so it was getting absorbed into the last taper
        # stage. A taper is virtually always written on one physical line; a
        # multi-line taper is a known limitation, not silently guessed at here.
        taper_stages = detect_taper(line)

        # Pattern A
        for match in dosage_pattern.finditer(line):
            raw_name = match.group(1).strip()
            dosage = match.group(2).strip()
            frequency = (match.group(3).strip() if match.group(3)
                         else (extract_frequency(scope) or "As directed"))
            # Prefer whatever the regex captured, else scan the line and its
            # continuation, else say so. Never invent a course length.
            duration = (match.group(4).strip() if match.group(4)
                        else extract_duration(scope))

            if taper_stages:
                # Say plainly that this is a schedule, not a flat dose, and keep every
                # stage the paper actually wrote — nothing summarised, nothing dropped.
                frequency = "TAPERING SCHEDULE — see stages"
                duration = f"{len(taper_stages)}-stage taper"

            clean_name = clean_drug_name(raw_name)

            ignore_list = ['test', 'name', 'result', 'unit', 'date', 'patient', 'ref', 'high', 'low', 'normal', 'report', 'fasting', 'blood', 'sugar', 'creatinine', 'urea', 'age', 'gender', 'phone', 'page', 'temp', 'pulse', 'bp', 'spo2',
                                # Lab analytes carry a unit ('Hemoglobin 13.5 g/dL')
                                # so they match the dose pattern and were being
                                # listed as prescribed medicines.
                                'hemoglobin', 'hba1c', 'cholesterol', 'triglycerides',
                                'platelet', 'platelets', 'wbc', 'rbc', 'tsh', 't3', 't4',
                                'bilirubin', 'albumin', 'sodium', 'potassium', 'glucose',
                                'ppbs', 'fbs', 'esr', 'crp', 'uric']
            if (clean_name.lower() not in ignore_list and len(clean_name) >= 3
                    and not looks_like_ocr_garbage(clean_name)):
                fixed_name, was_corrected = correct_drug_name(clean_name)
                drug_key = fixed_name.lower()
                status = classify_assertion(line)
                if drug_key in seen_drugs:
                    # The same drug named twice: "Patient on Ibuprofen 400mg BD" then
                    # "I am stopping his Ibuprofen". The stop instruction is the later,
                    # authoritative one, so let it overwrite the earlier ACTIVE entry
                    # rather than being discarded as a duplicate.
                    if status == "DISCONTINUED":
                        for existing in medications:
                            if existing["name"].lower() == drug_key:
                                existing["status"] = "DISCONTINUED"
                    continue
                if True:
                    seen_drugs.add(drug_key)
                    drug_info = KNOWN_DRUG_MAP.get(drug_key, {"class": "Prescription Med"})
                    medications.append({
                        "name": fixed_name.capitalize() if fixed_name.islower() else fixed_name,
                        "dosage": dosage,
                        "frequency": frequency,
                        "duration": duration,
                        "status": status,
                        "class": drug_info["class"],
                        # Surfaced so the doctor can see we changed a drug name, and
                        # what it said on the paper. Never a silent correction.
                        "ocrCorrected": was_corrected,
                        "ocrOriginal": clean_name if was_corrected else None,
                        # Empty for a normal medication; the full schedule when the
                        # single dosage/frequency/duration above cannot represent it.
                        "taperSchedule": taper_stages
                    })

        # Pattern B
        for match in written_rx_pattern.finditer(line):
            raw_name = match.group(1).strip()
            num_val = match.group(2).strip()
            frequency = match.group(3).strip()
            # Prefer whatever the regex captured, else scan the whole line, else
            # say so. Never invent a course length.
            duration = (match.group(4).strip() if match.group(4)
                        else extract_duration(line))

            clean_name = clean_drug_name(raw_name)

            ignore_list = ['test', 'name', 'result', 'unit', 'date', 'patient', 'ref', 'high', 'low', 'normal', 'report', 'fasting', 'blood', 'sugar', 'creatinine', 'urea', 'age', 'gender', 'phone', 'page', 'temp', 'pulse', 'bp', 'spo2',
                                # Lab analytes carry a unit ('Hemoglobin 13.5 g/dL')
                                # so they match the dose pattern and were being
                                # listed as prescribed medicines.
                                'hemoglobin', 'hba1c', 'cholesterol', 'triglycerides',
                                'platelet', 'platelets', 'wbc', 'rbc', 'tsh', 't3', 't4',
                                'bilirubin', 'albumin', 'sodium', 'potassium', 'glucose',
                                'ppbs', 'fbs', 'esr', 'crp', 'uric']
            if (clean_name.lower() not in ignore_list and len(clean_name) >= 3
                    and not looks_like_ocr_garbage(clean_name)):
                drug_key = clean_name.lower()
                if drug_key not in seen_drugs:
                    seen_drugs.add(drug_key)
                    drug_info = KNOWN_DRUG_MAP.get(drug_key, {"class": "Written Rx Med"})
                    medications.append({
                        "name": clean_name.capitalize(),
                        "dosage": f"{num_val}mg",
                        "frequency": frequency,
                        "duration": duration,
                        "status": "ACTIVE",
                        "class": drug_info["class"]
                    })

    # Now that normal extraction has run, resolve each stop-sentence found above
    # against the medications it actually produced. This is the safety-critical half
    # of the discontinuation fix: "I am stopping his current prescription of Ibuprofen"
    # must flip an ALREADY-ACTIVE Ibuprofen entry to DISCONTINUED, and a stop sentence
    # naming a drug that was NEVER otherwise mentioned must still produce a record —
    # never nothing.
    for body, next_idx in stop_sentences:
        residual = body
        for _ in range(8):
            stripped = _NARRATIVE_PREFIX.sub('', residual, count=1).strip()
            if stripped == residual:
                break
            residual = stripped
        residual = residual.strip(' .:,-')

        # The sentence itself named nothing ("...prescription of" and no more) — try
        # the very next line, which is exactly where _CONTINUES cut the note off and
        # exactly where a split "verb on one line, drug on the next" sentence puts
        # the object. Bounded to that one specific line, not a general scan ahead.
        if (not residual or len(residual) < 3) and 0 <= next_idx < len(lines):
            residual = name_from_bare_line(lines[next_idx])

        if residual and len(residual) >= 3 and re.search(r'[A-Za-z]', residual):
            fixed_name, _ = correct_drug_name(residual)
            key = fixed_name.lower()
            matched_existing = False
            for existing in medications:
                if existing["name"].lower() == key or key in existing["name"].lower():
                    existing["status"] = "DISCONTINUED"
                    matched_existing = True
            if not matched_existing and key not in seen_drugs:
                seen_drugs.add(key)
                medications.append({
                    "name": fixed_name.capitalize() if fixed_name.islower() else fixed_name,
                    "dosage": "Not specified", "frequency": "Not specified",
                    "duration": "Not specified", "status": "DISCONTINUED",
                    "class": "Prescription Med", "ocrCorrected": False,
                    "ocrOriginal": None, "taperSchedule": [],
                    # No dose/route was recoverable from paper — this entry came from
                    # a stop sentence, so a clinician must confirm the drug before
                    # trusting it, unlike a normally-extracted entry.
                    "unconfirmed": True,
                })
        else:
            # The sentence gives us nothing to name — "I am stopping his current
            # prescription of" with nothing after "of" at all. Inventing a drug name
            # here would be worse than admitting we don't have one: surface that
            # SOMETHING was discontinued and could not be identified, rather than
            # silently losing the instruction the way the old code did.
            clinical_notes.append(
                "⚠ A medication was discontinued but its name was not captured in "
                "the scanned text — verify against the original document."
            )

    # 4. PAST MEDICAL HISTORY & DIAGNOSES
    past_history = []
    history_patterns = [
        r'(?:diagnosis|dx|impression|known case of|k\/c\/o|history of|hx)[:\s]+(.*)',
        r'(?:past history|medical history|underlying condition)[:\s]+(.*)'
    ]

    for line in lines:
        for hp in history_patterns:
            hm = re.search(hp, line, re.I)
            if hm:
                found_dx = hm.group(1).strip()
                if found_dx:
                    items = [item.strip() for item in re.split(r'[,;.]', found_dx) if item.strip()]
                    past_history.extend(items)

    past_history = list(set(past_history))

    # 4A. DOCUMENT DATE — spec Module B: "automatically dates and orders
    # documents into a coherent medical timeline for the physician." A
    # patient may scan more than one prior document in one visit; this is
    # the date each individual document gets sorted by. Best-effort only:
    # first recognizable date pattern in the text wins, preferring one
    # near a "date"/"dated" label if present, since prescriptions and lab
    # reports almost always print the visit/report date near the top.
    document_date = None
    date_patterns = [
        r'(?:date|dated|dt)[:\s]*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})',
        r'\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b',
        r'\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4})\b',
    ]
    for dp in date_patterns:
        dm = re.search(dp, text, re.I)
        if dm:
            document_date = dm.group(1).strip()
            break

    # 4B. PAST SURGICAL / PROCEDURE HISTORY — spec Module B names this as its
    # own extraction target ("procedure/surgery history"), distinct from
    # medical diagnoses above. Same pattern-and-split approach, separate list
    # and output key so a doctor scanning the summary sees "prior surgery"
    # as its own line rather than folded silently into medical history.
    surgical_history = []
    surgical_patterns = [
        r'(?:surger(?:y|ies)|surgical history|operat(?:ed|ion)|s\/p|status post|underwent)[:\s]+(.*)',
        r'(?:post[\s-]?op(?:erative)?)[:\s]+(.*)',
    ]

    for line in lines:
        for sp in surgical_patterns:
            sm = re.search(sp, line, re.I)
            if sm:
                found_proc = sm.group(1).strip()
                if found_proc:
                    items = [item.strip() for item in re.split(r'[,;.]', found_proc) if item.strip()]
                    surgical_history.extend(items)

    surgical_history = list(set(surgical_history))

    # 5. LAB PARAMETER EXTRACTION
    investigations = []
    # The name class must allow digits: without them "HbA1c" matched only its tail and
    # the test came out named "C". Anchored to a letter so a bare number is not a name.
    lab_pattern = re.compile(r'([A-Za-z][A-Za-z0-9\s\(\)\-\/]{2,24})\s+(\d+(?:\.\d+)?)\s*(mg\/dL|%|g\/dL|uIU\/mL|mmol\/L)?\s*(?:\[?(HIGH|LOW|ELEVATED|CRITICAL|NORMAL)\]?)?', re.I)

    for line in lines:
        if any(kw in line.lower() for kw in ['sugar', 'hba1c', 'creatinine', 'urea', 'hemoglobin', 'cholesterol', 'thyroid', 'tsh', 'fbs', 'ppbs']):
            match = lab_pattern.search(line)
            if match:
                test_name = match.group(1).strip()
                val_num = match.group(2)
                unit = match.group(3) or ""
                # The flag only lands in group 4 when it follows the unit directly. Real
                # reports put the reference range in between ("8.2 %  (4.0-5.6)  HIGH"),
                # so group 4 was empty and every abnormal value defaulted to NORMAL —
                # while is_abnormal below read the same line and said True. The record
                # contradicted itself, and the UI shows an alert badge reading "NORMAL".
                # Read the flag from the whole line, and keep the two in agreement.
                flag = match.group(4)
                if not flag:
                    line_flag = re.search(r'\b(CRITICAL|HIGH|ELEVATED|LOW|NORMAL)\b', line, re.I)
                    flag = line_flag.group(1) if line_flag else "NORMAL"
                is_abnormal = bool(re.search(r'\b(high|critical|elevated|low)\b', line, re.I))
                if is_abnormal and flag.upper() == "NORMAL":
                    flag = "ABNORMAL"  # never show "NORMAL" on a value we flagged

                if not any(i['testName'].lower() == test_name.lower() for i in investigations):
                    investigations.append({
                        # capitalize() would turn "HbA1c" into "Hba1c". Medical test names carry
                        # meaningful case, so only fix the all-lowercase ones.
                        "testName": test_name.capitalize() if test_name.islower() else test_name,
                        "value": f"{val_num} {unit}".strip(),
                        "refRange": "Standard Range",
                        "isAbnormal": is_abnormal,
                        "flag": flag.upper(),
                        "severity": "HIGH" if is_abnormal else "NORMAL"
                    })

    # Calculate Confidence Score (0 - 100%)
    score = 60
    if doctor_name: score += 10
    if len(medications) > 0: score += 15
    if len(clinical_notes) > 0: score += 10
    if len(investigations) > 0: score += 10
    score = min(score, 98)

    history_str = ", ".join(past_history) if past_history else "No prior chronic diagnoses documented"
    meds_str = ", ".join([f"{m['name']} {m['dosage']}" for m in medications]) if medications else "No active prescription medications extracted"

    summary = (
        f"PAST MEDICAL HISTORY & ACTIVE RX: Document records past history of [{history_str}] "
        f"and active Rx [{meds_str}]. "
        f"OCR CONFIDENCE {score}%: Extracted {len(medications)} active drug(s), {len(clinical_notes)} clinical note(s), and {len(investigations)} lab result(s)."
    )

    drug_warnings = []
    creatinine_test = next((i for i in investigations if 'creatinine' in i['testName'].lower() and i['isAbnormal']), None)
    if creatinine_test:
        drug_warnings.append(f"Nephrotoxic Risk: Elevated {creatinine_test['testName']} ({creatinine_test['value']}). Adjust dosage for renal clearance.")

    return {
        "docType": doc_type,
        "doctor": doctor_name,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "rawText": text,
        "summary": summary,
        "confidenceScore": score,
        "documentDate": document_date,
        "vitalsFromDoc": vitals_from_doc,
        "clinicalNotes": clinical_notes,
        "pastMedicalHistory": past_history,
        "surgicalHistory": surgical_history,
        "diagnoses": past_history if past_history else ["Written Prescription Review"],
        "medications": medications,
        "investigations": investigations,
        "allergies": [],
        "drugWarnings": drug_warnings
    }

