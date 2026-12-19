import { API_URL } from './api';
/**
 * Shared Text-to-Speech helper.
 *
 * speak() now tries the real Bhashini voice first (/api/bhashini/tts) and
 * falls back to the browser's own speechSynthesis on any failure — no
 * credentials configured, network down, slow venue wifi, or the backend
 * simply not running. The backend caches every phrase it successfully
 * synthesizes, so once BHASHINI_USER_ID/BHASHINI_UDYAT_KEY are set and a
 * demo's questions have been asked once, every repeat is instant.
 *
 * Previously every SpeechSynthesisUtterance was created with no .lang set, so
 * it always spoke in the browser's default (English) voice regardless of the
 * language the patient had selected — the "why is the voice always English"
 * / "the voice sounds fake" complaint. The browser fallback below fixes the
 * binding so the browser's OWN installed language voice actually gets used;
 * Bhashini above it is the real fix for voice quality.
 */

const BHASHINI_TTS_URL = `${API_URL}/api/bhashini/tts`;
// A patient should never wait long in silence for a voice prompt — if
// Bhashini hasn't answered by then, the browser fallback speaks instead.
const BHASHINI_TIMEOUT_MS = 4000;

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

function speakWithBrowserVoice(text, languageCode) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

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

let currentAudio = null;

async function speakWithBhashini(text, languageCode) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BHASHINI_TIMEOUT_MS);
  try {
    const res = await fetch(BHASHINI_TTS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language: languageCode }),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.audioContent) {
      return false; // is_live: false (no credentials) or a real API error — fall back
    }
    if (currentAudio) currentAudio.pause();
    currentAudio = new Audio(`data:audio/wav;base64,${data.audioContent}`);
    await currentAudio.play();
    return true;
  } catch (e) {
    return false; // network error, timeout, autoplay block — fall back
  } finally {
    clearTimeout(timer);
  }
}

export function speak(text, languageCode = 'en') {
  if (!text) return;
  speakWithBhashini(text, languageCode).then(played => {
    if (!played) speakWithBrowserVoice(text, languageCode);
  });
}
