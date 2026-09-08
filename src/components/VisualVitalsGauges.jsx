import React from 'react';
import { Heart, Activity, Thermometer, ShieldAlert, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { clinicalEngine } from '../services/clinicalEngine';

export default function VisualVitalsGauges({ vitals, answers = {}, activeSource }) {
  const { temperature_c, heart_rate_bpm, spo2_percent } = vitals;

  // Evaluate Triage with Quantitative Risk Percentage Score
  const triage = clinicalEngine.evaluateTriage(answers, vitals);
  const { riskPercentage, isRedFlag, priority, redFlags } = triage;

  const isFever = temperature_c >= 38.0;
  const isHypoxia = spo2_percent < 90;
  const isTachycardia = heart_rate_bpm > 120;

  return (
    <div className="bg-[#FFFDF1] border border-[#F7F4E1] rounded-2xl p-5 shadow-2xl space-y-4">
      {/* Header & Risk Score Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F7F4E1] pb-3">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
            <Activity className="w-5 h-5" />
          </span>
          <div>
            <h4 className="font-bold text-sm text-[#142618]">Pictorial Telemetry & Triage Risk Index</h4>
            <p className="text-xs text-[#4E6552]">Live stream connected via {activeSource || 'Peripheral Sensors'}</p>
          </div>
        </div>

        {/* Quantitative Triage Risk Index Pill */}
        <div className={`flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl border text-xs font-mono font-bold ${
          riskPercentage >= 60
            ? 'bg-[#A62139]/20 border-[#A62139]/60 text-[#A62139] shadow-lg shadow-[#A62139]/20 animate-pulse'
            : riskPercentage >= 30
            ? 'bg-[#9A6B10]/20 border-[#9A6B10]/60 text-[#9A6B10]'
            : 'bg-[#1F7A3D]/10 border-[#1F7A3D]/30 text-[#1F7A3D]'
        }`}>
          <span>TRIAGE RISK INDEX:</span>
          <span className="text-sm font-extrabold">{riskPercentage}%</span>
          <span>
            {riskPercentage >= 60 ? '🚨 HIGH RED FLAG' : riskPercentage >= 30 ? '🟡 MODERATE' : '🟢 ROUTINE'}
          </span>
        </div>
      </div>

      {/* 4 Pictorial Gauges (Including Risk Ring Meter) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Gauge 0: Quantitative Triage Risk Percentage Meter */}
        <div className={`p-4 rounded-xl border transition-all flex items-center justify-between ${
          riskPercentage >= 60
            ? 'bg-[#A62139]/20 border-[#A62139]/60 shadow-[#A62139]/10'
            : riskPercentage >= 30
            ? 'bg-[#9A6B10]/10 border-[#9A6B10]/50'
            : 'bg-[#FFFFFF]/60 border-[#F7F4E1]'
        }`}>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-[#4E6552] font-semibold mb-1">
              <ShieldAlert className="w-4 h-4 text-[#A62139]" /> Clinical Risk Score
            </div>
            <div className={`font-mono text-2xl font-black ${
              riskPercentage >= 60 ? 'text-[#A62139]' : riskPercentage >= 30 ? 'text-[#9A6B10]' : 'text-[#1F7A3D]'
            }`}>
              {riskPercentage}%
            </div>
            <span className="text-[10px] text-[#4E6552] block font-mono mt-0.5">
              {riskPercentage >= 60 ? '⚠️ EMERGENCY TRIAGE' : riskPercentage >= 30 ? '• URGENT EVAL' : '• ROUTINE OPD'}
            </span>
          </div>

          {/* Radial Risk Score Progress Arc */}
          <div className="relative w-14 h-14 flex items-center justify-center">
            <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
              <path
                className="text-[#245229] stroke-current"
                strokeWidth="3.5"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className={`${
                  riskPercentage >= 60 ? 'text-[#A62139]' : riskPercentage >= 30 ? 'text-[#9A6B10]' : 'text-[#1F7A3D]'
                } stroke-current transition-all duration-700`}
                strokeDasharray={`${riskPercentage}, 100`}
                strokeWidth="3.5"
                strokeLinecap="round"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <span className={`absolute text-[10px] font-mono font-bold ${
              riskPercentage >= 60 ? 'text-[#A62139]' : riskPercentage >= 30 ? 'text-[#9A6B10]' : 'text-[#1F7A3D]'
            }`}>
              {riskPercentage}%
            </span>
          </div>
        </div>

        {/* Gauge 1: Body Temperature */}
        <div className={`p-4 rounded-xl border transition-all flex items-center justify-between ${
          isFever ? 'bg-[#9A6B10]/10 border-[#9A6B10]/50 shadow-[#9A6B10]/10' : 'bg-[#FFFFFF]/60 border-[#F7F4E1]'
        }`}>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-[#4E6552] font-semibold mb-1">
              <Thermometer className="w-4 h-4 text-[#9A6B10]" /> Body Temp
            </div>
            <div className="font-mono text-2xl font-black text-[#9A6B10]">
              {temperature_c}°C
            </div>
            <span className="text-[10px] text-[#4E6552] block font-mono mt-0.5">
              {((temperature_c * 9/5) + 32).toFixed(1)}°F {isFever ? '• FEVER ALERT' : '• NORMAL'}
            </span>
          </div>

          <div className="relative w-14 h-14 flex items-center justify-center">
            <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
              <path
                className="text-[#245229] stroke-current"
                strokeWidth="3.5"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-[#9A6B10] stroke-current transition-all duration-500"
                strokeDasharray={`${Math.min(100, Math.max(0, (temperature_c - 35) * 14))}, 100`}
                strokeWidth="3.5"
                strokeLinecap="round"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <span className="absolute text-[10px] font-mono font-bold text-[#9A6B10]">
              {temperature_c}°
            </span>
          </div>
        </div>

        {/* Gauge 2: SpO2 Pulse Oximetry */}
        <div className={`p-4 rounded-xl border transition-all flex items-center justify-between ${
          isHypoxia ? 'bg-[#A62139]/20 border-[#A62139]/60 animate-pulse shadow-[#A62139]/20' : 'bg-[#FFFFFF]/60 border-[#F7F4E1]'
        }`}>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-[#4E6552] font-semibold mb-1">
              <Activity className="w-4 h-4 text-[#245229]" /> Blood SpO2
            </div>
            <div className="font-mono text-2xl font-black text-[#245229]">
              {spo2_percent}%
            </div>
            <span className="text-[10px] text-[#4E6552] block font-mono mt-0.5">
              {isHypoxia ? '⚠️ HYPOXIA CRITICAL' : '• NORMAL SATURATION'}
            </span>
          </div>

          <div className="relative w-14 h-14 flex items-center justify-center">
            <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
              <path
                className="text-[#245229] stroke-current"
                strokeWidth="3.5"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className={`${isHypoxia ? 'text-[#A62139]' : 'text-[#245229]'} stroke-current transition-all duration-500`}
                strokeDasharray={`${spo2_percent}, 100`}
                strokeWidth="3.5"
                strokeLinecap="round"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <span className={`absolute text-[10px] font-mono font-bold ${isHypoxia ? 'text-[#A62139]' : 'text-[#1F7A3D]'}`}>
              {spo2_percent}%
            </span>
          </div>
        </div>

        {/* Gauge 3: Heart Rate */}
        <div className={`p-4 rounded-xl border transition-all flex items-center justify-between ${
          isTachycardia ? 'bg-[#6B3FA0]/10 border-[#6B3FA0]/50' : 'bg-[#FFFFFF]/60 border-[#F7F4E1]'
        }`}>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-[#4E6552] font-semibold mb-1">
              <Heart className="w-4 h-4 text-[#A62139] fill-current animate-pulse" /> Heart Rate
            </div>
            <div className="font-mono text-2xl font-black text-[#A62139]">
              {heart_rate_bpm} <span className="text-xs font-normal text-[#526857]">BPM</span>
            </div>
            <span className="text-[10px] text-[#4E6552] block font-mono mt-0.5">
              {isTachycardia ? '• TACHYCARDIA' : '• NORMAL RHYTHM'}
            </span>
          </div>

          <div className="p-3 rounded-full bg-[#A62139]/10 border border-[#A62139]/30 text-[#A62139]">
            <Heart className="w-6 h-6 stroke-[2.5] fill-current animate-ping" />
          </div>
        </div>
      </div>
    </div>
  );
}
