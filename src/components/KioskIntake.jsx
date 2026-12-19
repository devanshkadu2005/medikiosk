import React, { useState, useEffect, useRef } from 'react';
import { 
  User, Mic, MicOff, Volume2, FileText, CheckCircle2, AlertTriangle, 
  ChevronRight, Heart, Brain, Wind, Activity, Feather, Upload, ShieldCheck, 
  Sparkles, RefreshCw, QrCode, ArrowLeft, Thermometer, Eye, UserPlus, LogIn,
  Stethoscope, Shield, Phone, Calendar
} from 'lucide-react';
import { SYMPTOM_CATEGORIES, SOCRATES_QUESTIONS, AYUSH_QUESTIONS, clinicalEngine } from '../services/clinicalEngine';
import VisualBodyMap from './VisualBodyMap';
import VisualPainScale from './VisualPainScale';
import VisualVitalsGauges from './VisualVitalsGauges';
import VisualDocumentScanner from './VisualDocumentScanner';
import AbhaConsentModal from './AbhaConsentModal';
import ClinicalDecisionTreeWizard from './ClinicalDecisionTreeWizard';
import AIQuestionPanel from './AIQuestionPanel';
import { decisionTreeEngine } from '../services/decisionTreeEngine';
import { patientStore } from '../services/patientStore';
import { speak, LANG_TAGS } from '../services/speech';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../services/api';

// Per-track visit-type categories — single source of truth for both the primary
// category grid below (its selection also feeds AIQuestionPanel's `module` prop)
// and the compact fallback tabs further down. These used to be two separately
// hardcoded lists that had drifted apart: the grid showed the same 4 fixed
// cards regardless of track — including "AYUSH Wellness" to an Allopathy
// patient — while the tabs already had correct per-track lists. One array now,
// read from both places, so they can never diverge again.
const AYURVEDA_CATEGORIES = [
  { id: 'ayush_wellness', label: '🌿 Ayurveda Prakriti & Tridosha', icon: Feather, accent: 'green', description: 'Prakriti assessment, Agni evaluation & Ayurvedic counseling.' },
  { id: 'fever', label: 'Jwara (Fever & Infection)', icon: Thermometer, accent: 'amber', description: 'High temperature, flu-like symptoms & chills.' },
  { id: 'abdominal', label: 'Annavaha Srotas (Agni & Digestion)', icon: Activity, accent: 'amber', description: 'Digestive fire imbalance, bloating or irregular elimination.' },
  { id: 'respiratory', label: 'Pranavaha Srotas (Cough & Breath)', icon: Wind, accent: 'amber', description: 'Cough, breathlessness or chest congestion.' },
  { id: 'routine_checkup', label: 'Routine Ayurveda OPD Checkup', icon: CheckCircle2, accent: 'green', description: 'General wellness & routine Ayurvedic evaluation.' }
];

const ALLOPATHY_CATEGORIES = [
  { id: 'chest_pain', label: 'Chest Pain / Heart', icon: Heart, accent: 'red', description: 'Squeezing pressure, breathlessness or pain radiating to arm.' },
  { id: 'fever', label: 'Fever & Infection', icon: Thermometer, accent: 'amber', description: 'High temperature, flu-like symptoms & chills.' },
  { id: 'abdominal', label: 'Stomach / Abdominal', icon: Activity, accent: 'amber', description: 'Abdominal pain, bloating, nausea or digestive discomfort.' },
  { id: 'respiratory', label: 'Cough / Breathlessness', icon: Wind, accent: 'amber', description: 'Persistent cough, wheeze or shortness of breath.' },
  { id: 'headache', label: 'Headache / Dizziness', icon: Brain, accent: 'amber', description: 'Headache, dizziness or lightheadedness.' },
  { id: 'routine_checkup', label: 'Routine OPD Checkup', icon: CheckCircle2, accent: 'green', description: 'General wellness, BP, Sugar & Routine Physical Evaluation.' }
];

// Complete, literal Tailwind class strings only, picked between via a plain
// object lookup — the CDN JIT compiler needs each full class name to appear
// as-written somewhere for it to generate CSS for it. A template string built
// from a runtime hex value (e.g. `bg-[${cat.accent}]/15`) would never appear
// as that literal text anywhere, so it silently renders no color at all.
const CATEGORY_ACCENT_CLASSES = {
  green: { active: 'bg-[#1F7A3D]/15 border-[#1F7A3D]', iconBg: 'bg-[#1F7A3D]/20 text-[#1F7A3D]' },
  amber: { active: 'bg-[#9A6B10]/15 border-[#9A6B10]', iconBg: 'bg-[#9A6B10]/20 text-[#9A6B10]' },
  red: { active: 'bg-[#A62139]/15 border-[#A62139]', iconBg: 'bg-[#A62139]/20 text-[#A62139]' }
};

export default function KioskIntake({ currentVitals, onEncounterSubmit, language, isDoctorAvailable = true, opdSessionNumber = 1, initialStep = 2, currentUser, careTrack, onIdentify }) {
  const { t } = useTranslation();
  const isHindi = language === 'hi';
  // Step State: 1 = Patient Auth / Sign Up, 2 = Multimodal Voice & Touch Intake, 3 = Medical Document OCR, 4 = Review & Submit
  // Never skip identification for someone we have no name for.
  const [step, setStep] = useState(currentUser?.full_name || currentUser?.name ? initialStep : 1);

  // Auth Mode: 'login' | 'signup'
  const [authTab, setAuthTab] = useState('login');

  // Patient Info State (Dynamic from logged-in user or default)
  const [patient, setPatient] = useState({
    abha_id: currentUser?.abha_id || '',
    full_name: currentUser?.name || currentUser?.full_name || '',
    age: currentUser?.age || '',
    gender: currentUser?.gender || '',
    phone: currentUser?.phone || '',
    preferred_language: language || 'en',
    aadhaar_last4: currentUser?.aadhaar_last4 || ''
  });

  // Keep patient state synced with active currentUser prop
  useEffect(() => {
    if (currentUser) {
      setPatient(prev => ({
        ...prev,
        abha_id: currentUser.abha_id || prev.abha_id,
        full_name: currentUser.name || currentUser.full_name || prev.full_name,
        age: currentUser.age || prev.age,
        gender: currentUser.gender || prev.gender,
        phone: currentUser.phone || prev.phone,
        aadhaar_last4: currentUser.aadhaar_last4 || prev.aadhaar_last4
      }));
    }
  }, [currentUser]);

  // Sign Up Form State
  const [signUpForm, setSignUpForm] = useState({
    full_name: '',
    phone: '',
    age: '',
    gender: 'Male',
    aadhaar: ''
  });
  // Mobile-only ABHA creation (self-declared demographics, no eKYC) is the
  // default: collecting a full Aadhaar number on a public kiosk is a real
  // privacy cost the Aadhaar path pays for a stronger identity guarantee
  // most first-time OPD visits don't need. 'aadhaar' stays available as an
  // explicit opt-in for a patient who wants that stronger verification.
  const [signupMethod, setSignupMethod] = useState('mobile'); // 'mobile' | 'aadhaar'
  // Gates account creation behind AbhaConsentModal (Module D: explicit,
  // granular Aadhaar/ABHA consent) rather than creating the account directly.
  const [showSignupConsent, setShowSignupConsent] = useState(false);
  // AbhaConsentModal's own button says "I Agree & Request Aadhaar OTP" — that
  // request needs to actually happen. otpStep tracks the real round-trip
  // against the now-wired /api/abdm/enroll/* routes (sandbox simulator,
  // since no live NHA credentials are configured): null = not started,
  // 'otp' = OTP requested, awaiting entry, 'verifying' = submitting it.
  const [signupOtpStep, setSignupOtpStep] = useState(null);
  const [signupTxnId, setSignupTxnId] = useState('');
  const [signupOtpValue, setSignupOtpValue] = useState('');
  const [signupOtpError, setSignupOtpError] = useState('');
  const [signupOtpHint, setSignupOtpHint] = useState('');
  const [signupConsentRecord, setSignupConsentRecord] = useState(null);

  // Clinical Intake Mode: 'allopathy' | 'ayush' — locked in by App.jsx from the
  // URL track (or the logged-in patient's own account) before this component
  // ever mounts, so it's a plain derived const, not editable state: there is no
  // in-form toggle any more, the track was decided by which kiosk URL got hit.
  const careMode = careTrack || currentUser?.careMode || 'ayush';

  // The document OCR scanner (step 3) is an Allopathy-only station: an Ayurveda
  // OPD intake is built from the Dashavidha Pariksha, not from scanning a
  // printed allopathic prescription. Ayurveda therefore runs 1 -> 2 -> 4 and the
  // step numbering/progress dots renumber accordingly, rather than showing the
  // patient a permanently skipped "Step 3".
  const usesDocumentScanner = careMode !== 'ayush';
  const STEP_SEQUENCE = usesDocumentScanner ? [1, 2, 3, 4] : [1, 2, 4];
  const stepAfterIntake = usesDocumentScanner ? 3 : 4;

  // Backstop for the one path that can still aim at step 3 directly: the
  // "OCR Detection" shortcut on the patient dashboard mounts this component with
  // initialStep=3. Guarding only the Continue buttons would leave that shortcut
  // dropping an Ayurveda patient onto the scanner anyway.
  useEffect(() => {
    if (!usesDocumentScanner && step === 3) setStep(4);
  }, [usesDocumentScanner, step]);

  // ─── FIXED Q1: Chief Complaint ────────────────────────────────────────────
  // Must be answered before ANY downstream logic (body map, category detection,
  // decision tree) is allowed to run.
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [chiefComplaintInput, setChiefComplaintInput] = useState('');
  // Gate: true only after patient has explicitly submitted their chief complaint.
  const [chiefComplaintSubmitted, setChiefComplaintSubmitted] = useState(false);

  // Pain-keyword check — only evaluated after chief_complaint is captured.
  const PAIN_KEYWORDS = ['pain', 'ache', 'aching', 'hurt', 'hurts', 'hurting', 'sore', 'soreness',
    'burning', 'throbbing', 'cramp', 'cramps', 'discomfort', 'tender', 'stiff', 'stiffness',
    'दर्द', 'पीड़ा', 'दुखना', 'जलन'];
  const complaintHasPain = (text) => {
    const lower = (text || '').toLowerCase();
    return PAIN_KEYWORDS.some(kw => lower.includes(kw));
  };

  // Step 2 is split into sub-screens so a mobile/kiosk viewport never has to
  // scroll through the whole intake at once (measured at 5.9 screens / 50
  // buttons on one screen before this). Each sub-screen wraps EXISTING blocks
  // unchanged — this only changes which ones are visible at a time, and adds
  // a Back/Continue footer per sub-screen reusing the same button styles the
  // step-level footer already used. 'complaint' is the only one reachable
  // before chiefComplaintSubmitted is true.
  const [subStep, setSubStep] = useState('complaint'); // 'complaint' | 'category' | 'followup' | 'details'

  // Intake Questionnaire State — starts truly empty; no pre-filled defaults
  // that would cause triage to fire before the patient has answered anything.
  const [selectedCategory, setSelectedCategory] = useState('routine_checkup');
  const [answers, setAnswers] = useState({
    site: '',
    onset: '',
    character: '',
    radiation: 'none',
    associations: [],
    severity: 0,
    // AYUSH
    prakriti: '',
    agni: '',
    koshtha: '',
    ahara_vihara: []
  });

  // Clinical Decision Tree State — starts empty so the evaluator does not
  // produce red-flag scores before the patient has touched anything.
  const [treeAnswers, setTreeAnswers] = useState({});
  const [aiAnswers, setAiAnswers] = useState({});
  const [aiFallback, setAiFallback] = useState(false);
  const [aiIntakeComplete, setAiIntakeComplete] = useState(false);

  // Voice AI Recognition State
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [aiSpeechPrompt, setAiSpeechPrompt] = useState(t('kiosk.welcomePrompt'));

  // Document OCR State
  const [scannedDoc, setScannedDoc] = useState(null); // set only by a real scan
  // Module B: "automatically dates and orders documents into a coherent
  // medical timeline for the physician" — a patient can bring more than one
  // prior document (an old prescription AND a lab report, say). scannedDoc
  // stays exactly as it was — the single "current" document every existing
  // consumer (AI summary, PHR record, doctor's medication/history display)
  // already reads — this only ADDS a running list alongside it, purely for
  // the doctor's timeline view, so nothing that already works can regress.
  const [scannedDocs, setScannedDocs] = useState([]);

  // Evaluate Decision Tree & Triage Realtime — only meaningful after the patient
  // has submitted a chief complaint; before that we return a safe neutral object.
  const decisionTreeEval = chiefComplaintSubmitted && selectedCategory === 'chest_pain' && Object.keys(treeAnswers).length
    ? decisionTreeEngine.evaluateChestPainTree(treeAnswers, currentVitals)
    : null;
  const scored = decisionTreeEval?.isRedFlag
    ? { priority: decisionTreeEval.priority, isRedFlag: true, riskPercentage: decisionTreeEval.riskPercentage, riskLevel: 'HIGH_CRITICAL', redFlags: decisionTreeEval.redFlags }
    : chiefComplaintSubmitted
      ? clinicalEngine.evaluateTriage(answers, currentVitals)
      : { isRedFlag: false, priority: 'ROUTINE', riskPercentage: 0, riskLevel: 'ROUTINE', redFlags: [] };
  // Chest pain goes to the front of the queue on the complaint alone.
  const triage = chiefComplaintSubmitted && selectedCategory === 'chest_pain'
    ? { ...scored, priority: 'RED_FLAG_CRITICAL', isRedFlag: true, redFlags: ['Chest pain reported.', ...scored.redFlags] }
    : scored;

  // Reset to Routine Checkup Defaults
  const applyRoutineCheckupDefaults = () => {
    setSelectedCategory('routine_checkup');
    setAnswers({
      site: '',
      onset: '',
      character: '',
      radiation: 'none',
      associations: [],
      severity: 0,
      prakriti: '',
      agni: '',
      koshtha: '',
      ahara_vihara: []
    });
  };

  // Switch Category & Clean State
  const handleCategorySelect = (catId) => {
    setSelectedCategory(catId);
    if (catId === 'routine_checkup') {
      applyRoutineCheckupDefaults();
    } else if (catId === 'chest_pain' || catId === 'fever') {
      // Only the site follows from the choice; the rest is the patient's to answer.
      setAnswers(prev => ({
        ...prev,
        site: catId === 'chest_pain' ? 'chest_center' : '',
        character: '',
        radiation: 'none',
        associations: [],
        severity: 0
      }));
    }
  };

  // Handle New Patient Sign Up
  // Spec Module D requires explicit, granular consent for Aadhaar-based ABHA
  // creation specifically (distinct from the general kiosk-usage consent
  // already granted in App.jsx's onboarding gate). AbhaConsentModal already
  // existed for exactly this but was never rendered anywhere — this wires it
  // in rather than building a second one. Submitting the form now opens the
  // modal instead of creating the account directly; the account is only
  // created from the modal's onAccept, after consent is actually recorded.
  const handleSignUpSubmit = (e) => {
    e.preventDefault();
    if (!signUpForm.full_name || !signUpForm.phone) {
      alert('Please fill in your Full Name and Mobile Number.');
      return;
    }
    setShowSignupConsent(true);
  };

  // Kicks off the REAL /api/abdm/* OTP round-trip (sandbox simulator — no
  // live NHA credentials configured) instead of faking an ABHA ID locally.
  // Two real, NHA-supported creation methods branch here:
  // - 'mobile' (default): self-declared demographics, no Aadhaar collected
  //   at all — reuses the same login/request-otp endpoint the returning-
  //   patient login tab already calls.
  // - 'aadhaar' (explicit opt-in): the form only collects the last 4 digits
  //   (deliberately, for privacy) but the enrollment endpoint requires a
  //   full 12-digit number to run its OTP mechanism at all — synthesized
  //   here purely to drive the simulator, never shown to the patient and
  //   never a real Aadhaar number.
  const handleSignupConsentAccept = async (consentRecord) => {
    setSignupConsentRecord(consentRecord);
    setSignupOtpError('');
    try {
      const isAadhaar = signupMethod === 'aadhaar';
      const res = await fetch(
        isAadhaar
          ? `${API_URL}/api/abdm/enroll/request-otp`
          : `${API_URL}/api/abdm/login/request-otp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            isAadhaar
              ? { aadhaar: `${Math.floor(10000000 + Math.random() * 89999999)}${(signUpForm.aadhaar.slice(-4) || '9999').padStart(4, '0')}` }
              : { identifier: signUpForm.phone, loginHint: 'mobile' }
          )
        }
      );
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'OTP request failed');
      setSignupTxnId(data.txnId);
      setSignupOtpHint(data.hint || '');
      setShowSignupConsent(false);
      setSignupOtpStep('otp');
    } catch (err) {
      console.warn('[ABDM] OTP request unavailable, falling back to local ABHA generation:', err);
      // Backend unreachable — kiosk still has to work. Falls back to the
      // same local-only path this used to always take, so a demo doesn't
      // die just because the Flask server isn't running.
      finalizeSignup({ ABHANumber: patientStore.generateAbhaId(), name: signUpForm.full_name, gender: signUpForm.gender, mobile: signUpForm.phone }, consentRecord);
    }
  };

  const finalizeSignup = (abhaProfile, consentRecord) => {
    const registeredPatient = {
      name: abhaProfile.name || signUpForm.full_name,
      full_name: abhaProfile.name || signUpForm.full_name,
      abha_id: abhaProfile.ABHANumber,
      age: parseInt(signUpForm.age, 10) || '',
      gender: abhaProfile.gender || signUpForm.gender,
      phone: abhaProfile.mobile || signUpForm.phone,
      preferred_language: language,
      aadhaar_last4: signUpForm.aadhaar.slice(-4),
      role: 'Patient',
      consent: consentRecord,
      kyc_verified: !!abhaProfile.kycVerified
    };

    patientStore.savePatient(registeredPatient);
    setPatient(registeredPatient);
    onIdentify?.(registeredPatient);
    setSignupOtpStep(null);
    setSignupOtpValue('');
    alert(`🎉 Account Created & ABHA Health Card Generated!\n\nYour ABHA ID: ${registeredPatient.abha_id}\nName: ${registeredPatient.full_name}\nMobile Number: ${registeredPatient.phone}\n\nYou can use this ABHA ID or Mobile Number to log in again anytime!`);
    setAuthTab('login');
    setStep(2);
  };

  // Verify the OTP and actually create the ABHA account via the sandbox
  // simulator, using its real returned profile (ABHANumber, demographics,
  // KYC-verified flag) rather than a locally-generated placeholder ID.
  // Aadhaar Section 3.0 Step 3, or the mobile self-declared method — same
  // signupMethod branch as handleSignupConsentAccept above.
  const handleVerifySignupOtp = async () => {
    if (!signupOtpValue.trim()) return;
    setSignupOtpError('');
    try {
      const isAadhaar = signupMethod === 'aadhaar';
      const res = await fetch(
        isAadhaar
          ? `${API_URL}/api/abdm/enroll/verify-otp`
          : `${API_URL}/api/abdm/enroll/mobile`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            isAadhaar
              ? {
                  txnId: signupTxnId,
                  otp: signupOtpValue.trim(),
                  mobile: signUpForm.phone,
                  full_name: signUpForm.full_name,
                  consent: signupConsentRecord
                }
              : {
                  txnId: signupTxnId,
                  otp: signupOtpValue.trim(),
                  full_name: signUpForm.full_name,
                  year_of_birth: signUpForm.age ? String(new Date().getFullYear() - parseInt(signUpForm.age, 10)) : '',
                  gender: signUpForm.gender === 'Male' ? 'M' : signUpForm.gender === 'Female' ? 'F' : 'O',
                  consent: signupConsentRecord
                }
          )
        }
      );
      const data = await res.json();
      if (!data.success) {
        setSignupOtpError(data.error || 'OTP verification failed.');
        return;
      }
      finalizeSignup(data.ABHAProfile, signupConsentRecord);
    } catch (err) {
      console.warn('[ABDM] enroll/verify-otp unreachable, falling back to local ABHA generation:', err);
      finalizeSignup({ ABHANumber: patientStore.generateAbhaId(), name: signUpForm.full_name, gender: signUpForm.gender, mobile: signUpForm.phone }, signupConsentRecord);
    }
  };

  // Shared by both voice paths below (live browser SpeechRecognition results,
  // and a completed Bhashini batch transcript) so the category-keyword
  // switching logic isn't duplicated between them.
  const applyVoiceTranscript = (transcriptStr) => {
    setVoiceTranscript(transcriptStr);

    // ── GUARD: category keyword matching must NOT run against empty/default
    // state.  It only runs after the patient has submitted their chief
    // complaint (chiefComplaintSubmitted === true).
    // Before that, voice input feeds directly into the chief complaint field.
    if (!chiefComplaintSubmitted) {
      // Live-populate the chief complaint text area with voice input so the
      // patient can review & confirm it.
      setChiefComplaintInput(transcriptStr);
      return; // do not attempt category detection yet
    }

    // Keyword-based category switching only makes sense while the patient
    // is actually looking at the category picker. Previously this ran on
    // every voice result regardless of sub-screen, so a patient speaking
    // their answer to a follow-up question ("the fever comes and goes")
    // could silently flip the category mid-interview — the category
    // determines VALID_FIELDS' size, so the "Question N of M" total would
    // jump without warning. Spec dual-mode ("every question answerable by
    // speaking or tapping") is satisfied for the follow-up step below
    // instead, by feeding the transcript into the AI answer box.
    if (subStep === 'category') {
      const lower = transcriptStr.toLowerCase();
      if (lower.includes('routine') || lower.includes('checkup') || lower.includes('सामान्य')) {
        applyRoutineCheckupDefaults();
      } else if (lower.includes('chest') || lower.includes('heart') || lower.includes('सीने')) {
        handleCategorySelect('chest_pain');
      } else if (lower.includes('fever') || lower.includes('बुखार')) {
        handleCategorySelect('fever');
      }
    }
  };

  // Bhashini ASR is a batch API (record -> upload -> transcript), not a
  // continuous stream like browser SpeechRecognition — used for ta/te/mr/bn,
  // where installed browser speech-recognition language packs are patchy to
  // absent. en/hi keep the existing continuous SpeechRecognition path below,
  // which works well and shouldn't be torn out just for interface symmetry.
  const BHASHINI_ASR_LANGS = ['ta', 'te', 'mr', 'bn'];
  const mediaRecorderRef = useRef(null);
  const mediaChunksRef = useRef([]);
  const mediaStreamRef = useRef(null);

  const stopMediaStream = () => {
    mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    mediaStreamRef.current = null;
  };

  const startBhashiniRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => { if (e.data.size > 0) mediaChunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stopMediaStream();
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType });
        try {
          const { blobToBhashiniWav, blobToBase64 } = await import('../services/wavEncoder');
          const wavBlob = await blobToBhashiniWav(blob);
          const audioContent = await blobToBase64(wavBlob);
          const res = await fetch(`${API_URL}/api/bhashini/asr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioContent, language, audioFormat: 'wav', samplingRate: 16000 })
          });
          const data = await res.json();
          if (data.success && data.text) {
            applyVoiceTranscript(data.text);
          }
          // No credentials configured / API error: data.success is false and
          // we simply have no transcript for this recording — same as a
          // browser SpeechRecognition session that caught no speech. Not an
          // error state the patient needs to see; they can just try again or
          // type instead, exactly as today.
        } catch (err) {
          console.warn('[Bhashini ASR] transcription failed:', err);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch (err) {
      console.warn('[Bhashini ASR] microphone unavailable:', err);
      setIsListening(false);
    }
  };

  // Voice Speech Recognition setup
  useEffect(() => {
    const useBhashiniAsr = BHASHINI_ASR_LANGS.includes(language);
    let recognition = null;

    if (!useBhashiniAsr && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      // Was hardcoded to only en-US/hi-IN — voice input silently degraded for
      // any of the other 4 supported languages. Same LANG_TAGS map as TTS.
      recognition.lang = LANG_TAGS[language] || 'en-US';

      recognition.onresult = (event) => {
        let transcriptStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcriptStr += event.results[i][0].transcript;
        }
        applyVoiceTranscript(transcriptStr);
      };

      recognition.onerror = (e) => {
        console.warn('Speech recognition error:', e.error);
        setIsListening(false);
      };
    }

    if (isListening) {
      if (useBhashiniAsr) {
        startBhashiniRecording();
      } else if (recognition) {
        try { recognition.start(); } catch (e) {}
      }
    } else {
      if (useBhashiniAsr && mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      } else if (recognition) {
        try { recognition.stop(); } catch (e) {}
      }
    }

    return () => {
      if (recognition) try { recognition.stop(); } catch (e) {}
      if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
      stopMediaStream();
    };
  }, [isListening, language, chiefComplaintSubmitted, subStep]);

  const speakPrompt = (text) => {
    setAiSpeechPrompt(text);
    speak(text, language);
  };

  // ─── Chief Complaint Submission Handler ───────────────────────────────────
  // Called when the patient confirms their Q1 answer (button click or Enter).
  // Stores the exact patient words, then runs the pain-keyword check to decide
  // whether the body map should appear downstream.
  const handleSubmitChiefComplaint = () => {
    const trimmed = chiefComplaintInput.trim();
    if (!trimmed) return; // do not proceed on empty input
    setChiefComplaint(trimmed);
    setChiefComplaintSubmitted(true);
    setSubStep('category'); // advance to the next sub-screen
    setAiAnswers({});
    setAiFallback(false);
    setAiIntakeComplete(false);

    // Pain-keyword branching: body map will only show if this returns true.
    // Run against the actual patient-provided text — never against a default.
    if (complaintHasPain(trimmed)) {
      // Leave selectedCategory as-is (routine_checkup default) until the patient
      // uses the body map or category cards to further specify.
      speakPrompt(t('kiosk.painFollowUpPrompt'));
    } else {
      speakPrompt(t('kiosk.generalFollowUpPrompt'));
    }
  };

  // Best-effort parse of ocr_parser.py's documentDate guess (DD/MM/YYYY,
  // DD-MM-YYYY, or "15 Aug 2024" style) into a sortable timestamp. Falls
  // back to when the document was actually scanned if the date couldn't be
  // read or wasn't found — an unsorted timeline is still coherent scan-order,
  // never crashes on a date the parser guessed wrong.
  const parseDocDate = (doc) => {
    const raw = doc.documentDate;
    if (raw) {
      const slashMatch = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
      if (slashMatch) {
        let [, d, m, y] = slashMatch;
        if (y.length === 2) y = `20${y}`;
        const parsed = new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
        if (!isNaN(parsed)) return parsed.getTime();
      }
      const parsed = new Date(raw);
      if (!isNaN(parsed)) return parsed.getTime();
    }
    return new Date(doc.scannedAt || 0).getTime();
  };

  const handleSubmitIntake = async () => {
    const fhirPayload = clinicalEngine.generateFHIRPayload(
      patient,
      { id: `ENC-${Date.now().toString().slice(-4)}`, category: selectedCategory },
      { ...answers, symptom_category_name: SYMPTOM_CATEGORIES.find(c => c.id === selectedCategory)?.name || 'Routine Checkup' },
      currentVitals,
      triage,
      scannedDoc
    );

    const encounterRecord = {
      id: `ENC-${Date.now().toString().slice(-4)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      patient,
      careMode,
      // Fixed Q1: patient's exact words, captured before any other branching
      chief_complaint: chiefComplaint,
      symptomCategory: selectedCategory === 'routine_checkup' ? 'Routine OPD General Checkup' : SYMPTOM_CATEGORIES.find(c => c.id === selectedCategory)?.name,
      answers,
      treeAnswers,
      aiAnswers,
      decisionTreeEval,
      vitals: currentVitals,
      triage,
      scannedDoc,
      scannedDocs: [...scannedDocs].sort((a, b) => parseDocDate(a) - parseDocDate(b)),
      fhirPayload,
      status: triage.isRedFlag ? 'PRIORITY_ALERT' : 'QUEUED'
    };

    try {
      await fetch(`${API_URL}/api/encounters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(encounterRecord)
      });
    } catch (err) {
      console.warn('Backend encounter sync failed:', err);
    }

    onIdentify?.({ ...patient, careMode }); // so the dashboard finds this walk-in's visit and track
    onEncounterSubmit(encounterRecord);
    alert('Intake completed! Your summary & FHIR record have been pushed to the OPD Doctor Dashboard.');
    setStep(1);
  };

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      {/* Top Journey Stepper */}
      <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-full bg-[#59C749]/20 text-[#1F7A3D] font-bold flex items-center justify-center text-sm border border-[#59C749]/30">
              {STEP_SEQUENCE.indexOf(step) + 1}
            </span>
            <div>
              <h2 className="font-bold text-[#142618] text-sm">
                {`${t('kiosk.step')} ${STEP_SEQUENCE.indexOf(step) + 1}: `}
                {step === 1 && t('kiosk.stepRegistration')}
                {step === 2 && t('kiosk.stepIntake')}
                {step === 3 && t('kiosk.stepScanner')}
                {step === 4 && t('kiosk.stepReview')}
              </h2>
              <p className="text-xs text-[#4E6552]">
                {t('kiosk.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {STEP_SEQUENCE.map(s => (
              <div
                key={s}
                className={`h-2 rounded-full transition-all ${
                  s === step ? 'w-8 bg-[#4EBD3E]' : s < step ? 'w-4 bg-[#59C749]/50' : 'w-4 bg-[#F7F4E1]'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Doctor Availability Status Banner */}
      {!isDoctorAvailable && (
        <div className="bg-[#9A6B10]/10 border border-[#9A6B10]/40 rounded-xl p-4 text-[#9A6B10] flex flex-wrap items-center justify-between gap-3 shadow-md">
          <div>
            <h4 className="font-bold text-[#9A6B10] text-sm">OPD Physician Currently On Break</h4>
            <p className="text-xs text-[#9A6B10]/80">Your intake will be automatically queued for OPD Session #{opdSessionNumber + 1}.</p>
          </div>
          <span className="text-xs text-[#9A6B10] font-semibold">
            Next Slot: Session #{opdSessionNumber + 1}
          </span>
        </div>
      )}
      {triage.isRedFlag && (
        <div className="bg-[#A62139]/10 border border-[#A62139]/50 rounded-xl p-4 text-[#A62139] flex items-start gap-3.5 shadow-md">
          <AlertTriangle className="w-5 h-5 text-[#A62139] mt-0.5 shrink-0" />
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#A62139] text-sm">
                Emergency Priority Triage Flagged
              </h3>
              <span className="text-xs text-[#A62139] font-bold">Priority Red Flag</span>
            </div>
            <p className="text-xs text-[#A62139]/90 mt-1">
              High-priority clinical indicators detected. Encounter will be routed for immediate medical officer evaluation.
            </p>
            <ul className="mt-2 text-xs space-y-1 text-[#A62139]">
              {triage.redFlags.map((flag, idx) => (
                <li key={idx} className="flex items-center gap-2">
                  <span>• {flag}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* STEP 1: PATIENT IDENTITY, LOGIN & NEW PATIENT SIGN UP (KEY ADDITION) */}
      {step === 1 && (
        <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 space-y-6 shadow-xl">
          {/* Header & Auth Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F7F4E1] pb-4">
            <div>
              <h3 className="font-bold text-lg text-[#142618] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#245229]" /> {t('kiosk.abhaPortalTitle')}
              </h3>
              <p className="text-xs text-[#4E6552]">{t('kiosk.abhaPortalSubtitle')}</p>
            </div>

            {/* Auth Tab Switcher */}
            <div className="flex items-center p-1 bg-[#FFFDF1] rounded-xl border border-[#F7F4E1]">
              <button
                onClick={() => setAuthTab('login')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                  authTab === 'login' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
                }`}
              >
                <LogIn className="w-4 h-4" /> {t('kiosk.existingLogin')}
              </button>
              <button
                onClick={() => setAuthTab('signup')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                  authTab === 'signup' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
                }`}
              >
                <UserPlus className="w-4 h-4" /> {t('kiosk.newSignup')}
              </button>
            </div>
          </div>

          {/* TAB A: EXISTING PATIENT LOGIN */}
          {authTab === 'login' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Digital ABHA Card */}
              <div className="p-6 rounded-2xl bg-gradient-to-br from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] border border-[#F7F4E1] flex flex-col justify-between space-y-4 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#245229] uppercase tracking-widest flex items-center gap-1.5">
                    <QrCode className="w-4 h-4" /> {t('kiosk.officialAbhaCard')}
                  </span>
                </div>
                <div>
                  <p className="text-xl font-mono font-bold text-[#142618] tracking-wider">{patient.abha_id || 'No ABHA ID linked'}</p>
                  <h4 className="text-base font-bold text-[#1D2E20] mt-1">{patient.full_name || 'Walk-in patient'}</h4>
                  <p className="text-xs text-[#4E6552]">{[patient.age && `${patient.age} Yrs`, patient.gender, patient.phone && `Ph: ${patient.phone}`].filter(Boolean).join(' | ')}</p>
                </div>
                <div className="pt-3 border-t border-[#F7F4E1]/80 flex items-center justify-between text-xs text-[#4E6552]">
                  <span>{t('kiosk.facilityName')}</span>
                  <span className="text-[#245229] font-semibold">{t('kiosk.readyForCheckup')}</span>
                </div>
              </div>

              {/* Patient Quick Details & Care Mode */}
              <div className="space-y-4">
                <div>
                  {/* No longer a toggle — the track was decided by which kiosk URL
                      (or logged-in account) got here, before this screen ever
                      mounted. A locked badge confirms the choice instead of
                      offering one that would just contradict the URL. */}
                  <label className="text-xs font-semibold text-[#4E6552] block mb-1">{t('kiosk.careSpecialty')}</label>
                  <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    careMode === 'ayush'
                      ? 'bg-[#1F7A3D]/10 border-[#1F7A3D]/40 text-[#1F7A3D]'
                      : 'bg-[#1D6FA5]/10 border-[#1D6FA5]/40 text-[#155A87]'
                  }`}>
                    {careMode === 'ayush' ? `🌿 ${t('kiosk.ayurvedaOpd')}` : `🏥 ${t('kiosk.allopathyOpd')}`}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#4E6552] block mb-1">{t('kiosk.fullPatientName')}</label>
                  <input
                    type="text"
                    value={patient.full_name}
                    onChange={e => setPatient({ ...patient, full_name: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl px-3.5 py-2.5 text-sm text-[#142618] focus:outline-none focus:border-[#59C749]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number" min="0" max="120" placeholder="Age" aria-label="Age"
                    value={patient.age}
                    onChange={e => setPatient({ ...patient, age: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl px-3.5 py-2.5 text-sm text-[#142618] focus:outline-none focus:border-[#59C749]"
                  />
                  <select
                    aria-label="Gender"
                    value={patient.gender}
                    onChange={e => setPatient({ ...patient, gender: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl px-3.5 py-2.5 text-sm text-[#142618] focus:outline-none focus:border-[#59C749]"
                  >
                    <option value="">Gender</option>
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* TAB B: NEW PATIENT REGISTRATION / SIGN UP FORM (KEY ADDITION) */}
          {authTab === 'signup' && (
            <form onSubmit={handleSignUpSubmit} className="space-y-4">
              <div className="p-4 rounded-xl bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] text-xs flex items-center justify-between">
                <span className="font-bold flex items-center gap-2">
                  <UserPlus className="w-4 h-4" /> {t('kiosk.newRegistrationTitle')}
                </span>
                <span>{t('kiosk.instantIdCreation')}</span>
              </div>

              {/* Mobile-only creation (self-declared, no Aadhaar) is the
                  default — collecting a full Aadhaar number on a public
                  kiosk is a real privacy cost most first-time OPD visits
                  don't need. Aadhaar stays one tap away for a patient who
                  explicitly wants that stronger, eKYC-verified identity. */}
              <div className="flex gap-2 p-1 bg-[#F7F4E1] rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setSignupMethod('mobile')}
                  className={`flex-1 py-2 rounded-lg font-bold transition-all ${
                    signupMethod === 'mobile' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
                  }`}
                >
                  {t('kiosk.signupMethodMobile')}
                </button>
                <button
                  type="button"
                  onClick={() => setSignupMethod('aadhaar')}
                  className={`flex-1 py-2 rounded-lg font-bold transition-all ${
                    signupMethod === 'aadhaar' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
                  }`}
                >
                  {t('kiosk.signupMethodAadhaar')}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="text-[#4E6552] block font-bold mb-1">{t('kiosk.fullNameLabel')}</label>
                  <input
                    type="text"
                    required
                    placeholder={t('kiosk.enterFullName')}
                    value={signUpForm.full_name}
                    onChange={e => setSignUpForm({ ...signUpForm, full_name: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-[#142618] focus:border-[#59C749] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[#4E6552] block font-bold mb-1">{t('kiosk.mobileNumberLabel')}</label>
                  <input
                    type="tel"
                    required
                    placeholder={t('kiosk.mobilePlaceholder')}
                    value={signUpForm.phone}
                    onChange={e => setSignUpForm({ ...signUpForm, phone: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-[#142618] focus:border-[#59C749] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[#4E6552] block font-bold mb-1">{t('kiosk.ageYears')}</label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 35"
                    value={signUpForm.age}
                    onChange={e => setSignUpForm({ ...signUpForm, age: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-[#142618] focus:border-[#59C749] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[#4E6552] block font-bold mb-1">{t('kiosk.genderLabel')}</label>
                  <select
                    value={signUpForm.gender}
                    onChange={e => setSignUpForm({ ...signUpForm, gender: e.target.value })}
                    className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-[#142618] focus:border-[#59C749] focus:outline-none"
                  >
                    <option value="Male">{t('kiosk.genderMale')}</option>
                    <option value="Female">{t('kiosk.genderFemale')}</option>
                    <option value="Other">{t('kiosk.genderOther')}</option>
                  </select>
                </div>

                {signupMethod === 'aadhaar' && (
                  <div>
                    <label className="text-[#4E6552] block font-bold mb-1">{t('kiosk.aadhaarLast4')}</label>
                    <input
                      type="text"
                      maxLength={4}
                      placeholder="e.g. 4829"
                      value={signUpForm.aadhaar}
                      onChange={e => setSignUpForm({ ...signUpForm, aadhaar: e.target.value })}
                      className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-[#142618] focus:border-[#59C749] focus:outline-none"
                    />
                  </div>
                )}

              </div>
              {/* Preferred-language dropdown removed: language is now chosen
                  once, upfront, before the patient ever reaches this form
                  (App.jsx onboarding gate, spec Step 1). Re-asking it here
                  buried in a form field was the exact pattern being replaced. */}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="px-6 py-3 bg-gradient-to-r from-[#4EBD3E] to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg hover:brightness-110 transition-all flex items-center gap-2 text-xs"
                >
                  <UserPlus className="w-4 h-4" /> {t('kiosk.createAbhaBtn')}
                </button>
              </div>
            </form>
          )}

          <AbhaConsentModal
            isOpen={showSignupConsent}
            onClose={() => setShowSignupConsent(false)}
            onAccept={handleSignupConsentAccept}
            aadhaarNumber={signUpForm.aadhaar}
            method={signupMethod}
          />

          {/* Real Section 3.0 Step 3 OTP entry — the consent modal's own
              button says "Request Aadhaar OTP"; this is that request
              actually completing the round-trip against the sandbox
              simulator instead of silently creating the account. */}
          {signupOtpStep === 'otp' && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#FFFDF1]/80 backdrop-blur-md">
              <div className="bg-[#FFFFFF] border border-[#EFEAD5] rounded-2xl max-w-sm w-full shadow-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#245229]" />
                  <h3 className="font-bold text-[#142618]">
                    {signupMethod === 'aadhaar' ? t('kiosk.otpTitle') : t('kiosk.otpTitleMobile')}
                  </h3>
                </div>
                <p className="text-xs text-[#4E6552]">
                  {signupMethod === 'aadhaar' ? t('kiosk.otpSentNotice') : t('kiosk.otpSentNoticeMobile')}
                  {signupOtpHint && <span className="block mt-1 font-mono text-[#9A6B10]">{signupOtpHint}</span>}
                </p>
                <input
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  autoFocus
                  value={signupOtpValue}
                  onChange={e => setSignupOtpValue(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={e => { if (e.key === 'Enter') handleVerifySignupOtp(); }}
                  placeholder={t('kiosk.otpPlaceholder')}
                  className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl p-3 text-center text-lg tracking-widest text-[#142618] focus:border-[#59C749] focus:outline-none"
                />
                {signupOtpError && (
                  <p className="text-xs text-[#A62139] font-semibold">{signupOtpError}</p>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={() => { setSignupOtpStep(null); setSignupOtpValue(''); setSignupOtpError(''); }}
                    className="flex-1 px-4 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold rounded-xl transition-colors"
                  >
                    {t('kiosk.cancelBtn')}
                  </button>
                  <button
                    onClick={handleVerifySignupOtp}
                    disabled={signupOtpValue.length < 6}
                    className={`flex-1 px-4 py-2.5 font-bold rounded-xl transition-all ${
                      signupOtpValue.length >= 6
                        ? 'bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618]'
                        : 'bg-[#F7F4E1] text-[#526857] cursor-not-allowed'
                    }`}
                  >
                    {t('kiosk.verifyCreateAbha')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {authTab === 'login' && (
            <div className="flex justify-end pt-4 border-t border-[#F7F4E1]">
              <button
                disabled={!patient.full_name.trim()}
                title={patient.full_name.trim() ? undefined : 'Enter your name first'}
                onClick={() => {
                  setStep(2);
                  setSubStep('complaint'); // fresh entry into step 2 always starts here
                  setChiefComplaintSubmitted(false);
                  setChiefComplaintInput('');
                  setChiefComplaint('');
                  applyRoutineCheckupDefaults();
                  speakPrompt(t('kiosk.welcomePrompt'));
                }}
                className="disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
              >
                {t('kiosk.proceedToIntake')} <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: MULTIMODAL VOICE & TOUCH INTAKE WITH CATEGORY SELECTOR */}
      {step === 2 && (
        <div className="space-y-6">
          {/* AI Voice Assistant Bar — persists across every sub-screen below,
              since voice capture/category-switching stays useful throughout,
              not just during the chief-complaint question. */}
          <div className="bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#FFFDF1] border border-[#F7F4E1] rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-[280px]">
              <button
                onClick={() => setIsListening(!isListening)}
                className={`p-3.5 rounded-full font-bold transition-all shadow-lg flex items-center justify-center ${
                  isListening
                    ? 'bg-[#A62139] text-white animate-pulse shadow-[#A62139]/30'
                    : 'bg-[#59C749] text-[#142618] hover:bg-[#4EBD3E] shadow-[#59C749]/20'
                }`}
              >
                {isListening ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-[#142618]">{t('kiosk.voiceTitle')}</span>
                  {isListening && <span className="text-xs text-[#A62139] font-semibold">• {t('kiosk.listening')}</span>}
                </div>
                <p className="text-xs text-[#4E6552] italic">
                  {voiceTranscript
                    ? `"${voiceTranscript}"`
                    : chiefComplaintSubmitted
                      ? t('kiosk.voiceHintAfter')
                      : t('kiosk.voiceHintBefore')}
                </p>
              </div>
            </div>

            <button
              onClick={() => speakPrompt(aiSpeechPrompt)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] text-xs font-semibold rounded-lg transition-colors"
            >
              <Volume2 className="w-4 h-4 text-[#245229]" /> {t('kiosk.readAloud')}
            </button>
          </div>

          {/* ═══ SUB-SCREEN 1 of 4: CHIEF COMPLAINT ═══════════════════════════
              Always the first interaction, regardless of track. Hidden once the
              patient moves on to keep later sub-screens short — "← Edit my
              answer" and the footer's Back button both return here. */}
          {subStep === 'complaint' && (
          <div className={`bg-[#FFFFFF] border-2 rounded-2xl p-6 shadow-xl space-y-4 ${
            chiefComplaintSubmitted ? 'border-[#59C749]/40' : 'border-[#4EBD3E]'
          }`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="p-1.5 rounded-lg bg-[#59C749]/20 text-[#245229] border border-[#59C749]/30">
                    <Stethoscope className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-bold font-mono text-[#245229] uppercase tracking-widest">
                    {t('kiosk.chiefComplaint')}
                  </span>
                </div>
                <h3 className="font-extrabold text-[#142618] text-base">
                  {t('kiosk.q1Title')}
                </h3>
                <p className="text-xs text-[#4E6552] mt-0.5">
                  {t('kiosk.q1Help')}
                </p>
              </div>
              {chiefComplaintSubmitted && (
                <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#59C749]/20 border border-[#59C749]/40 text-[#1F7A3D] text-[10px] font-mono font-bold">
                  ✓ {t('kiosk.answered')}
                </span>
              )}
            </div>

            {!chiefComplaintSubmitted ? (
              // ── Input phase: patient has NOT yet confirmed their answer ──
              <div className="space-y-3">
                <textarea
                  rows={3}
                  value={chiefComplaintInput}
                  onChange={e => setChiefComplaintInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmitChiefComplaint(); } }}
                  placeholder={t('kiosk.q1Placeholder')}
                  className="w-full bg-[#FFFDF1] border border-[#EFEAD5] rounded-xl px-4 py-3 text-sm text-[#142618] placeholder-[#7C8F81] focus:outline-none focus:border-[#4EBD3E] resize-none"
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] text-[#526857]">
                    {chiefComplaintInput.trim().length > 0
                      ? `${chiefComplaintInput.trim().length} characters — press Confirm when ready`
                      : 'Type your complaint or tap the mic and speak'}
                  </p>
                  <button
                    onClick={handleSubmitChiefComplaint}
                    disabled={!chiefComplaintInput.trim()}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
                      chiefComplaintInput.trim()
                        ? 'bg-gradient-to-r from-[#4EBD3E] to-[#4EBD3E] text-[#142618] shadow-lg hover:brightness-110'
                        : 'bg-[#F7F4E1] text-[#526857] cursor-not-allowed'
                    }`}
                  >
                    {t('kiosk.confirmComplaint')} <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              // ── Confirmed phase: show the captured answer and detected routing ──
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
                  <span className="text-[10px] font-mono text-[#526857] uppercase tracking-widest block mb-1">
                    chief_complaint (patient's words)
                  </span>
                  <p className="text-sm text-[#142618] font-medium leading-relaxed">
                    "{chiefComplaint}"
                  </p>
                </div>
                <div className={`flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg border ${
                  complaintHasPain(chiefComplaint)
                    ? 'bg-[#9A6B10]/10 border-[#9A6B10]/30 text-[#9A6B10]'
                    : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#4E6552]'
                }`}>
                  {complaintHasPain(chiefComplaint) ? (
                    <><Activity className="w-4 h-4 shrink-0" /> {t('kiosk.painDetected')}</>
                  ) : (
                    <><CheckCircle2 className="w-4 h-4 shrink-0" /> {t('kiosk.noPainDetected')}</>
                  )}
                </div>
                <button
                  onClick={() => { setChiefComplaintSubmitted(false); setSubStep('complaint'); setChiefComplaintInput(chiefComplaint); }}
                  className="text-xs text-[#245229] hover:underline font-semibold"
                >
                  ← {t('kiosk.editAnswer')}
                </button>
              </div>
            )}
          </div>
          )}

          {/* ═══ SUB-SCREEN 2 of 4: VISIT TYPE + BODY MAP ═══════════════════ */}
          {subStep === 'category' && (
            <>
          {/* CATEGORY SELECTOR CARDS — track-aware, single source of truth
              defined above (AYURVEDA_CATEGORIES / ALLOPATHY_CATEGORIES). No
              longer 4 fixed cards regardless of track. */}
          <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-5 shadow-xl space-y-3">
            <span className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block border-b border-[#F7F4E1]/80 pb-2">
              {t('kiosk.visitType')}
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(careMode === 'ayush' ? AYURVEDA_CATEGORIES : ALLOPATHY_CATEGORIES).map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => handleCategorySelect(cat.id)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    selectedCategory === cat.id
                      ? `${CATEGORY_ACCENT_CLASSES[cat.accent].active} shadow-sm`
                      : 'bg-[#FFFDF1] border-[#F7F4E1] hover:border-[#EFEAD5]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`p-1.5 rounded-lg ${CATEGORY_ACCENT_CLASSES[cat.accent].iconBg}`}>
                      <cat.icon className="w-4 h-4" />
                    </span>
                    <h4 className="font-bold text-xs text-[#142618]">{cat.label}</h4>
                  </div>
                  <p className="text-xs text-[#4E6552]">{cat.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Body Map — shown ONLY when chief_complaint contains pain keywords.
              Guard: complaintHasPain(chiefComplaint) must be true.
              Never shown for non-pain complaints (e.g. fever, fatigue, rash). */}
          {complaintHasPain(chiefComplaint) && (
            <>
          {/* 1. Pictorial Zoomable Anatomical Body Map (Primary Navigation) */}
          <VisualBodyMap
            selectedSite={answers.site}
            onSelectSite={(siteId) => setAnswers({ ...answers, site: siteId })}
            onSelectCategory={(catId) => setSelectedCategory(catId)}
          />
            </>
          )}
            </>
          )}

          {/* ═══ SUB-SCREEN 3 of 4: AI / DECISION-TREE FOLLOW-UP ════════════ */}
          {subStep === 'followup' && (
            <>
          {/* AI-led questioning is the primary path; the deterministic decision
              tree is its fallback and renders only when aiFallback is set (the
              /api/ai/next-question call failed or Ollama is down).
              Note !aiIntakeComplete is deliberately NOT a condition here: the
              panel renders its own "intake complete" confirmation, and
              unmounting it the moment it finished left this sub-screen blank. */}
          {chiefComplaintSubmitted && !aiFallback && (
            <AIQuestionPanel
              chiefComplaint={chiefComplaint}
              careMode={careMode}
              module={selectedCategory}
              // Only fed while this panel is actually on screen — spec dual-
              // mode ("every question answerable by speaking or tapping").
              // Scoped to subStep === 'followup' so speaking an answer here
              // can never be misread as a category-switch keyword elsewhere.
              voiceTranscript={subStep === 'followup' ? voiceTranscript : ''}
              onAnswer={(targetField, value) => setAiAnswers(prev => ({ ...prev, [targetField]: value }))}
              onFallback={() => setAiFallback(true)}
              onComplete={() => setAiIntakeComplete(true)}
            />
          )}

          {(!chiefComplaintSubmitted || aiFallback) && (
            <>
              {/* Ported from Mayank's branch (PatientDashboard, pre-Palak-refactor):
                  the fallback tree previously had no way to change which category it
                  ran — selectedCategory was fixed by whatever the chief-complaint flow
                  set upstream. His AYUSH-vs-allopathy tab set is real, currently-missing
                  functionality, so it moves here rather than being dropped along with
                  the duplicate modal it used to live inside.
                  Now reads from the same AYURVEDA_CATEGORIES / ALLOPATHY_CATEGORIES as
                  the primary grid above instead of its own separate inline list — the
                  inline copy included an 'ayush_wellness' entry on the allopathy side,
                  the exact cross-track leak this task exists to close. */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(careMode === 'ayush' ? AYURVEDA_CATEGORIES : ALLOPATHY_CATEGORIES).map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => handleCategorySelect(cat.id)}
                    className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all border cursor-pointer ${
                      selectedCategory === cat.id
                        ? careMode === 'ayush' ? 'bg-[#1F7A3D] text-white border-[#1F7A3D] shadow font-extrabold' : 'bg-[#59C749] text-[#142618] border-[#4EBD3E] shadow'
                        : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#33473A] hover:bg-[#F7F4E1]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <ClinicalDecisionTreeWizard
                category={selectedCategory}
                vitals={currentVitals}
                treeAnswers={treeAnswers}
                onTreeAnswersChange={(updatedTreeAnswers) => setTreeAnswers(updatedTreeAnswers)}
                // Kept from the i18n branch: without this the fallback tree renders
                // English only, which is the path low-literacy patients actually hit.
                language={language || 'hi'}
              />
            </>
          )}
            </>
          )}

          {/* ═══ SUB-SCREEN 4 of 4: PAIN SCALE + SYMPTOM DETAILS ════════════
              Vitals gauges used to render unconditionally right here on every
              sub-screen's worth of scroll; moved to the Step 4 review instead —
              it's passive telemetry the patient already saw captured live via
              the header/hardware modal, not something answered here. */}
          {subStep === 'details' && (
            <>
          {/* Wong-Baker Pain Scale */}
          <VisualPainScale
            value={answers.severity}
            onChange={(rating) => setAnswers({ ...answers, severity: rating })}
          />

          {/* Branching Symptom / AYUSH Options */}
          <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
              <h3 className="font-bold text-base text-[#142618] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#1F7A3D]" />
                {careMode === 'ayush' ? '🌿 AYUSH Dashavidha & Prakriti Pariksha (आयुर्वेदिक प्रकृति एवं पाचन परीक्षा)' : `Symptom Details (${selectedCategory.toUpperCase()})`}
              </h3>
              <span className="text-[11px] text-[#4E6552] italic">
                {careMode === 'ayush' ? 'Select your Ayurvedic body constitution & digestion pattern' : 'Tap any selected option to deselect / toggle off'}
              </span>
            </div>

            {careMode === 'ayush' ? (
              <div className="space-y-5">
                {/* 1. Prakriti Pariksha */}
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#1F7A3D]/30 space-y-3">
                  <label className="text-xs font-bold text-[#1F7A3D] uppercase tracking-wider block">
                    🌿 {AYUSH_QUESTIONS.prakriti.title_hi} ({AYUSH_QUESTIONS.prakriti.title})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {AYUSH_QUESTIONS.prakriti.options.map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => setAnswers({ ...answers, prakriti: opt.id })}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          answers.prakriti === opt.id
                            ? 'bg-[#1F7A3D]/20 border-[#1F7A3D] text-[#1F7A3D] font-bold shadow'
                            : 'bg-[#FFFFFF] border-[#F7F4E1] text-[#33473A] hover:border-[#EFEAD5]'
                        }`}
                      >
                        <span className="font-bold block text-[#142618]">{isHindi ? opt.label_hi : opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Agni Pariksha */}
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#1F7A3D]/30 space-y-3">
                  <label className="text-xs font-bold text-[#1F7A3D] uppercase tracking-wider block">
                    🔥 {AYUSH_QUESTIONS.agni.title_hi} ({AYUSH_QUESTIONS.agni.title})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {AYUSH_QUESTIONS.agni.options.map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => setAnswers({ ...answers, agni: opt.id })}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          answers.agni === opt.id
                            ? 'bg-[#1F7A3D]/20 border-[#1F7A3D] text-[#1F7A3D] font-bold shadow'
                            : 'bg-[#FFFFFF] border-[#F7F4E1] text-[#33473A] hover:border-[#EFEAD5]'
                        }`}
                      >
                        <span className="font-bold block text-[#142618]">{isHindi ? opt.label_hi : opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Koshtha Pariksha */}
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#1F7A3D]/30 space-y-3">
                  <label className="text-xs font-bold text-[#1F7A3D] uppercase tracking-wider block">
                    🚽 {AYUSH_QUESTIONS.koshtha.title_hi} ({AYUSH_QUESTIONS.koshtha.title})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    {AYUSH_QUESTIONS.koshtha.options.map(opt => (
                      <button
                        key={opt.id}
                        onClick={() => setAnswers({ ...answers, koshtha: opt.id })}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          answers.koshtha === opt.id
                            ? 'bg-[#1F7A3D]/20 border-[#1F7A3D] text-[#1F7A3D] font-bold shadow'
                            : 'bg-[#FFFFFF] border-[#F7F4E1] text-[#33473A] hover:border-[#EFEAD5]'
                        }`}
                      >
                        <span className="font-bold block text-[#142618]">{isHindi ? opt.label_hi : opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block mb-2">
                      Discomfort Character (Tap to toggle)
                    </label>
                    <div className="space-y-2">
                      {SOCRATES_QUESTIONS.character.options.map(opt => (
                        <button
                          key={opt.id}
                          onClick={() => setAnswers({ ...answers, character: answers.character === opt.id ? '' : opt.id })}
                          className={`w-full p-3 rounded-xl border text-xs text-left transition-all ${
                            answers.character === opt.id
                              ? 'bg-[#59C749]/20 border-[#4EBD3E] text-[#1F7A3D] font-bold shadow'
                              : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#4E6552] hover:border-[#EFEAD5]'
                          }`}
                        >
                          {opt.label} {answers.character === opt.id && '(Selected - Tap to Deselect)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block mb-2">
                      Pain Radiation (Does it spread? Tap to toggle)
                    </label>
                    <div className="space-y-2">
                      {SOCRATES_QUESTIONS.radiation.options.map(opt => (
                        <button
                          key={opt.id}
                          onClick={() => setAnswers({ ...answers, radiation: answers.radiation === opt.id ? 'none' : opt.id })}
                          className={`w-full p-3 rounded-xl border text-xs text-left transition-all ${
                            answers.radiation === opt.id
                              ? opt.isRedFlag
                                ? 'bg-[#A62139]/20 border-[#A62139] text-[#A62139] font-bold shadow'
                                : 'bg-[#59C749]/20 border-[#4EBD3E] text-[#1F7A3D] font-bold shadow'
                              : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#4E6552] hover:border-[#EFEAD5]'
                          }`}
                        >
                          {opt.label} {answers.radiation === opt.id && '(Selected - Tap to Deselect)'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Associated Symptoms Multi-Select Toggle */}
                <div className="pt-2 border-t border-[#F7F4E1]">
                  <label className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block mb-2">
                    Associated Symptoms (Multi-Select / Tap to Toggle On or Off)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {[
                      { id: 'shortness_of_breath', label: '🫁 Shortness of Breath' },
                      { id: 'cold_sweats', label: '💦 Cold Sweats' },
                      { id: 'nausea_dizziness', label: '🤢 Nausea / Dizziness' },
                      { id: 'fever_chills', label: '🌡️ Fever / Chills' },
                      { id: 'fatigue', label: '😴 Muscle Fatigue' },
                      { id: 'cough', label: '🗣️ Dry Cough' }
                    ].map(assoc => {
                      const isSelected = answers.associations?.includes(assoc.id);
                      return (
                        <button
                          key={assoc.id}
                          onClick={() => {
                            const current = answers.associations || [];
                            const updated = isSelected
                              ? current.filter(item => item !== assoc.id)
                              : [...current, assoc.id];
                            setAnswers({ ...answers, associations: updated });
                          }}
                          className={`p-2.5 rounded-xl border text-left font-semibold transition-all ${
                            isSelected
                              ? 'bg-[#59C749]/20 border-[#4EBD3E] text-[#1F7A3D] font-bold shadow'
                              : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#4E6552] hover:border-[#EFEAD5]'
                          }`}
                        >
                          {assoc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
            </>
          )}

          {/* Per-sub-screen footer — Back always available; the final
              sub-screen's "Continue" is the original step-level button that
              used to sit here unconditionally (same disabled-until-submitted
              guard, now provably redundant since 'details' is unreachable
              without chiefComplaintSubmitted, kept anyway as a cheap guard). */}
          <div className="flex justify-between items-center pt-2">
            {subStep === 'complaint' ? (
              <>
                <button
                  onClick={() => setStep(1)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> {t('kiosk.backToAuth')}
                </button>
                {chiefComplaintSubmitted && (
                  <button
                    onClick={() => setSubStep('category')}
                    className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
                  >
                    {t('kiosk.continue')} <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </>
            ) : subStep === 'category' ? (
              <>
                <button
                  onClick={() => setSubStep('complaint')}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> {t('kiosk.back')}
                </button>
                <button
                  onClick={() => setSubStep('followup')}
                  className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
                >
                  {t('kiosk.continue')} <ChevronRight className="w-5 h-5" />
                </button>
              </>
            ) : subStep === 'followup' ? (
              <>
                <button
                  onClick={() => setSubStep('category')}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> {t('kiosk.back')}
                </button>
                <button
                  onClick={() => setSubStep('details')}
                  className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
                >
                  {t('kiosk.continue')} <ChevronRight className="w-5 h-5" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setSubStep('followup')}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> {t('kiosk.back')}
                </button>
                <button
                  onClick={() => setStep(stepAfterIntake)}
                  disabled={!chiefComplaintSubmitted}
                  className={`flex items-center gap-2 px-6 py-3 font-bold rounded-xl shadow-lg transition-all ${
                    chiefComplaintSubmitted
                      ? 'bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618]'
                      : 'bg-[#F7F4E1] text-[#526857] cursor-not-allowed'
                  }`}
                >
                  {usesDocumentScanner ? t('kiosk.proceedScanner') : t('kiosk.proceedReview')} <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: MEDICAL DOCUMENT OCR CAMERA SCANNER */}
      {step === 3 && (
        <div className="space-y-6">
          <VisualDocumentScanner
            scannedDoc={scannedDoc}
            onDocScan={(data) => {
              setScannedDoc(data);
              setScannedDocs(prev => [...prev, { ...data, scannedAt: new Date().toISOString() }]);
            }}
          />

          <div className="flex justify-between items-center pt-2">
            <button
              onClick={() => setStep(2)}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Questionnaire
            </button>
            <button
              onClick={() => setStep(4)}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
            >
              Review & Submit to Doctor Queue <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: FINAL REVIEW & SUBMIT */}
      {step === 4 && (
        <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 space-y-6 shadow-xl">
          <div className="border-b border-[#F7F4E1] pb-4">
            <h3 className="font-bold text-lg text-[#142618] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#245229]" /> Final Summary Confirmation
            </h3>
            <p className="text-xs text-[#4E6552]">Review your structured clinical intake summary before submitting to the OPD Doctor screen.</p>
          </div>

          {/* Moved here from Step 2 (Phase 3): passive telemetry the patient
              never answers, so it belongs on the review screen where the
              doctor-facing summary lives, not stacked into the questionnaire
              scroll. Same component, same props, just a new home. */}
          <VisualVitalsGauges vitals={currentVitals} answers={answers} activeSource="Peripheral Sensors" />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-3">
              <h4 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider">Patient Details & Vitals</h4>
              <div>
                <p className="font-bold text-sm text-[#1D2E20]">{patient.full_name}</p>
                <p className="text-xs text-[#4E6552]">ABHA: {patient.abha_id}</p>
                <p className="text-xs text-[#4E6552]">{patient.age} Yrs | {patient.gender}</p>
              </div>
              <div className="pt-2 border-t border-[#F7F4E1] space-y-1 font-mono text-xs">
                <p className="text-[#9A6B10]">Temperature: {currentVitals.temperature_c}°C</p>
                <p className="text-[#245229]">SpO2: {currentVitals.spo2_percent}%</p>
                <p className="text-[#A62139]">Heart Rate: {currentVitals.heart_rate_bpm} BPM</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-3 md:col-span-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider">SOCRATES / Ayurveda Intake Summary</h4>
                <span className="text-xs text-[#59C749] font-medium capitalize">{careMode} Care Mode</span>
              </div>

              {/* Chief Complaint — always shown first in the review, in the patient's own words */}
              <div className="p-3 rounded-lg bg-[#59C749]/5 border border-[#59C749]/20">
                <span className="text-[10px] font-mono text-[#245229] uppercase tracking-widest block mb-1">
                  Chief Complaint (Q1 — Patient's Words)
                </span>
                <p className="text-sm text-[#142618] font-medium leading-relaxed">
                  {chiefComplaint || <span className="text-[#526857] italic">Not captured</span>}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[#526857] block">Symptom Location:</span>
                  <span className="font-bold text-[#1D2E20]">{answers.site || '—'}</span>
                </div>
                <div>
                  <span className="text-[#526857] block">Pain Character:</span>
                  <span className="font-bold text-[#1D2E20]">{answers.character || '—'}</span>
                </div>
                <div>
                  <span className="text-[#526857] block">Radiation:</span>
                  <span className="font-bold text-[#1D2E20]">{answers.radiation}</span>
                </div>
                <div>
                  <span className="text-[#526857] block">Pain Severity:</span>
                  <span className="font-bold text-[#9A6B10]">{answers.severity > 0 ? `${answers.severity} / 10` : '—'}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center pt-4 border-t border-[#F7F4E1]">
            <button
              onClick={() => setStep(usesDocumentScanner ? 3 : 2)}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold text-xs rounded-xl transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> {usesDocumentScanner ? 'Back to Scanner' : 'Back to Questionnaire'}
            </button>
            <button
              onClick={handleSubmitIntake}
              className="flex items-center gap-2 px-8 py-3.5 bg-gradient-to-r from-[#4EBD3E] to-[#1F7A3D] text-[#142618] font-extrabold text-sm rounded-xl shadow-xl hover:brightness-110 transition-all"
            >
              Submit to Doctor OPD Queue <CheckCircle2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
