"""
Cross-checks every hand-written ta/te/mr/bn string in public/locales against
Bhashini's own en->target translation of the English original, flagging
large divergences for a human to review.

This is NOT a native-fluency substitute and it never overwrites anything -
Bhashini's MT output is itself imperfect, especially for domain-specific
clinical/Ayurvedic terms (Prakriti, Vikriti, SOCRATES...) that a general
translation model won't know should stay transliterated rather than
translated. It's a mechanical net for the kind of error that IS reliably
catchable this way: a string that was hand-translated as something wholly
different in meaning from the English source, a leftover copy-paste, a
stray wrong-language word Claude's earlier Unicode-block scan couldn't
catch this way is a semantic error, and needs a real read.

Needs BHASHINI_USER_ID + BHASHINI_UDYAT_KEY in .env (see verify_bhashini.py).
Divergence is scored with difflib against Bhashini's translation transliterated
back to nothing fancy - just a plain SequenceMatcher ratio on the two
strings as-is (both non-English), which is a coarse but honest measure: two
correct-but-differently-phrased translations of the same sentence still
share most characters/words, so a genuinely low ratio is worth a look even
though it isn't proof of an error by itself.

Usage:
    python audit_translations.py            # all 4 languages
    python audit_translations.py ta te       # just these
"""
import difflib
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bhashini_service import bhashini_client

LOCALES_DIR = Path(__file__).resolve().parent.parent / "public" / "locales"
TARGET_LANGS = ["ta", "te", "mr", "bn"]
# Below this SequenceMatcher ratio, flag for review. Not a correctness
# threshold - a tuning knob for how much noise vs. signal to accept.
DIVERGENCE_THRESHOLD = 0.35


def flatten(d, prefix=""):
    out = {}
    for k, v in d.items():
        key = f"{prefix}.{k}" if prefix else k
        if isinstance(v, dict):
            out.update(flatten(v, key))
        else:
            out[key] = v
    return out


def audit_language(lang: str) -> list[dict]:
    with open(LOCALES_DIR / "en" / "translation.json", encoding="utf-8") as f:
        en = flatten(json.load(f))
    with open(LOCALES_DIR / lang / "translation.json", encoding="utf-8") as f:
        target = flatten(json.load(f))

    findings = []
    for key, en_text in en.items():
        target_text = target.get(key)
        if not isinstance(en_text, str) or not isinstance(target_text, str) or not en_text.strip():
            continue
        result = bhashini_client.translate(en_text, "en", lang)
        if not (result.get("success") and result.get("is_live")):
            continue  # no credentials / API error - nothing to compare against
        bhashini_text = result["text"]
        ratio = difflib.SequenceMatcher(None, target_text, bhashini_text).ratio()
        if ratio < DIVERGENCE_THRESHOLD:
            findings.append({
                "key": key, "en": en_text, "hand_written": target_text,
                "bhashini": bhashini_text, "ratio": round(ratio, 2),
            })
    return findings


def main():
    langs = sys.argv[1:] or TARGET_LANGS
    if not bhashini_client.is_live_available():
        print("BHASHINI_USER_ID / BHASHINI_UDYAT_KEY not set in .env - nothing to audit.")
        print("(Run verify_bhashini.py first to confirm your keys actually authenticate.)")
        sys.exit(1)

    any_findings = False
    for lang in langs:
        print(f"\n=== {lang} ===")
        findings = audit_language(lang)
        if not findings:
            print("  no low-similarity strings found")
            continue
        any_findings = True
        for f in findings:
            print(f"  [{f['ratio']}] {f['key']}")
            print(f"    en:          {f['en']}")
            print(f"    hand-written: {f['hand_written']}")
            print(f"    bhashini:     {f['bhashini']}")
    if not any_findings:
        print("\nNo divergences flagged across all checked languages.")


if __name__ == "__main__":
    main()
