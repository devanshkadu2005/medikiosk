import React from 'react';
import { Activity, Stethoscope, Globe, ShieldCheck, Sliders, User, LogOut, Key, Home } from 'lucide-react';

export default function Header({ 
  activeRole, 
  currentUser,
  language, 
  setLanguage, 
  currentVitals,
  openHardwareModal,
  onOpenLogin,
  onNavigate,
  onLogout
}) {
  const languages = [
    { code: 'en', name: 'English' },
    { code: 'hi', name: 'हिन्दी (Hindi)' },
    { code: 'ta', name: 'தமிழ் (Tamil)' },
    { code: 'te', name: 'తెలుగు (Telugu)' },
    { code: 'mr', name: 'मরাठी (Marathi)' },
    { code: 'bn', name: 'বাংলা (Bengali)' }
  ];

  const getRoleBadge = () => {
    if (activeRole === 'login') {
      return (
        <span className="text-xs text-[#4E6552] flex items-center gap-1.5 ml-2 font-medium">
          <Key className="w-3.5 h-3.5 text-[#245229]" /> Portal Sign In
        </span>
      );
    }
    if (activeRole === 'patient') {
      return (
        <span className="flex items-center gap-1.5 px-3 py-1 bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] text-xs font-bold rounded-full">
          <User className="w-3.5 h-3.5" /> {currentUser?.name || currentUser?.full_name ? `Patient: ${currentUser.name || currentUser.full_name}` : 'Patient'}
        </span>
      );
    }
    if (activeRole === 'doctor') {
      const isAyush = currentUser?.specialty === 'ayush' || currentUser?.role?.toLowerCase().includes('ayush');
      // AYUSH and Allopathy need a genuinely different HUE, not just a different
      // shade of the same green — the restyle script folded cyan (Allopathy's
      // original color) into the same brand-accent-green family as teal, which
      // made both badges read as "green" at a glance. Kept AYUSH's forest green
      // and gave Allopathy a distinct blue, preserving the at-a-glance
      // specialty distinction the app already relies on elsewhere.
      return (
        <span className={`flex items-center gap-1.5 px-3 py-1 border text-xs font-bold rounded-full ${
          isAyush ? 'bg-[#1F7A3D]/10 border-[#1F7A3D]/30 text-[#1F7A3D]' : 'bg-[#1D6FA5]/10 border-[#1D6FA5]/30 text-[#155A87]'
        }`}>
          <Stethoscope className="w-3.5 h-3.5" /> {isAyush ? '🌿 Ayurveda Vaidya OPD' : '🩺 Allopathy OPD'}: {currentUser?.name || 'Doctor'}
        </span>
      );
    }
    return (
      <span className="text-xs text-[#33473A] flex items-center gap-1.5 ml-2 font-medium">
        <ShieldCheck className="w-3.5 h-3.5 text-[#6B3FA0]" /> System Admin
      </span>
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FFFFFF]/90 backdrop-blur-md border-b border-[#F7F4E1] text-[#142618] px-4 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
      {/* Brand Identity (Clickable to return to Landing Page) */}
      <div 
        onClick={() => onNavigate ? onNavigate('/') : setActiveRole('landing')}
        className="flex items-center gap-3 cursor-pointer group"
        title="Return to MediKiosk Landing Page"
      >
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#59C749] to-[#4EBD3E] flex items-center justify-center shadow-lg shadow-[#59C749]/20 text-[#142618] font-bold group-hover:scale-105 transition-transform">
          <Activity className="w-6 h-6 stroke-[2.5]" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            {/* The restyle script mapped this gradient's light stops (originally a
                shiny white-on-dark effect) to light cream tones, which is invisible
                on this header's now-light background. Rohan's own wordmark is a
                plain solid dark mark with no gradient — matched that instead. */}
            <h1 className="font-extrabold text-lg tracking-tight text-[#142618] group-hover:text-[#1F7A3D] transition-colors">
              MediKiosk
            </h1>
            {getRoleBadge()}
          </div>
          <p className="text-xs text-[#4E6552] font-medium">AI Clinical Intake & Vitals Platform (Ministry of Ayush / AIIA)</p>
        </div>
      </div>

      {/* Right Controls: Vitals Bar, Language, Vitals Modal, Login / Switch Role Button */}
      <div className="flex items-center gap-3">
        {/* Quick Vitals Readout */}
        <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#FFFDF1]/80 border border-[#F7F4E1] text-xs font-mono">
          <span className="text-[#A62139] flex items-center gap-1">
            ❤️ {currentVitals.heart_rate_bpm} <span className="text-[10px] text-[#526857]">BPM</span>
          </span>
          <span className="text-[#245229] flex items-center gap-1">
            🫁 {currentVitals.spo2_percent}% <span className="text-[10px] text-[#526857]">SpO2</span>
          </span>
          <span className="text-[#9A6B10] flex items-center gap-1">
            🌡️ {currentVitals.temperature_c}°C <span className="text-[10px] text-[#526857]">Temp</span>
          </span>
        </div>

        {/* Vitals Modal Trigger Button */}
        <button
          onClick={openHardwareModal}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] text-xs font-bold rounded-full hover:bg-[#59C749]/20 transition-all cursor-pointer"
          title="Customize Vitals Parameters"
        >
          <Sliders className="w-3.5 h-3.5" />
          Vitals
        </button>

        {/* Language Selector */}
        <div className="flex items-center gap-1.5 bg-[#FFFDF1]/80 border border-[#F7F4E1] rounded-lg px-2.5 py-1 text-xs">
          <Globe className="w-3.5 h-3.5 text-[#245229]" />
          <select
            value={language}
            onChange={(e) => {
              const newLang = e.target.value;
              setLanguage(newLang);
              import('i18next').then(i18nModule => {
                i18nModule.default.changeLanguage(newLang);
              });
            }}
            className="bg-transparent text-[#1D2E20] font-medium focus:outline-none cursor-pointer"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code} className="bg-[#FFFFFF] text-[#1D2E20]">
                {l.name}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation between Doctor OPD and Patient Kiosk */}
        {activeRole === 'patient' && (
          <button
            onClick={() => onNavigate ? onNavigate('/doctor') : setActiveRole('doctor')}
            className="px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1D2E20] text-xs font-semibold rounded-lg border border-[#EFEAD5] flex items-center gap-1.5 transition-colors"
          >
            <Stethoscope className="w-3.5 h-3.5 text-[#59C749]" />
            <span>Doctor OPD Queue</span>
          </button>
        )}

        {activeRole === 'doctor' && (
          <button
            onClick={() => onNavigate ? onNavigate('/patient') : setActiveRole('patient')}
            className="px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1D2E20] text-xs font-semibold rounded-lg border border-[#EFEAD5] flex items-center gap-1.5 transition-colors"
          >
            <User className="w-3.5 h-3.5 text-[#59C749]" />
            <span>Patient Intake</span>
          </button>
        )}

        {onLogout && (
          <button
            onClick={onLogout}
            className="px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1D2E20] text-xs font-semibold rounded-lg border border-[#EFEAD5] transition-colors"
          >
            Log out
          </button>
        )}

        {/* Return to Portal Home Button */}
        <button
          onClick={() => onNavigate ? onNavigate('/') : setActiveRole('landing')}
          className="px-3 py-1.5 bg-[#59C749]/10 hover:bg-[#59C749]/20 text-[#59C749] text-xs font-semibold rounded-lg border border-[#59C749]/30 flex items-center gap-1.5 transition-colors"
          title="Return to Landing Page"
        >
          <Home className="w-3.5 h-3.5" />
          <span>Portal Home</span>
        </button>
      </div>
    </header>
  );
}
