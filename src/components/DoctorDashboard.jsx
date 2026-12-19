import React, { useState, useEffect } from 'react';
import {
  Stethoscope, AlertTriangle, CheckCircle2, User, Heart,
  Activity, Clock, ChevronRight, FileText, Download, ShieldCheck, Search,
  Sparkles, Pill, AlertCircle, ShieldAlert, FileSearch, ArrowRight, Printer, Filter, UserX, Power, GitCompare, Eye, Loader2, Wand2
} from 'lucide-react';
import { ocrEngine } from '../services/ocrEngine';
import { staffFetch } from '../services/api';

export default function DoctorDashboard({ 
  encounterQueue = [], 
  activeEncounter, 
  setActiveEncounter,
  isDoctorAvailable = true,
  setIsDoctorAvailable,
  opdSessionNumber = 1,
  setOpdSessionNumber,
  currentUser
}) {
  const [showDocOcrText, setShowDocOcrText] = useState(false);
  const [doctorNotes, setDoctorNotes] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [signedOffMap, setSignedOffMap] = useState({});
  const [queueFilter, setQueueFilter] = useState('all'); // 'all' | 'active' | 'signed_off'
  
  // Doctor Department Specialty ('ayush' | 'allopathy')
  const defaultSpecialty = currentUser?.specialty || (currentUser?.role?.toLowerCase().includes('ayush') ? 'ayush' : 'allopathy');
  const [deptFilter, setDeptFilter] = useState(defaultSpecialty);

  // Sync deptFilter if logged-in doctor changes
  useEffect(() => {
    if (currentUser?.specialty) {
      setDeptFilter(currentUser.specialty);
    }
  }, [currentUser]);

  // Deduplicate & Department-Filter Queue:
  // 1. Suppress redundant routine checkups if an actual case card exists
  // 2. Separate AYUSH Ayurvedic doctor queue from Allopathic doctor queue based on deptFilter
  const deptFilteredQueue = encounterQueue.filter(enc => {
    if (deptFilter === 'ayush') {
      return enc.careMode === 'ayush' || enc.symptomCategory?.toLowerCase().includes('ayush');
    }
    if (deptFilter === 'allopathy') {
      return enc.careMode === 'allopathy' || !enc.careMode || !enc.symptomCategory?.toLowerCase().includes('ayush');
    }
    return true; // 'all'
  });

  const deduplicatedQueue = deptFilteredQueue.filter((enc, index, self) => {
    const samePatientEncounters = self.filter(
      e => (e.patient?.abha_id && e.patient?.abha_id === enc.patient?.abha_id) ||
           (e.patient?.full_name && e.patient?.full_name === enc.patient?.full_name)
    );
    if (samePatientEncounters.length > 1) {
      const hasActualCase = samePatientEncounters.some(
        e => e.symptomCategory && 
             !e.symptomCategory.toLowerCase().includes('routine') && 
             e.symptomCategory !== 'Intake'
      );
      const isRoutine = enc.symptomCategory && 
                        (enc.symptomCategory.toLowerCase().includes('routine') || enc.symptomCategory === 'Intake');
      if (hasActualCase && isRoutine) {
        return false;
      }
    }
    return true;
  });

  // Calculate Session Metrics
  const signedOffCount = deduplicatedQueue.filter(e => e.status === 'COMPLETED_SIGNED_OFF' || signedOffMap[e.id]?.isSignedOff).length;
  const waitingCount = deduplicatedQueue.filter(e => e.status !== 'COMPLETED_SIGNED_OFF' && !signedOffMap[e.id]?.isSignedOff).length;
  const redFlagCount = deduplicatedQueue.filter(e => e.triage?.isRedFlag && e.status !== 'COMPLETED_SIGNED_OFF').length;

  // Filter Queue based on Tab Selection
  const filteredQueue = deduplicatedQueue.filter(enc => {
    const isSigned = enc.status === 'COMPLETED_SIGNED_OFF' || signedOffMap[enc.id]?.isSignedOff;
    if (queueFilter === 'active') return !isSigned;
    if (queueFilter === 'signed_off') return isSigned;
    return true; // 'all'
  });

  useEffect(() => {
    if (!activeEncounter && filteredQueue.length > 0) {
      setActiveEncounter(filteredQueue[0]);
    }
  }, [activeEncounter, filteredQueue, setActiveEncounter]);

  const selected = activeEncounter || filteredQueue[0];

  // Toggle Doctor Availability & Count Session
  const toggleDoctorAvailability = () => {
    if (isDoctorAvailable) {
      if (setIsDoctorAvailable) setIsDoctorAvailable(false);
      alert(`Doctor status set to NOT AVAILABLE. OPD Session #${opdSessionNumber} paused.`);
    } else {
      if (setIsDoctorAvailable) setIsDoctorAvailable(true);
      if (setOpdSessionNumber) setOpdSessionNumber(prev => prev + 1);
      alert(`Doctor is now AVAILABLE! Resume OPD Session #${opdSessionNumber + 1}.`);
    }
  };

  // Doctor Sign-Off Handler
  const handleSaveAndSignOff = async () => {
    if (!selected) return;

    try {
      const res = await staffFetch(`/api/mongo/encounters/${selected.id}/approve`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor_notes: doctorNotes })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      alert(`Sign-off was not saved (${err.message}). Log in again and retry.`);
      return;
    }

    selected.status = 'COMPLETED_SIGNED_OFF';
    setSignedOffMap(prev => ({
      ...prev,
      [selected.id]: {
        isSignedOff: true,
        notes: doctorNotes,
        signedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    }));

    alert(`Encounter ${selected.id} for ${selected.patient?.full_name || 'Patient'} signed off successfully!`);
  };

  // Print/Download Signed Rx PDF Summary
  const downloadSignedRxSummary = () => {
    if (!selected) return;
    const notesToUse = doctorNotes || selected.doctor_notes || signedOffMap[selected.id]?.notes || 'Patient evaluated and cleared for discharge.';

    const pastHistoryStr = (selected.scannedDoc?.pastMedicalHistory || selected.scannedDoc?.diagnoses || []).join(', ') || 'No prior chronic diagnoses';
    const activeMedsStr = (selected.scannedDoc?.medications || []).map(m => `${m.name} ${m.dosage}`).join(', ') || 'None extracted';

    const rxText = `=====================================================
MEDIKIOSK PROTOTYPE - PHYSICIAN SUMMARY
Encounter ID: ${selected.id} | Session #${opdSessionNumber} | Date: ${new Date().toLocaleDateString()}
-----------------------------------------------------
PATIENT DETAILS:
Full Name: ${selected.patient?.full_name || 'Patient'}
ABHA ID: ${selected.patient?.abha_id || 'N/A'}
Age/Gender: ${selected.patient?.age || 'N/A'} Yrs / ${selected.patient?.gender || 'N/A'}
Phone: ${selected.patient?.phone || 'N/A'}

PAST MEDICAL HISTORY & ACTIVE RX (FROM PRESCRIPTION):
Past Diagnoses: ${pastHistoryStr}
Active Medications: ${activeMedsStr}

TODAY'S OPD CHIEF COMPLAINT:
Category: ${selected.symptomCategory || 'Routine Checkup'}
Location: ${selected.answers?.site || 'General'}
Discomfort Feeling: ${selected.answers?.character || 'Routine Evaluation'}
Pain Scale: ${selected.answers?.severity ?? 0}/10

CLINICAL VITALS TELEMETRY:
Temperature: ${selected.vitals?.temperature_c || 37.0}°C
SpO2 Oxygen: ${selected.vitals?.spo2_percent || 98}%
Heart Rate: ${selected.vitals?.heart_rate_bpm || 72} BPM
Triage Risk Score: ${selected.triage?.riskPercentage ?? 0}%

PHYSICIAN CONSULTATION NOTES & DIAGNOSIS:
${notesToUse}

Status: SIGNED OFF BY OPD PHYSICIAN
=====================================================`;

    const blob = new Blob([rxText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Signed_Prescription_${(selected.patient?.full_name || 'Patient').replace(/\s+/g, '_')}_${selected.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const aiHighlights = (selected && selected.patient && selected.vitals) ? ocrEngine.synthesizeExecutiveHighlights(
    selected.patient,
    selected.answers || {},
    selected.vitals || { temperature_c: 37, spo2_percent: 98, heart_rate_bpm: 72 },
    selected.triage || {},
    selected.scannedDoc || {}
  ) : [];

  const isCurrentSignedOff = selected && (selected.status === 'COMPLETED_SIGNED_OFF' || signedOffMap[selected.id]?.isSignedOff);

  // Module C: the card above (aiHighlights) is a fixed threshold engine —
  // real red-flag logic, but not an AI summarizing anything, despite its
  // label. This is the actual spec-named piece: an LLM drafts the
  // standard-format narrative on demand. Prepended into doctorNotes, the
  // same editable field sign-off already uses — never a separate
  // read-only display, so "physician retains full control... a draft to
  // accept, amend, or reject" is true by construction, not by convention.
  const handleGenerateAiSummary = async () => {
    if (!selected) return;
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const res = await staffFetch('/api/ai/summarize-encounter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: selected.patient,
          care_mode: selected.careMode,
          chief_complaint: selected.chief_complaint,
          answers: selected.answers,
          ai_answers: selected.aiAnswers,
          vitals: selected.vitals,
          scanned_doc: selected.scannedDoc,
          triage: selected.triage
        })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Summary generation failed');
      setDoctorNotes(prev => (data.summary + (prev ? `\n\n---\n${prev}` : '')));
    } catch (err) {
      setSummaryError('Local AI is unavailable right now — write notes manually below.');
    } finally {
      setSummaryLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      {/* Top Banner & Session Counters */}
      <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-gradient-to-tr from-[#59C749] to-[#59C749] text-[#142618] font-bold">
            <Stethoscope className="w-6 h-6 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-lg text-[#142618]">Physician Consultation EMR Portal</h2>
              <span className="text-xs text-[#59C749] font-semibold">
                Session #{opdSessionNumber}
              </span>
            </div>
            <p className="text-xs text-[#4E6552]">Pre-formatted AI Clinical Extraction & History Synthesis</p>
          </div>
        </div>

        {/* Doctor Status Toggle & Metric Cards */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            onClick={toggleDoctorAvailability}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold transition-all border ${
              isDoctorAvailable
                ? 'bg-[#1F7A3D]/20 border-[#1F7A3D]/50 text-[#1F7A3D] hover:bg-[#1F7A3D]/30 shadow'
                : 'bg-[#A62139]/20 border-[#A62139]/50 text-[#A62139] hover:bg-[#A62139]/30 shadow animate-pulse'
            }`}
          >
            <Power className="w-4 h-4" />
            {isDoctorAvailable ? '🟢 Doctor Available' : '🔴 Doctor Not Available'}
          </button>

          <div className="px-3 py-1.5 rounded-xl bg-[#1F7A3D]/10 border border-[#1F7A3D]/30">
            <span className="text-[#1F7A3D] block text-[10px] uppercase font-bold">Session Signed Off</span>
            <span className="font-mono font-black text-[#1F7A3D] text-sm">
              {signedOffCount} Patients
            </span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
            <span className="text-[#526857] block text-[10px]">Active Waiting</span>
            <span className="font-bold text-[#1D2E20] text-sm">{waitingCount} Patients</span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-[#A62139]/10 border border-[#A62139]/30">
            <span className="text-[#A62139] block text-[10px]">Red Flags</span>
            <span className="font-bold text-[#A62139] text-sm">{redFlagCount} Critical</span>
          </div>
        </div>
      </div>

      {/* Doctor Not Available Banner Alert */}
      {!isDoctorAvailable && (
        <div className="p-4 rounded-2xl bg-[#A62139]/10 border-2 border-[#A62139]/40 text-[#A62139] flex items-center justify-between shadow-xl">
          <div className="flex items-center gap-3">
            <UserX className="w-6 h-6 text-[#A62139] shrink-0" />
            <div>
              <h3 className="font-extrabold text-[#A62139] text-base">OPD SESSION PAUSED: DOCTOR NOT AVAILABLE</h3>
              <p className="text-xs text-[#A62139]/90 mt-0.5">
                Doctor is currently on break or emergency call. New OPD intake sessions are paused.
              </p>
            </div>
          </div>
          <button
            onClick={toggleDoctorAvailability}
            className="px-4 py-2 bg-[#1F7A3D] text-white font-bold rounded-xl text-xs hover:brightness-110 shadow"
          >
            Resume OPD Session #{opdSessionNumber + 1}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Patient OPD Queue List (4 Cols) */}
        <div className="lg:col-span-4 bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-4 space-y-4 shadow-xl h-fit">
          {/* OPD Department Queue Filter Tabs (AYUSH vs Allopathy) */}
          <div className="p-1.5 bg-[#FFFDF1] rounded-xl border border-[#F7F4E1] flex items-center gap-1 text-[11px]">
            <button
              onClick={() => setDeptFilter('ayush')}
              className={`flex-1 py-1.5 rounded-lg font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                // A solid dark-green fill paired with dark ink text was low-contrast
                // (both dark). White reads correctly against a saturated solid fill.
                deptFilter === 'ayush' ? 'bg-[#1F7A3D] text-white shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
              }`}
            >
              🌿 Ayurveda Queue
            </button>
            <button
              onClick={() => setDeptFilter('allopathy')}
              className={`flex-1 py-1.5 rounded-lg font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                // Distinct blue, not another green — same specialty-distinction fix
                // as the Header badge, so AYUSH vs Allopathy stays a hue difference
                // at a glance, not two shades of the same color.
                deptFilter === 'allopathy' ? 'bg-[#1D6FA5] text-white shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
              }`}
            >
              🩺 Allopathy Queue
            </button>
            <button
              onClick={() => setDeptFilter('all')}
              className={`px-2 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                deptFilter === 'all' ? 'bg-[#F7F4E1] text-[#142618] shadow' : 'text-[#526857] hover:text-[#33473A]'
              }`}
            >
              All
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
            <h3 className="font-bold text-sm text-[#1D2E20] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#245229]" /> {deptFilter === 'ayush' ? '🌿 Ayurveda OPD Queue' : deptFilter === 'allopathy' ? '🩺 Allopathy OPD Queue' : 'OPD Live Queue'}
            </h3>

            <div className="flex items-center p-1 bg-[#FFFDF1] rounded-lg border border-[#F7F4E1] text-[10px]">
              <button
                onClick={() => setQueueFilter('all')}
                className={`px-2 py-1 rounded font-bold transition-all ${
                  queueFilter === 'all' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552]'
                }`}
              >
                All ({encounterQueue.length})
              </button>
              <button
                onClick={() => setQueueFilter('active')}
                className={`px-2 py-1 rounded font-bold transition-all ${
                  queueFilter === 'active' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552]'
                }`}
              >
                Waiting ({waitingCount})
              </button>
              <button
                onClick={() => setQueueFilter('signed_off')}
                className={`px-2 py-1 rounded font-bold transition-all ${
                  queueFilter === 'signed_off' ? 'bg-[#1F7A3D] text-white shadow' : 'text-[#4E6552]'
                }`}
              >
                Signed Off ({signedOffCount})
              </button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[75vh] overflow-y-auto pr-1">
            {filteredQueue.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#245229]/50 mx-auto" />
                <p className="text-xs text-[#33473A] font-bold">No patients in OPD queue yet.</p>
                <p className="text-[11px] text-[#526857] italic">
                  Register new patients at the Kiosk to populate live OPD queue.
                </p>
              </div>
            ) : (
              filteredQueue.map((enc) => {
                const isSigned = enc.status === 'COMPLETED_SIGNED_OFF' || signedOffMap[enc.id]?.isSignedOff;
                return (
                  <button
                    key={enc.id}
                    onClick={() => setActiveEncounter(enc)}
                    className={`w-full p-3.5 rounded-xl border text-left transition-all ${
                      selected?.id === enc.id
                        ? isSigned
                          ? 'bg-[#1F7A3D]/20 border-[#1F7A3D] shadow-lg shadow-[#1F7A3D]/10'
                          : enc.triage?.isRedFlag
                          ? 'bg-[#A62139]/20 border-[#A62139]/60 shadow-lg shadow-[#A62139]/10'
                          : 'bg-[#59C749]/20 border-[#4EBD3E] shadow-lg shadow-[#59C749]/10'
                        : isSigned
                        ? 'bg-[#1F7A3D]/10 border-[#1F7A3D]/30'
                        : enc.triage?.isRedFlag
                        ? 'bg-[#A62139]/10 border-[#A62139]/30 hover:bg-[#A62139]/20'
                        : 'bg-[#FFFDF1]/60 border-[#F7F4E1] hover:border-[#EFEAD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs text-[#142618] flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#4E6552]" /> {enc.patient?.full_name || 'Patient'}
                      </span>
                      <span className="text-[10px] text-[#4E6552] font-mono">{enc.timestamp}</span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#4E6552] mt-1">
                      <span>{enc.symptomCategory || 'Routine OPD'}</span>
                      {isSigned ? (
                        <span className="text-xs text-[#1F7A3D] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Signed Off
                        </span>
                      ) : enc.triage?.isRedFlag ? (
                        <span className="text-xs text-[#A62139] font-bold">
                          {enc.triage?.riskPercentage ? `${enc.triage.riskPercentage}% Red Flag` : 'Red Flag'}
                        </span>
                      ) : (
                        <span className="text-xs text-[#59C749] font-medium">
                          {enc.triage?.riskPercentage ? `${enc.triage.riskPercentage}% Routine` : 'Routine'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Detailed AI Extracted Summary & Record (8 Cols) */}
        <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 shadow-xl space-y-6">
          {selected && selected.patient ? (
            <>
              {/* Patient Header & Priority Status */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F7F4E1] pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#F7F4E1] border border-[#EFEAD5] flex items-center justify-center font-bold text-[#1D2E20] text-lg">
                    {(selected.patient?.full_name || 'P').charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-lg text-[#142618]">{selected.patient?.full_name || 'Patient Name'}</h3>
                      <span className="text-xs text-[#4E6552]">
                        {selected.patient?.gender || 'Gender not given'}, {selected.patient?.age ? `${selected.patient.age} Yrs` : 'age not given'}
                      </span>
                    </div>
                    <p className="text-xs text-[#4E6552] font-mono">ABHA: {selected.patient?.abha_id || 'Not linked'} | Encounter: {selected.id}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowDocOcrText(!showDocOcrText)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1D2E20] text-xs font-semibold rounded-lg transition-colors border border-[#EFEAD5]"
                  >
                    <Eye className="w-4 h-4 text-[#245229]" />
                    {showDocOcrText ? 'Hide Document Text' : 'View Prescription Text'}
                  </button>
                </div>
              </div>

              {/* Signed Off Status Banner if Completed */}
              {isCurrentSignedOff && (
                <div className="p-4 rounded-2xl bg-[#1F7A3D]/10 border border-[#1F7A3D]/40 text-[#1F7A3D] flex items-center justify-between text-xs shadow-lg">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#1F7A3D] shrink-0" />
                    <div>
                      <span className="font-bold text-[#142618] text-sm block">Clinical Encounter Signed Off & Discharged</span>
                      <span className="text-[#4E6552]">Session #{opdSessionNumber} • Saved in MongoDB</span>
                    </div>
                  </div>
                  <button
                    onClick={downloadSignedRxSummary}
                    className="px-3.5 py-2 bg-[#1F7A3D] text-white font-bold rounded-xl flex items-center gap-1.5 hover:brightness-110 shadow"
                  >
                    <Printer className="w-4 h-4" /> Download Signed Rx Summary
                  </button>
                </div>
              )}

              {/* PAST MEDICAL HISTORY VS TODAY'S OPD COMPLAINT COMPARISON CARD */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] border border-[#59C749]/30 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
                      <GitCompare className="w-4 h-4" />
                    </span>
                    <h4 className="font-extrabold text-sm text-[#142618] tracking-tight">
                      AI History Synthesis: Prescription History vs Today's OPD Problem
                    </h4>
                  </div>
                  <span className="text-xs text-[#245229] font-semibold">
                    Comparative Synthesis
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Past History from Prescription */}
                  <div className="p-3.5 rounded-xl bg-[#FFFFFF]/80 border border-[#F7F4E1] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#245229] uppercase tracking-wider text-[10px]">
                        1. Past History & Active Rx (From Prescription)
                      </span>
                      <FileText className="w-3.5 h-3.5 text-[#245229]" />
                    </div>

                    <div>
                      <span className="text-[#526857] block text-[10px]">Document Past Diagnoses:</span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(selected.scannedDoc?.pastMedicalHistory || selected.scannedDoc?.diagnoses || []).length > 0 ? (
                          (selected.scannedDoc?.pastMedicalHistory || selected.scannedDoc?.diagnoses).map((d, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-[#59C749]/10 text-[#1F7A3D] font-bold border border-[#59C749]/30 text-[10px]">
                              {d}
                            </span>
                          ))
                        ) : (
                          <span className="text-[#4E6552] italic">No past chronic condition extracted</span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#F7F4E1]/80">
                      <span className="text-[#526857] block text-[10px]">Extracted Active Medications:</span>
                      <div className="space-y-1 mt-1">
                        {selected.scannedDoc?.medications?.length > 0 ? (
                          selected.scannedDoc.medications.map((m, i) => (
                            <div key={i} className="flex items-center justify-between font-mono text-[11px] bg-[#FFFDF1] px-2 py-1 rounded">
                              <span className="text-[#1D2E20] font-bold">💊 {m.name}</span>
                              <span className="text-[#245229]">{m.dosage} ({m.frequency})</span>
                            </div>
                          ))
                        ) : (
                          <span className="text-[#4E6552] italic">No prescription meds extracted</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Today's OPD Problem from Kiosk */}
                  <div className="p-3.5 rounded-xl bg-[#FFFFFF]/80 border border-[#F7F4E1] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#245229] uppercase tracking-wider text-[10px]">
                        2. Today's Chief Complaint (Kiosk Intake)
                      </span>
                      <Activity className="w-3.5 h-3.5 text-[#245229]" />
                    </div>

                    <div className="space-y-1.5 font-mono">
                      <div>
                        <span className="text-[#526857] block text-[10px]">Visit Category:</span>
                        <span className="text-[#142618] font-bold">{selected.symptomCategory || 'General Checkup'}</span>
                      </div>
                      <div>
                        <span className="text-[#526857] block text-[10px]">Symptom Location & Character:</span>
                        <span className="text-[#1D2E20]">{selected.answers?.site || 'General'} • {selected.answers?.character || 'Routine Checkup'}</span>
                      </div>
                      <div>
                        <span className="text-[#526857] block text-[10px]">Pain Rating & SpO2:</span>
                        <span className="text-[#9A6B10] font-bold">{selected.answers?.severity ?? 0}/10 Pain</span> | <span className="text-[#245229] font-bold">SpO2 {selected.vitals?.spo2_percent || 98}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* CLINICAL DECISION TREE DIFFERENTIAL DIAGNOSIS CARD */}
              {selected.decisionTreeEval && (
                <div className="p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] border border-[#A62139]/30 shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="p-1.5 rounded-lg bg-[#A62139]/10 text-[#A62139] border border-[#A62139]/20">
                        <Heart className="w-4 h-4" />
                      </span>
                      <h4 className="font-extrabold text-sm text-[#142618]">
                        Clinical Decision Tree & Differential Diagnosis Probability
                      </h4>
                    </div>
                    <span className="text-xs text-[#A62139] font-semibold">
                      {selected.decisionTreeEval.riskPercentage}% Ischemic Risk
                    </span>
                  </div>

                  <div className="space-y-2">
                    {selected.decisionTreeEval.differentials?.map((diff, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[#FFFFFF] border border-[#F7F4E1] flex items-center justify-between gap-3 text-xs font-mono">
                        <div>
                          <span className="font-bold text-[#1D2E20] block">{diff.name}</span>
                          <span className="text-[10px] text-[#4E6552]">Recommended Action: {diff.action}</span>
                        </div>
                        <div className="text-right">
                          <span className={`font-bold text-sm ${diff.probability >= 50 ? 'text-[#A62139]' : diff.probability >= 25 ? 'text-[#9A6B10]' : 'text-[#245229]'}`}>
                            {diff.probability}%
                          </span>
                          <span className="text-[10px] block text-[#4E6552]">{diff.riskLevel}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {selected.decisionTreeEval.recommendation && (
                    <div className="p-3 rounded-xl bg-[#A62139]/10 border border-[#A62139]/30 text-xs text-[#A62139] font-medium">
                      🩺 <strong>Physician Recommendation:</strong> {selected.decisionTreeEval.recommendation}
                    </div>
                  )}
                </div>
              )}

              {/* RAW PRESCRIPTION OCR TEXT VIEWER */}
              {showDocOcrText && (
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono text-[#245229] font-bold">Scanned Document Raw OCR Stream</span>
                    <span className="text-[10px] text-[#526857]">Source: Uploaded PDF / Camera Snapshot</span>
                  </div>
                  <pre className="p-3 rounded-lg bg-[#FFFFFF] text-[#33473A] font-mono text-[11px] max-h-48 overflow-y-auto border border-[#F7F4E1] whitespace-pre-wrap">
                    {selected.scannedDoc?.rawText || 'No raw text extracted from uploaded file.'}
                  </pre>
                </div>
              )}

              {/* DOCUMENT TIMELINE — Module B: "automatically dates and
                  orders documents into a coherent medical timeline". Only
                  shown once there's genuinely more than one document to
                  order — a single scan (the overwhelming common case) has
                  no timeline to show and stays exactly as it already
                  rendered above, no added clutter. */}
              {(selected.scannedDocs?.length || 0) > 1 && (
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-2.5">
                  <span className="font-mono text-[#245229] font-bold text-xs block">
                    Document Timeline ({selected.scannedDocs.length} documents, oldest first)
                  </span>
                  <div className="space-y-2">
                    {selected.scannedDocs.map((doc, idx) => (
                      <div key={idx} className="flex items-start gap-3 p-2.5 rounded-lg bg-[#FFFFFF] border border-[#F7F4E1] text-xs">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-[#59C749]/15 text-[#1F7A3D] font-bold flex items-center justify-center text-[10px]">
                          {idx + 1}
                        </span>
                        <div className="flex-1">
                          <span className="font-mono text-[#245229] font-bold block">
                            {doc.documentDate || 'Date not found on document'}
                          </span>
                          <span className="text-[#4E6552]">
                            {(doc.medications || []).length > 0
                              ? `${doc.medications.length} medication(s): ${doc.medications.map(m => m.name).join(', ')}`
                              : doc.summary || 'No medications extracted'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* AI EXTRACTED EXECUTIVE HIGHLIGHTS CARD */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] border border-[#59C749]/30 shadow-xl space-y-3">
                <div className="flex items-center justify-between border-b border-[#F7F4E1]/80 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <h4 className="font-extrabold text-sm text-[#142618] tracking-tight">
                      AI Extracted Key Clinical Highlights (5-Second Review)
                    </h4>
                  </div>
                  <span className="text-xs text-[#59C749] font-semibold">
                    Clinical Highlights
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {aiHighlights.map((item, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border flex items-start gap-3 text-xs ${
                        item.type === 'CRITICAL'
                          ? 'bg-[#A62139]/10 border-[#A62139]/40 text-[#A62139]'
                          : item.type === 'WARNING' || item.type === 'ALERT'
                          ? 'bg-[#9A6B10]/10 border-[#9A6B10]/40 text-[#9A6B10]'
                          : 'bg-[#FFFFFF]/60 border-[#F7F4E1] text-[#33473A]'
                      }`}
                    >
                      <div className="mt-0.5">
                        {item.type === 'CRITICAL' && <ShieldAlert className="w-4 h-4 text-[#A62139]" />}
                        {item.type === 'WARNING' && <AlertTriangle className="w-4 h-4 text-[#9A6B10]" />}
                        {item.type === 'ALERT' && <AlertCircle className="w-4 h-4 text-[#9A6B10]" />}
                        {item.type === 'NORMAL' && <CheckCircle2 className="w-4 h-4 text-[#1F7A3D]" />}
                      </div>
                      <div className="flex-1">
                        <span className="font-bold block">{item.title}</span>
                        <span className="text-[11px] opacity-90">{item.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Vitals Summary Card */}
              <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
                <h4 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider mb-3">
                  Captured Vital Signs (Peripheral Hardware Sync)
                </h4>
                <div className="grid grid-cols-3 gap-3 font-mono text-center">
                  <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#F7F4E1]">
                    <span className="text-[10px] text-[#526857] block">Temperature</span>
                    <span className={`font-bold text-sm ${(selected.vitals?.temperature_c || 37.0) >= 38.5 ? 'text-[#A62139]' : 'text-[#9A6B10]'}`}>
                      {selected.vitals?.temperature_c || 37.0}°C
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#F7F4E1]">
                    <span className="text-[10px] text-[#526857] block">Oxygen (SpO2)</span>
                    <span className={`font-bold text-sm ${(selected.vitals?.spo2_percent || 98) < 92 ? 'text-[#A62139]' : 'text-[#245229]'}`}>
                      {selected.vitals?.spo2_percent || 98}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#F7F4E1]">
                    <span className="text-[10px] text-[#526857] block">Heart Rate</span>
                    <span className="font-bold text-sm text-[#A62139]">
                      {selected.vitals?.heart_rate_bpm || 72} BPM
                    </span>
                  </div>
                </div>
              </div>

              {/* Doctor Assessment Action Form */}
              <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block">
                    Physician Assessment & Rx Notes
                  </label>
                  <button
                    onClick={handleGenerateAiSummary}
                    disabled={summaryLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#59C749]/10 hover:bg-[#59C749]/20 border border-[#59C749]/30 text-[#1F7A3D] text-[11px] font-bold rounded-lg transition-all disabled:opacity-60"
                  >
                    {summaryLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    {summaryLoading ? 'Drafting...' : 'Draft AI Summary'}
                  </button>
                </div>
                {summaryError && <p className="text-[11px] text-[#9A6B10]">{summaryError}</p>}
                <textarea
                  value={doctorNotes}
                  onChange={(e) => setDoctorNotes(e.target.value)}
                  placeholder="Enter physician clinical observations, final diagnosis, or Rx prescription... or click 'Draft AI Summary' to start from a structured intake draft."
                  className="w-full bg-[#FFFFFF] border border-[#F7F4E1] rounded-xl p-3 text-xs text-[#142618] focus:outline-none focus:border-[#59C749] h-20"
                />
                <div className="flex justify-end gap-3">
                  <button
                    onClick={handleSaveAndSignOff}
                    className="px-6 py-2.5 bg-gradient-to-r from-[#59C749] to-[#1F7A3D] text-[#142618] font-bold text-xs rounded-xl shadow-lg hover:brightness-110 transition-all flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Save & Sign Off Encounter
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-[#526857] space-y-2">
              <Stethoscope className="w-10 h-10 text-[#245229]/40 mx-auto" />
              <p className="text-sm font-bold text-[#33473A]">No Patient Selected in OPD Queue</p>
              <p className="text-xs text-[#526857]">Select a patient from the left queue or register new patients at the Kiosk.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
