import React, { useState } from 'react';
import {
  User, ShieldCheck, Activity, Heart, Thermometer, FileText, Download,
  PlusCircle, Calendar, CheckCircle2, Clock, Pill, Stethoscope, ChevronRight, Sparkles, Printer, ScanLine, FileSearch, LogOut
} from 'lucide-react';

export default function PatientDashboard({
  encounterQueue = [],
  onDescribeIllness,
  onOcrDetection,
  onEndSession,
  currentVitals,
  language = 'hi',
  currentUser
}) {
  const [selectedEncounter, setSelectedEncounter] = useState(encounterQueue[0] || null);

  // Mayank's branch forked before Palak's refactor and kept the OLD pattern: an
  // inline decision-tree modal rendered directly here, with its own "Describe
  // Illness" toggle. That refactor already moved the tree behind onDescribeIllness
  // into KioskIntake, where it now sits as the AI-question flow's fallback — so his
  // showTreeModal/handleCompleteTreeAssessment block is a second, competing entry
  // point to the same feature, not additional functionality. Dropped here.
  //
  // What IS real, missing functionality from his side: the AYUSH-vs-allopathy
  // category tab labels (Jwara, Annavaha Srotas, Pranavaha Srotas, ...) for
  // selecting which tree to run. The current fallback tree in KioskIntake has no
  // category switcher at all — ported his label set there instead of here.

  // Care Mode State (AYUSH vs Allopathy) — used for AYUSH-aware PHR record text below.
  const [careMode, setCareMode] = useState(currentUser?.careMode || 'ayush');

  // Default demo patient profile if queue is empty
  const patientProfile = {
    full_name: currentUser?.name || currentUser?.full_name || selectedEncounter?.patient?.full_name || 'Rajesh Verma',
    abha_id: currentUser?.abha_id || selectedEncounter?.patient?.abha_id || '91-8840-2910-4491',
    age: currentUser?.age || selectedEncounter?.patient?.age || 52,
    gender: currentUser?.gender || selectedEncounter?.patient?.gender || 'Male',
    phone: currentUser?.phone || selectedEncounter?.patient?.phone || '+91 98765 43210',
    blood_group: currentUser?.blood_group || selectedEncounter?.patient?.blood_group || 'O+',
    careMode
  };

  const patientEncounters = encounterQueue.filter(
    e => e.patient?.abha_id === patientProfile.abha_id || e.patient?.full_name === patientProfile.full_name
  );

  const activeEnc = selectedEncounter || patientEncounters[0] || encounterQueue[0];

  const downloadPatientRecord = (enc) => {
    if (!enc) return;
    const isAyush = enc.careMode === 'ayush' || careMode === 'ayush';
    const pastHistoryStr = (enc.scannedDoc?.pastMedicalHistory || enc.scannedDoc?.diagnoses || []).join(', ') || 'No past chronic condition documented';
    const surgicalHistoryStr = (enc.scannedDoc?.surgicalHistory || []).join(', ') || 'None documented';
    const medsStr = (enc.scannedDoc?.medications || []).map(m => `${m.name} ${m.dosage}`).join(', ') || 'None';

    const recordText = isAyush ? `=====================================================
ALL INDIA INSTITUTE OF AYURVEDA (AIIA) - AYURVEDA PHR RECORD
-----------------------------------------------------
PATIENT IDENTIFICATION:
Full Name: ${enc.patient?.full_name || patientProfile.full_name}
ABHA ID: ${enc.patient?.abha_id || patientProfile.abha_id}
Age/Gender: ${enc.patient?.age || patientProfile.age} Yrs / ${enc.patient?.gender || patientProfile.gender}
Treatment System: 🌿 Ayurveda OPD

5-STEP AYURVEDIC DIAGNOSTIC & TREATMENT PROTOCOL:
-----------------------------------------------------
Step 1 [Prakriti Pariksha]: Tridosha Body Constitution Assessment
Step 2 [Agni & Koshtha]: Digestive Fire & Bowel Elimination Evaluation
Step 3 [Nadi & Vikriti]: Pulse Examination & Dhatu/Srotas Pathology
Step 4 [Ahara-Vihara]: Sattvic Diet, Sleep Cycle & Dinacharya Routine
Step 5 [Chikitsa & Panchakarma]: Deepana-Pachana, Shamana & Shodhana Plan

AYURVEDIC ENCOUNTER SUMMARY:
Encounter ID: ${enc.id}
Visit Date/Time: ${enc.timestamp || new Date().toLocaleString()}
Visit Category: ${enc.symptomCategory || 'Ayurveda Wellness & Chikitsa'}
Assigned Physician: Vaidya Suresh Sharma, BAMS, MD (Ayurveda)

NADI & TELEMETRY PARAMETERS:
Nadi Spandana (Pulse): ${enc.vitals?.heart_rate_bpm || currentVitals.heart_rate_bpm} BPM (Vata-Pitta Sarpa Gati)
Prana Vayu (SpO2): ${enc.vitals?.spo2_percent || currentVitals.spo2_percent}%
Deha Tapamana (Temp): ${enc.vitals?.temperature_c || currentVitals.temperature_c}°C

AYURVEDIC DIAGNOSES & HERBAL FORMULATIONS:
Diagnoses: ${pastHistoryStr}
Surgical/Procedure History: ${surgicalHistoryStr}
Prescribed Formulations: ${medsStr}

VAIDYA CONSULTATION & PATHYA-APATHYA ADVICE:
${enc.doctor_notes || 'Patient evaluated following 5-Step Ayurveda Protocol. Prescribed Deepana-Pachana, Shamana herbal formulations & Sattvic Ahara.'}

Status: ${enc.status === 'COMPLETED_SIGNED_OFF' ? 'OFFICIALLY SIGNED OFF BY VAIDYA DOCTOR' : 'IN AYURVEDA OPD QUEUE'}
=====================================================` : `=====================================================
AIIA GOVERNMENT HOSPITAL - PATIENT PERSONAL HEALTH RECORD (PHR)
-----------------------------------------------------
PATIENT IDENTIFICATION:
Full Name: ${enc.patient?.full_name || patientProfile.full_name}
ABHA ID: ${enc.patient?.abha_id || patientProfile.abha_id}
Age/Gender: ${enc.patient?.age || patientProfile.age} Yrs / ${enc.patient?.gender || patientProfile.gender}
Blood Group: ${patientProfile.blood_group || 'O+'}

ENCOUNTER SUMMARY:
Encounter ID: ${enc.id}
Date/Time: ${enc.timestamp || new Date().toLocaleString()}
Visit Category: ${enc.symptomCategory || 'Routine Checkup'}
Care Mode: ${enc.careMode || 'Allopathy'}

VITAL TELEMETRY PARAMETERS:
Body Temperature: ${enc.vitals?.temperature_c || currentVitals.temperature_c}°C
Oxygen Saturation (SpO2): ${enc.vitals?.spo2_percent || currentVitals.spo2_percent}%
Heart Rate: ${enc.vitals?.heart_rate_bpm || currentVitals.heart_rate_bpm} BPM

PAST MEDICAL HISTORY & ACTIVE RX:
Diagnoses: ${pastHistoryStr}
Surgical/Procedure History: ${surgicalHistoryStr}
Extracted Medications: ${medsStr}

PHYSICIAN CONSULTATION NOTES:
${enc.doctor_notes || 'Patient evaluated and cleared by OPD physician.'}

Status: ${enc.status === 'COMPLETED_SIGNED_OFF' ? 'OFFICIALLY SIGNED OFF BY DOCTOR' : 'IN OPD QUEUE'}
=====================================================`;

    const blob = new Blob([recordText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PHR_Record_${(enc.patient?.full_name || 'Patient').replace(/\s+/g, '_')}_${enc.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      {/* Top Banner & Quick Actions */}
      <div className="bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#59C749] to-[#59C749] flex items-center justify-center font-black text-[#142618] text-2xl shadow-lg shadow-[#59C749]/20">
            {patientProfile.full_name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-xl text-[#142618]">{patientProfile.full_name}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#1F7A3D]/10 border border-[#1F7A3D]/30 text-[#1F7A3D] font-mono text-xs font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> ABDM VERIFIED
              </span>
            </div>
            <p className="text-xs text-[#4E6552] font-mono mt-0.5">
              ABHA ID: {patientProfile.abha_id} • {patientProfile.gender}, {patientProfile.age} Yrs • Phone: {patientProfile.phone}
            </p>
            {/* Dynamic Treatment System Indicator Badge & Switcher */}
            <div className="mt-2 flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border shadow ${
                careMode === 'ayush'
                  ? 'bg-[#1F7A3D]/20 text-[#1F7A3D] border-[#1F7A3D]/40'
                  : 'bg-[#59C749]/20 text-[#1F7A3D] border-[#59C749]/40'
              }`}>
                {careMode === 'ayush' ? '🌿 Ayurveda OPD Mode' : '🩺 Allopathic OPD Mode'}
              </span>
              <button
                onClick={() => {
                  const nextMode = careMode === 'ayush' ? 'allopathy' : 'ayush';
                  setCareMode(nextMode);
                  if (nextMode === 'ayush') setTreeCategory('ayush_wellness');
                }}
                className="text-[11px] font-bold text-[#4E6552] hover:text-[#1F7A3D] underline underline-offset-2 cursor-pointer transition-colors"
              >
                Switch to {careMode === 'ayush' ? '🩺 Allopathy' : '🌿 Ayurveda'}
              </button>
            </div>
          </div>
        </div>

        {/* 2 Side-by-Side Action Buttons: AI clinical intake & OCR detection */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onDescribeIllness}
            className="px-5 py-2.5 rounded-xl font-extrabold text-xs shadow-lg transition-all flex items-center gap-2 bg-gradient-to-r from-[#59C749] to-[#59C749] text-[#142618] hover:scale-105"
          >
            <FileText className="w-4 h-4" /> Start Clinical Intake
          </button>

          {/* Prescription OCR is an Allopathy-only station — an Ayurveda intake
              is built from the Dashavidha Pariksha, not a scanned allopathic
              prescription — so this shortcut into the scanner is hidden in
              Ayurveda mode rather than bouncing the patient straight back out. */}
          {careMode !== 'ayush' && (
            <button
              onClick={onOcrDetection}
              className="px-5 py-2.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1F7A3D] border border-[#59C749]/40 font-extrabold text-xs rounded-xl shadow-lg hover:scale-105 transition-all flex items-center gap-2"
            >
              <ScanLine className="w-4 h-4 text-[#245229]" /> OCR Detection
            </button>
          )}

          {/* Deliberate session-end action (Module D: "temporary session
              data is cleared immediately after submission") — a shared
              kiosk shouldn't carry one patient's name, ABHA ID and answers
              forward to whoever approaches it next. Confirms first since
              this discards the current view; the underlying encounter
              record is already safely submitted and in the doctor's queue
              regardless of what happens here. */}
          {onEndSession && (
            <button
              onClick={() => { if (window.confirm('End this session? The kiosk will return to the language screen for the next patient.')) onEndSession(); }}
              className="px-5 py-2.5 bg-[#FFFFFF] hover:bg-[#F7F4E1] text-[#526857] border border-[#F7F4E1] font-bold text-xs rounded-xl transition-all flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Done — End Session
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: My ABHA Digital Health Card & Vitals History (4 Cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* ABHA Digital Health Card */}
          <div className={`p-5 rounded-2xl bg-gradient-to-br from-[#FFFFFF] via-[#FFFDF1] to-[#FFFFFF] border shadow-xl space-y-4 ${
            careMode === 'ayush' ? 'border-[#1F7A3D]/30' : 'border-[#59C749]/30'
          }`}>
            <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
              <span className={`text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                careMode === 'ayush' ? 'text-[#1F7A3D]' : 'text-[#245229]'
              }`}>
                <ShieldCheck className="w-4 h-4" /> {careMode === 'ayush' ? 'Ayurveda Health Card (AIIA)' : 'Ayushman Bharat Health Card'}
              </span>
              <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                careMode === 'ayush' ? 'bg-[#1F7A3D]/10 text-[#1F7A3D]' : 'bg-[#59C749]/10 text-[#1F7A3D]'
              }`}>
                {careMode === 'ayush' ? 'Ayurveda PHR' : 'ABDM PHR'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[#526857]">Full Name:</span>
                <span className="text-[#142618] font-bold">{patientProfile.full_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526857]">ABHA Number:</span>
                <span className={careMode === 'ayush' ? 'text-[#1F7A3D] font-bold' : 'text-[#1F7A3D] font-bold'}>{patientProfile.abha_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526857]">Age / Gender:</span>
                <span className="text-[#1D2E20]">{patientProfile.age} Yrs / {patientProfile.gender}</span>
              </div>
              {careMode === 'ayush' ? (
                <div className="flex justify-between border-t border-[#F7F4E1]/80 pt-2">
                  <span className="text-[#526857]">Prakriti / Tridosha:</span>
                  <span className="text-[#1F7A3D] font-bold">Vata-Pitta Pradhana</span>
                </div>
              ) : (
                <div className="flex justify-between">
                  <span className="text-[#526857]">Blood Group:</span>
                  <span className="text-[#A62139] font-bold">{patientProfile.blood_group}</span>
                </div>
              )}
            </div>
          </div>

          {/* Current Live Vitals / Nadi Telemetry */}
          <div className="p-5 rounded-2xl bg-[#FFFFFF] border border-[#F7F4E1] shadow-xl space-y-3">
            <h3 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider flex items-center gap-2">
              <Activity className={`w-4 h-4 ${careMode === 'ayush' ? 'text-[#1F7A3D]' : 'text-[#245229]'}`} />
              {careMode === 'ayush' ? '🌿 Nadi Pariksha & Sensor Telemetry' : 'Current Kiosk Sensor Vitals'}
            </h3>
            <div className="grid grid-cols-3 gap-2.5 font-mono text-center text-xs">
              <div className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
                <span className="text-[#526857] block text-[10px]">{careMode === 'ayush' ? 'Tapamana' : 'Temp'}</span>
                <span className="font-bold text-[#9A6B10] text-sm">{currentVitals.temperature_c}°C</span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
                <span className="text-[#526857] block text-[10px]">{careMode === 'ayush' ? 'Prana Vayu' : 'SpO2'}</span>
                <span className="font-bold text-[#245229] text-sm">{currentVitals.spo2_percent}%</span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1]">
                <span className="text-[#526857] block text-[10px]">{careMode === 'ayush' ? 'Nadi Spandana' : 'Heart Rate'}</span>
                <span className="font-bold text-[#1F7A3D] text-sm">{currentVitals.heart_rate_bpm} BPM</span>
              </div>
            </div>
          </div>

          {/* OPD Encounters History Navigation List */}
          <div className="p-5 rounded-2xl bg-[#FFFFFF] border border-[#F7F4E1] shadow-xl space-y-3">
            <h3 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#245229]" /> My OPD Visit Encounters
            </h3>

            <div className="space-y-2">
              {patientEncounters.length === 0 ? (
                <div className="p-4 text-center text-[#526857] text-xs italic">
                  No previous OPD intake encounters recorded yet. Click "Describe Illness" above to register.
                </div>
              ) : (
                patientEncounters.map((enc) => (
                  <button
                    key={enc.id}
                    onClick={() => setSelectedEncounter(enc)}
                    className={`w-full p-3 rounded-xl border text-left transition-all ${
                      activeEnc?.id === enc.id
                        ? 'bg-[#59C749]/20 border-[#4EBD3E] text-[#142618] shadow-md'
                        : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#33473A] hover:border-[#EFEAD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold">{enc.symptomCategory}</span>
                      <span className="text-[10px] text-[#526857] font-mono">{enc.timestamp}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#4E6552]">
                      <span>{enc.answers?.site || 'Routine Evaluation'}</span>
                      {enc.status === 'COMPLETED_SIGNED_OFF' ? (
                        <span className="px-2 py-0.5 rounded bg-[#1F7A3D]/20 text-[#1F7A3D] text-[10px] font-bold">
                          ✅ SIGNED OFF
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[#59C749]/10 text-[#1F7A3D] text-[10px] font-bold">
                          QUEUED
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Detailed Personal Health Record & Prescriptions (8 Cols) */}
        <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-6 shadow-xl space-y-6">
          {activeEnc ? (
            <>
              {/* Encounter Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F7F4E1] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-lg text-[#142618]">{activeEnc.symptomCategory} OPD Visit</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#59C749]/20 text-[#1F7A3D] font-mono text-xs font-bold">
                      {activeEnc.id}
                    </span>
                  </div>
                  <p className="text-xs text-[#4E6552] font-mono mt-0.5">Visit Date: {activeEnc.timestamp} • Care Mode: {activeEnc.careMode}</p>
                </div>

                <button
                  onClick={() => downloadPatientRecord(activeEnc)}
                  className="px-4 py-2 bg-[#59C749]/20 hover:bg-[#59C749]/30 border border-[#59C749]/40 text-[#1F7A3D] text-xs font-bold rounded-xl flex items-center gap-1.5 shadow"
                >
                  <Download className="w-4 h-4" /> Download Health Summary
                </button>
              </div>

              {/* Status Badge */}
              {activeEnc.status === 'COMPLETED_SIGNED_OFF' ? (
                <div className="p-4 rounded-2xl bg-[#1F7A3D]/10 border border-[#1F7A3D]/40 text-[#1F7A3D] flex items-center justify-between text-xs shadow-lg">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#1F7A3D] shrink-0" />
                    <div>
                      <span className="font-bold text-[#142618] text-sm block">Physician Evaluation Signed Off & Discharged</span>
                      <span className="text-[#4E6552]">Doctor Notes Attached • Official Prescription Ready</span>
                    </div>
                  </div>
                  <button
                    onClick={() => downloadPatientRecord(activeEnc)}
                    className="px-3.5 py-2 bg-[#1F7A3D] text-white font-bold rounded-xl flex items-center gap-1.5 shadow"
                  >
                    <Printer className="w-4 h-4" /> Download Prescription
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] flex items-center gap-3 text-xs">
                  <Clock className="w-5 h-5 text-[#245229] shrink-0" />
                  <div>
                    <span className="font-bold text-[#142618] text-sm block">Encounter Submitted to OPD Doctor Queue</span>
                    <span className="text-[#4E6552]">Patient is currently waiting for physician consultation in OPD queue.</span>
                  </div>
                </div>
              )}

              {/* Extracted Past History & Active Medications */}
              <div className="p-5 rounded-2xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-4">
                <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
                  <span className="font-extrabold text-sm text-[#245229] flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Prescription & Past History Entities
                  </span>
                  <span className="text-[10px] font-mono text-[#4E6552]">OCR DIGITIZED</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Past Diagnoses */}
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#F7F4E1] space-y-2">
                    <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">Past Medical Diagnoses</span>
                    <div className="flex flex-wrap gap-1">
                      {(activeEnc.scannedDoc?.pastMedicalHistory || activeEnc.scannedDoc?.diagnoses || []).length > 0 ? (
                        (activeEnc.scannedDoc?.pastMedicalHistory || activeEnc.scannedDoc?.diagnoses).map((d, i) => (
                          <span key={i} className="px-2 py-0.5 rounded bg-[#59C749]/10 text-[#1F7A3D] font-bold border border-[#59C749]/30 text-[10px]">
                            {d}
                          </span>
                        ))
                      ) : (
                        <span className="text-[#526857] italic">No past chronic condition documented</span>
                      )}
                    </div>
                  </div>

                  {/* Prescribed Active Medications */}
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#F7F4E1] space-y-2">
                    <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">Prescribed Active Medications</span>
                    <div className="space-y-1">
                      {activeEnc.scannedDoc?.medications?.length > 0 ? (
                        activeEnc.scannedDoc.medications.map((m, i) => (
                          <div key={i} className="flex items-center justify-between font-mono text-[11px] bg-[#FFFDF1] px-2 py-1 rounded">
                            <span className="text-[#142618] font-bold">💊 {m.name} {m.dosage}</span>
                            <span className="text-[#245229]">{m.frequency}</span>
                          </div>
                        ))
                      ) : (
                        <span className="text-[#526857] italic">No active medications extracted</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Patient Vitals & Symptom Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-2 font-mono">
                  <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">Intake Symptoms</span>
                  <p className="text-[#1D2E20]">Category: <span className="text-[#1F7A3D] font-bold">{activeEnc.symptomCategory}</span></p>
                  <p className="text-[#1D2E20]">Location: <span className="text-[#142618]">{activeEnc.answers?.site || 'General'}</span></p>
                  <p className="text-[#1D2E20]">Discomfort: <span className="text-[#142618]">{activeEnc.answers?.character || 'Routine Evaluation'}</span></p>
                  <p className="text-[#1D2E20]">Pain Scale: <span className="text-[#9A6B10] font-bold">{activeEnc.answers?.severity || 1}/10</span></p>
                </div>

                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-2 font-mono">
                  <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">Telemetry Vital Signs</span>
                  <p className="text-[#1D2E20]">Temperature: <span className="text-[#9A6B10] font-bold">{activeEnc.vitals?.temperature_c || 37.0}°C</span></p>
                  <p className="text-[#1D2E20]">Oxygen (SpO2): <span className="text-[#245229] font-bold">{activeEnc.vitals?.spo2_percent || 98}%</span></p>
                  <p className="text-[#1D2E20]">Heart Rate: <span className="text-[#A62139] font-bold">{activeEnc.vitals?.heart_rate_bpm || 72} BPM</span></p>
                  <p className="text-[#1D2E20]">Triage Risk: <span className="text-[#1F7A3D] font-bold">{activeEnc.triage?.riskPercentage || 15}% ROUTINE</span></p>
                </div>
              </div>

              {/* CLINICAL DECISION TREE DIFFERENTIAL DIAGNOSIS CARD */}
              {activeEnc.decisionTreeEval && (
                <div className="p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] border border-[#59C749]/30 shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="p-1.5 rounded-lg bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
                        <Heart className="w-4 h-4" />
                      </span>
                      <h4 className="font-extrabold text-sm text-[#142618]">
                        Patient Symptom Assessment & Clinical Differential Breakdown
                      </h4>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] font-bold uppercase">
                      {activeEnc.decisionTreeEval.riskPercentage}% Evaluated Risk
                    </span>
                  </div>

                  <div className="space-y-2">
                    {activeEnc.decisionTreeEval.differentials?.map((diff, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[#FFFFFF] border border-[#F7F4E1] flex items-center justify-between gap-3 text-xs font-mono">
                        <div>
                          <span className="font-bold text-[#1D2E20] block">{diff.name}</span>
                          <span className="text-[10px] text-[#4E6552]">Action Recommendation: {diff.action}</span>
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

                  {activeEnc.decisionTreeEval.recommendation && (
                    <div className="p-3 rounded-xl bg-[#59C749]/10 border border-[#59C749]/30 text-xs text-[#1F7A3D] font-medium">
                      🩺 <strong>Clinical Triage Guidance:</strong> {activeEnc.decisionTreeEval.recommendation}
                    </div>
                  )}
                </div>
              )}

              {/* Doctor Consultation Notes */}
              {activeEnc.doctor_notes && (
                <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-2">
                  <span className="text-xs font-bold text-[#245229] uppercase tracking-wider block">Physician Assessment & Consultation Notes</span>
                  <p className="text-xs text-[#1D2E20] leading-relaxed font-mono bg-[#FFFFFF] p-3 rounded-lg border border-[#F7F4E1]">
                    {activeEnc.doctor_notes}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-[#526857] space-y-2">
              <User className="w-10 h-10 text-[#245229]/40 mx-auto" />
              <p className="text-sm font-bold text-[#33473A]">No Patient Encounter Selected</p>
              <p className="text-xs text-[#526857]">Click "Describe Illness (Decision Tree)" above to evaluate your symptoms.</p>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
