import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import LandingPage from './components/LandingPage';
import LoginPage from './components/LoginPage';
import PatientDashboard from './components/PatientDashboard';
import KioskIntake from './components/KioskIntake';
import DoctorDashboard from './components/DoctorDashboard';
import AdminDashboard from './components/AdminDashboard';
import HardwareSimulator from './components/HardwareSimulator';
import { hardwareAdapter } from './services/hardwareAdapter';
import { speak } from './services/speech';
import { clearStaff, getStaff, staffFetch } from './services/api';
import { useTranslation } from 'react-i18next';

// URL Path to Role Resolver
const getRoleFromPath = (path) => {
  const p = (path || '').toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/doctor' || p === '/opd') return 'doctor';
  if (p.startsWith('/patient') || p.startsWith('/kiosk')) return 'patient';
  if (p === '/admin') return 'admin';
  if (p === '/login') return 'login';
  return 'landing'; // Default root '/'
};

// URL Path to Care Track Resolver — lets a physical kiosk boot straight into its
// own track (e.g. /patient/ayurveda) instead of always landing on a picker.
// 'ayush' is the wire value used everywhere else (careMode, specialty, backend
// VALID_FIELDS); the URL segment reads "ayurveda" to match the relabeled UI text.
const getTrackFromPath = (path) => {
  const p = (path || '').toLowerCase().replace(/\/+$/, '');
  const segment = p.split('/')[2]; // '/patient/<segment>' or '/kiosk/<segment>'
  if (segment === 'ayurveda' || segment === 'ayush') return 'ayush';
  if (segment === 'allopathy') return 'allopathy';
  return null;
};

// Spec Step 1 ("Identify") explicitly bundles "selects language; grants
// consent (audio-guided)" before login/track selection — this is the list
// that screen renders. Greeting is spoken aloud immediately on tap so the
// patient hears their language confirmed before reading anything.
const ONBOARD_LANGUAGES = [
  { code: 'en', native: 'English', english: 'English', greeting: 'English selected.' },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi', greeting: 'हिंदी भाषा चुनी गई।' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil', greeting: 'தமிழ் மொழி தேர்ந்தெடுக்கப்பட்டது।' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu', greeting: 'తెలుగు భాష ఎంచుకోబడింది.' },
  { code: 'mr', native: 'मराठी', english: 'Marathi', greeting: 'मराठी भाषा निवडली आहे.' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali', greeting: 'বাংলা ভাষা নির্বাচন করা হয়েছে।' },
];

export default function App() {
  const { t } = useTranslation();
  // Rohan's URL-driven initial role is the whole point of merging his routing —
  // a fresh load of /doctor must render the doctor portal directly, not always land
  // on login. Kept his patientSubView/kioskInitialStep pairing for the same reason.
  const initialRole = getRoleFromPath(window.location.pathname);
  const [activeRole, setActiveRole] = useState(initialRole);
  const [patientSubView, setPatientSubView] = useState(initialRole === 'patient' ? 'kiosk' : 'dashboard');
  const [kioskInitialStep, setKioskInitialStep] = useState(1);
  // Care track locked in from the URL (e.g. /patient/ayurveda) — null when the
  // patient arrived at a bare /patient with no track segment yet.
  const [careTrack, setCareTrack] = useState(getTrackFromPath(window.location.pathname));
  // currentUser default shape is ours: KioskIntake, PatientDashboard and Header all
  // read currentUser?.abha_id / age / gender / phone / blood_group before a real
  // login overwrites this object. Rohan's minimal {name, role} would leave those
  // undefined for anything that renders before handleLogin runs.
  const [currentUser, setCurrentUser] = useState({ role: 'Patient' });
  const [language, setLanguage] = useState('en');
  const [isHardwareModalOpen, setIsHardwareModalOpen] = useState(false);
  // Gates the patient journey (spec Step 1: language + audio-guided consent,
  // before login/track selection). Session-only by design — a physical kiosk
  // serves many different patients back to back, so this must re-ask on every
  // fresh page load rather than remembering the last patient's choice.
  const [patientOnboarded, setPatientOnboarded] = useState(false);
  const [onboardStep, setOnboardStep] = useState('language'); // 'language' | 'consent'

  // "Audio-guided" per spec, not just readable-on-request: the consent text is
  // spoken automatically the moment this screen appears.
  useEffect(() => {
    if (activeRole === 'patient' && !patientOnboarded && onboardStep === 'consent') {
      speak(t('kiosk.consentBody'), language);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRole, patientOnboarded, onboardStep]);

  // URL Navigation helper
  const navigateTo = (path, targetRole = null) => {
    const role = targetRole || getRoleFromPath(path);
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setActiveRole(role);
    setCareTrack(getTrackFromPath(path));
    if (role === 'patient') {
      setPatientSubView('kiosk');
      setKioskInitialStep(1);
    }
  };

  // Synchronize browser forward/back buttons
  useEffect(() => {
    const handlePopState = () => {
      const role = getRoleFromPath(window.location.pathname);
      setActiveRole(role);
      setCareTrack(getTrackFromPath(window.location.pathname));
      if (role === 'patient') {
        setPatientSubView('kiosk');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Doctor Availability & OPD Session State
  const [isDoctorAvailable, setIsDoctorAvailable] = useState(true);
  const [opdSessionNumber, setOpdSessionNumber] = useState(1);

  // Hardware Telemetry State
  const [connectionState, setConnectionState] = useState('simulating');
  const [activeSource, setActiveSource] = useState('simulator');
  const [currentVitals, setCurrentVitals] = useState({
    temperature_c: 37.0,
    heart_rate_bpm: 72,
    spo2_percent: 98,
    timestamp: new Date().toISOString(),
    source: 'Simulator'
  });

  // OPD Encounter Queue State
  const [encounterQueue, setEncounterQueue] = useState([]);
  const [activeEncounter, setActiveEncounter] = useState(null);

  // Logged-in doctor or admin, or null.
  const [staff, setStaff] = useState(getStaff);

  // Also empties the queue, so records a doctor loaded are not left in memory
  // for the next person at the kiosk.
  const logoutStaff = () => {
    clearStaff();
    setStaff(null);
    setEncounterQueue([]);
    setActiveEncounter(null);
  };

  const loadEncounterQueue = () => {
    // Patients cannot read the queue; their own new visit is added locally on submit.
    if (!getStaff()) return Promise.resolve();
    return staffFetch('/api/encounters')
      .then(res => {
        if (res.status === 401) logoutStaff();
        return res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`));
      })
      .then(data => {
        // Staff may have logged out while this was in flight.
        if (!getStaff()) return;
        if (Array.isArray(data) && data.length > 0) {
          const formatted = data.map(item => ({
            // id/timestamp fallback chains are ours (defensive against a locally
            // constructed, not-yet-synced encounter using `id` before the backend
            // assigns encounter_id/_id). The per-field patient chain is Mayank's —
            // more robust than "item.patient whole-object-or-nothing": it fills a
            // gap even when item.patient exists but is missing one field.
            id: item.id || item.encounter_id || item._id,
            timestamp: item.timestamp || new Date(item.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            patient: {
              abha_id: item.patient?.abha_id || item.abha_id || '',
              full_name: item.patient?.full_name || item.patient?.name || item.answers?.full_name || 'Unnamed patient',
              age: item.patient?.age || item.answers?.age || '',
              gender: item.patient?.gender || item.answers?.gender || '',
              phone: item.patient?.phone || item.answers?.phone || '',
              // Dropped here previously despite being on the persisted patient
              // document — the Module C summary needs this to know which
              // free-text answers are non-English and should be translated
              // for the doctor rather than pasted in verbatim.
              preferred_language: item.patient?.preferred_language || item.preferred_language || 'en'
            },
            careMode: item.careMode || item.care_mode || 'allopathy',
            symptomCategory: item.symptomCategory || item.symptom_category || 'Intake',
            chief_complaint: item.chief_complaint || item.symptomCategory || item.symptom_category || 'General Intake',
            answers: item.answers || {},
            treeAnswers: item.treeAnswers || {},
            aiAnswers: item.aiAnswers || item.answers?.ai_follow_up || {},
            vitals: item.vitals || {},
            // The server stores snake_case; without this a reload drops red flags.
            triage: {
              ...item.triage,
              isRedFlag: item.triage?.isRedFlag ?? item.triage?.is_red_flag,
              riskPercentage: item.triage?.riskPercentage ?? item.triage?.risk_percentage,
              redFlags: item.triage?.redFlags ?? item.triage?.red_flags
            },
            fhirPayload: item.fhirPayload,
            scannedDoc: item.scannedDoc || item.scanned_doc,
            scannedDocs: item.scannedDocs || item.scanned_docs || [],
            doctor_notes: item.doctor_notes,
            status: item.status || 'QUEUED'
          }));
          setEncounterQueue(formatted);
          // Swap a locally built encounter for the saved one: sign-off needs the server's id.
          setActiveEncounter(current => formatted.find(e => e.id === current?.id) || formatted[0]);
        } else {
          setEncounterQueue([]);
          setActiveEncounter(null);
        }
      })
      .catch(err => console.warn('Encounter queue sync failed:', err));
  };

  // Sync the shared doctor/admin queue with the Flask backend.
  useEffect(() => {
    loadEncounterQueue();
  }, []);

  // Handing the kiosk to a patient ends any staff session.
  useEffect(() => {
    if (activeRole === 'patient' && staff) logoutStaff();
    // Leaving the patient screens ends that patient's visit, so the next one starts blank.
    if (activeRole !== 'patient') {
      setCurrentUser({ role: 'Patient' });
      setPatientOnboarded(false);
      setOnboardStep('language');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRole]);

  // Hardware Subscription
  useEffect(() => {
    const unsubscribe = hardwareAdapter.subscribe((vitals, state, source) => {
      setCurrentVitals(vitals);
      setConnectionState(state);
      setActiveSource(source);
    });
    return () => unsubscribe();
  }, []);

  // Module D: "temporary session data is cleared immediately after
  // submission" — a deliberate action the patient (or kiosk operator)
  // triggers when they're done, since silently wiping currentUser the
  // instant handleEncounterSubmit fires would blank the patient's own
  // dashboard right as they're about to review the record they just
  // created. Resets to a genuinely empty identity (not the demo default,
  // which is itself a real-looking patient — resetting to it wouldn't
  // actually clear anything) and sends the kiosk back to the language
  // gate, ready clean for whoever approaches it next.
  const resetPatientSession = () => {
    setEncounterQueue([]);
    setActiveEncounter(null);
    setCurrentUser({ role: 'Patient' });
    setPatientOnboarded(false);
    setOnboardStep('language');
    navigateTo('/', 'landing');
  };

  const handleLogin = (role, userDetails) => {
    if (role === 'patient') setCurrentUser(userDetails);
    else setStaff(getStaff());
    // Rohan's navigateTo() updates the URL (pushState) as well as activeRole, which
    // setActiveRole alone did not — needed for the address bar and back/forward to
    // stay correct. His version dropped loadEncounterQueue() for doctor/admin,
    // though: the queue was only fetched once at app mount, so a doctor logging in
    // later would see whatever that first fetch returned (likely empty in a fresh
    // session) instead of the current live queue. Kept the refresh.
    if (role === 'patient') {
      navigateTo('/patient', 'patient');
      setPatientSubView('dashboard');
    } else if (role === 'doctor') {
      navigateTo('/doctor', 'doctor');
      loadEncounterQueue();
    } else {
      navigateTo('/admin', 'admin');
      loadEncounterQueue();
    }
  };

  const handleEncounterSubmit = (newEncounter) => {
    setEncounterQueue(prev => {
      const filtered = prev.filter(e => {
        const isSamePatient = (
          (e.patient?.abha_id && e.patient?.abha_id === newEncounter.patient?.abha_id) ||
          (e.patient?.full_name && e.patient?.full_name === newEncounter.patient?.full_name)
        );
        const isNewActualCase = newEncounter.symptomCategory && 
                                !newEncounter.symptomCategory.toLowerCase().includes('routine') && 
                                newEncounter.symptomCategory !== 'Intake';
        const isExistingRoutine = e.symptomCategory && 
                                  (e.symptomCategory.toLowerCase().includes('routine') || e.symptomCategory === 'Intake');
        if (isSamePatient && isNewActualCase && isExistingRoutine) {
          return false; // Remove routine checkup placeholder in favor of actual case
        }
        return true;
      });
      return [newEncounter, ...filtered];
    });
    setActiveEncounter(newEncounter);
    setPatientSubView('dashboard');
    // Keep the patient portal open; the same record is immediately available
    // to doctor/admin views through shared state and the backend queue.
    //
    // Rohan's branch instead navigated the browser straight to /doctor here — fine
    // as a demo shortcut so he could see the encounter land without switching
    // windows himself, but wrong for real use: this fires from the PATIENT's own
    // session on submit, and would drop an unauthenticated patient onto the
    // clinical staff's queue screen. Not taken.
    loadEncounterQueue();
  };

  const isStaffPage = activeRole === 'doctor' || activeRole === 'admin';
  // The backend enforces access; this only decides which screen to show.
  const needsLogin = isStaffPage && staff?.role !== activeRole;

  return (
    <>
      {activeRole === 'landing' ? (
        <LandingPage
          onLaunchKiosk={() => navigateTo('/patient', 'patient')}
          onLaunchDoctor={() => navigateTo('/doctor', 'doctor')}
          onLaunchLogin={() => navigateTo('/login', 'login')}
        />
      ) : (
        <div className="min-h-screen bg-[#FFFDF1] text-[#142618] font-sans selection:bg-[#59C749] selection:text-[#142618] flex flex-col">
          {/* Header Navigation */}
          <Header
            activeRole={needsLogin ? 'login' : activeRole}
            setActiveRole={setActiveRole}
            currentUser={isStaffPage ? staff?.user : currentUser}
            onLogout={isStaffPage && !needsLogin ? () => { logoutStaff(); navigateTo('/', 'landing'); } : null}
            language={language}
            setLanguage={setLanguage}
            connectionState={connectionState}
            activeSource={activeSource}
            currentVitals={currentVitals}
            openHardwareModal={() => setIsHardwareModalOpen(true)}
            onOpenLogin={() => navigateTo('/login', 'login')}
            onNavigate={navigateTo}
          />

          {/* Main Content Router View */}
          <main className="flex-1 pb-12 pt-4">
            {activeRole === 'login' || needsLogin ? (
              <LoginPage key={activeRole} initialRole={needsLogin ? activeRole : 'patient'} onLogin={handleLogin} language={language} />
            ) : activeRole === 'patient' ? (
          !patientOnboarded ? (
            onboardStep === 'language' ? (
              <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-8">
                <div>
                  <h2 className="font-extrabold text-3xl text-[#142618]">{t('kiosk.langPickerTitle')}</h2>
                  <p className="text-sm text-[#4E6552] mt-2">{t('kiosk.langPickerHint')}</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {ONBOARD_LANGUAGES.map(l => (
                    <button
                      key={l.code}
                      onClick={() => {
                        setLanguage(l.code);
                        import('i18next').then(m => m.default.changeLanguage(l.code));
                        speak(l.greeting, l.code);
                        setOnboardStep('consent');
                      }}
                      className="p-6 rounded-2xl border-2 border-[#F7F4E1] bg-[#FFFFFF] hover:border-[#59C749] hover:bg-[#59C749]/10 transition-all shadow-lg"
                    >
                      <span className="text-2xl font-extrabold text-[#142618] block">{l.native}</span>
                      <span className="text-xs text-[#4E6552]">{l.english}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-6">
                <h2 className="font-extrabold text-2xl text-[#142618]">{t('kiosk.consentTitle')}</h2>
                <p className="text-sm text-[#142618] text-left bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 shadow-lg leading-relaxed">
                  {t('kiosk.consentBody')}
                </p>
                <button
                  onClick={() => speak(t('kiosk.consentBody'), language)}
                  className="text-sm text-[#245229] hover:underline font-semibold"
                >
                  {t('kiosk.consentReadAloud')}
                </button>
                <div className="flex items-center justify-center gap-4 pt-2">
                  <button
                    onClick={() => navigateTo('/', 'landing')}
                    className="px-6 py-3 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#33473A] font-semibold rounded-xl transition-colors"
                  >
                    {t('kiosk.consentDecline')}
                  </button>
                  <button
                    onClick={() => setPatientOnboarded(true)}
                    className="px-6 py-3 bg-gradient-to-r from-[#59C749] to-[#59C749] hover:from-[#4EBD3E] hover:to-[#4EBD3E] text-[#142618] font-bold rounded-xl shadow-lg transition-all"
                  >
                    {t('kiosk.consentAccept')}
                  </button>
                </div>
              </div>
            )
          ) : patientSubView === 'dashboard' ? (
            <PatientDashboard
              encounterQueue={encounterQueue}
              currentVitals={currentVitals}
              onDescribeIllness={() => {
                setKioskInitialStep(2);
                setPatientSubView('kiosk');
              }}
              onOcrDetection={() => {
                setKioskInitialStep(3);
                setPatientSubView('kiosk');
              }}
              onEndSession={resetPatientSession}
              currentUser={currentUser}
              language={language}
            />
          ) : (!careTrack && !currentUser?.careMode) ? (
            // Walk-up kiosk with no track in the URL and no logged-in patient
            // whose account already carries one — ask once, then lock it into
            // the URL so this exact kiosk always reopens into the same track.
            <div className="max-w-3xl mx-auto px-4 space-y-6 text-center py-8">
              <div>
                <h2 className="font-extrabold text-2xl text-[#142618]">{t('kiosk.selectTrack')}</h2>
                <p className="text-sm text-[#4E6552] mt-1">{t('kiosk.selectTrackHint')}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  onClick={() => navigateTo('/patient/ayurveda', 'patient')}
                  className="p-8 rounded-2xl border-2 border-[#1F7A3D]/30 bg-[#FFFFFF] hover:bg-[#1F7A3D]/10 hover:border-[#1F7A3D] transition-all shadow-xl text-left"
                >
                  <span className="text-3xl block mb-2">🌿</span>
                  <span className="font-extrabold text-lg text-[#1F7A3D] block">{t('kiosk.ayurvedaOpd')}</span>
                  <span className="text-xs text-[#4E6552]">{t('kiosk.ayurvedaDesc')}</span>
                </button>
                <button
                  onClick={() => navigateTo('/patient/allopathy', 'patient')}
                  className="p-8 rounded-2xl border-2 border-[#1D6FA5]/30 bg-[#FFFFFF] hover:bg-[#1D6FA5]/10 hover:border-[#1D6FA5] transition-all shadow-xl text-left"
                >
                  <span className="text-3xl block mb-2">🩺</span>
                  <span className="font-extrabold text-lg text-[#155A87] block">{t('kiosk.allopathyOpd')}</span>
                  <span className="text-xs text-[#4E6552]">{t('kiosk.allopathyDesc')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="max-w-7xl mx-auto px-4 flex justify-between items-center">
                <button
                  onClick={() => setPatientSubView('dashboard')}
                  className="px-4 py-2 bg-[#FFFFFF] border border-[#F7F4E1] text-[#245229] font-bold text-xs rounded-xl hover:bg-[#F7F4E1] transition-all flex items-center gap-1.5"
                >
                  ← Back to Patient Dashboard
                </button>
              </div>
              <KioskIntake
                // Keying on kioskInitialStep alone meant two DIFFERENT patients
                // both starting a fresh intake (kioskInitialStep=1, the normal
                // case) reused the same mounted instance — React only remounts
                // (resetting useState) when the key itself changes, and this key
                // never did between patients. Every internal field with no
                // explicit currentUser-sync effect (chiefComplaint, answers,
                // scannedDoc, signUpForm...) would silently carry over from
                // whoever used this kiosk last into the next patient's session —
                // the concrete failure mode "session data cleared immediately
                // after submission" exists to prevent. Keying on the patient's
                // own identity too forces a real remount on every genuinely new
                // session, submitted or not, while a same-patient re-entry
                // (Describe Illness / OCR Detection from their own dashboard)
                // correctly keeps composing onto the same identity.
                key={`${kioskInitialStep}-${currentUser?.abha_id || 'anon'}`}
                initialStep={kioskInitialStep}
                currentVitals={currentVitals}
                onEncounterSubmit={handleEncounterSubmit}
                language={language}
                isDoctorAvailable={isDoctorAvailable}
                opdSessionNumber={opdSessionNumber}
                currentUser={currentUser}
                careTrack={careTrack || currentUser?.careMode || 'ayush'}
                // New-patient sign-up (inside KioskIntake's own step 1) never
                // propagated the freshly-created identity back up here — it only
                // updated KioskIntake's own local `patient` state and
                // localStorage. currentUser stayed whatever it was before (the
                // demo default, or empty after End Session), so the header and
                // every other currentUser-reading screen kept showing the wrong
                // (or generic) identity for a patient who had just signed up.
                onIdentify={setCurrentUser}
              />
            </div>
          )
        ) : activeRole === 'doctor' ? (
          <DoctorDashboard
            encounterQueue={encounterQueue}
            activeEncounter={activeEncounter}
            setActiveEncounter={setActiveEncounter}
            isDoctorAvailable={isDoctorAvailable}
            setIsDoctorAvailable={setIsDoctorAvailable}
            opdSessionNumber={opdSessionNumber}
            setOpdSessionNumber={setOpdSessionNumber}
            currentUser={staff?.user}
          />
        ) : (
          <AdminDashboard
            encounterQueue={encounterQueue}
            currentVitals={currentVitals}
            isDoctorAvailable={isDoctorAvailable}
            setIsDoctorAvailable={setIsDoctorAvailable}
            opdSessionNumber={opdSessionNumber}
            setOpdSessionNumber={setOpdSessionNumber}
            openHardwareModal={() => setIsHardwareModalOpen(true)}
          />
        )}
      </main>

      {/* Vitals Customizer Modal */}
      <HardwareSimulator
        isOpen={isHardwareModalOpen}
        onClose={() => setIsHardwareModalOpen(false)}
        connectionState={connectionState}
        activeSource={activeSource}
        currentVitals={currentVitals}
      />
    </div>
    )}
  </>
  );
}
