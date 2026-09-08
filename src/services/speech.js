/**
 * Shared browser Text-to-Speech helper.
 *
 * Previously every SpeechSynthesisUtterance was created with no .lang set, so
 * it always spoke in the browser's default (English) voice regardless of the
 * language the patient had selected — the "why is the voice always English"
 * / "the voice sounds fake" complaint. This does not add a new TTS engine
 * (Bhashini is still the real fix, pending the API key); it fixes the binding
 * so the browser's OWN installed language voice actually gets used, which is
 * why the language packs were downloaded for these languages in the first
 * place. If no matching voice is installed the OS falls back to a default
 * voice reading the .lang phonetically — better than silently staying in
 * English, but still not the Bhashini-quality voice pending API access.
 */

// BCP-47 tags the Web Speech API expects. Bare 2-letter i18next codes
// ('hi', 'ta'...) are not reliably matched to an installed voice — Windows/
// Chrome list voices as 'hi-IN', 'ta-IN', etc.
// Exported so speech-to-text (KioskIntake's SpeechRecognition setup) can use
// the same map — recognition.lang was previously hardcoded to only en-US/
// hi-IN, so voice input silently stopped working correctly the moment a
// patient picked Tamil/Telugu/Marathi/Bengali at the language gate.
export const LANG_TAGS = {
  en: 'en-US',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
};

let cachedVoices = [];
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => { cachedVoices = window.speechSynthesis.getVoices(); };
  loadVoices();
  // Chrome loads voices asynchronously; the first call above is often empty.
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function speak(text, languageCode = 'en') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;

  const langTag = LANG_TAGS[languageCode] || 'en-US';
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = langTag;
  utterance.rate = 0.95;

  const matchedVoice = cachedVoices.find(v => v.lang === langTag)
    || cachedVoices.find(v => v.lang.startsWith(languageCode));
  if (matchedVoice) utterance.voice = matchedVoice;

  window.speechSynthesis.speak(utterance);
}
