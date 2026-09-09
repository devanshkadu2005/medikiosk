// Pulls every string that can actually reach speak()/speakPrompt() into one
// JSON list, so warm_bhashini_cache.py doesn't have to re-derive that list
// (and drift from it) by re-parsing JS or guessing. Plain Node ESM — no
// bundler needed since decisionTreeEngine.js has no JSX.
//
// Deliberately narrow: only phrases actually spoken (see the speak()/
// speakPrompt() call sites in App.jsx and KioskIntake.jsx), not the ~170
// UI-label strings in translation.json that are only ever displayed as text.
import { TREE_TRANSLATIONS } from '../src/services/decisionTreeEngine.js';
import fs from 'fs';

const LANGS = ['en', 'hi', 'ta', 'te', 'mr', 'bn'];
const out = []; // { lang, text }

function addTree(node) {
  if (typeof node !== 'object' || node === null) return;
  if (node.title && node.title.en) {
    for (const lang of LANGS) if (node.title[lang]) out.push({ lang, text: node.title[lang] });
    for (const lang of LANGS) if (node.subtitle && node.subtitle[lang]) out.push({ lang, text: node.subtitle[lang] });
  } else {
    // option-label entries: { en, hi, ta, te, mr, bn }
    for (const lang of LANGS) if (typeof node[lang] === 'string') out.push({ lang, text: node[lang] });
  }
}
for (const key of Object.keys(TREE_TRANSLATIONS)) addTree(TREE_TRANSLATIONS[key]);

// Onboarding greetings ("Hindi selected." etc.) — hardcoded in App.jsx's
// ONBOARD_LANGUAGES, not translation.json, so read straight from source.
const appSrc = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf-8');
const greetingRe = /code:\s*'(\w+)'.*?greeting:\s*'((?:[^'\\]|\\.)*)'/g;
let m;
while ((m = greetingRe.exec(appSrc))) out.push({ lang: m[1], text: m[2] });

// The 4 static i18next-backed prompts actually passed to speak()/speakPrompt().
for (const lang of LANGS) {
  const localeJson = JSON.parse(
    fs.readFileSync(new URL(`../public/locales/${lang}/translation.json`, import.meta.url), 'utf-8')
  );
  for (const key of ['consentBody', 'welcomePrompt', 'painFollowUpPrompt', 'generalFollowUpPrompt']) {
    if (localeJson.kiosk?.[key]) out.push({ lang, text: localeJson.kiosk[key] });
  }
}

// De-dupe (lang+text) — several tree ids repeat the same option label.
const seen = new Set();
const deduped = out.filter(({ lang, text }) => {
  const k = `${lang}|${text}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

console.log(JSON.stringify(deduped));
