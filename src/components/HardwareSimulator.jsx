import React, { useState } from 'react';
import { X, Activity, Sliders, Play, CheckCircle2, AlertTriangle, Zap } from 'lucide-react';
import { hardwareAdapter } from '../services/hardwareAdapter';

export default function HardwareSimulator({ isOpen, onClose, currentVitals }) {
  const [tempInput, setTempInput] = useState(currentVitals.temperature_c);
  const [spo2Input, setSpo2Input] = useState(currentVitals.spo2_percent);
  const [hrInput, setHrInput] = useState(currentVitals.heart_rate_bpm);

  if (!isOpen) return null;

  const handleApplySliders = () => {
    hardwareAdapter.stopPolling();
    hardwareAdapter.setConnectionState('simulating', 'manual_slider');
    hardwareAdapter.updateVitals({
      temperature_c: parseFloat(tempInput),
      spo2_percent: parseInt(spo2Input, 10),
      heart_rate_bpm: parseInt(hrInput, 10),
      source: 'Customized Vitals'
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#FFFDF1]/80 backdrop-blur-sm p-4">
      <div className="bg-[#FFFFFF] border border-[#F7F4E1] text-[#142618] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#F7F4E1] flex items-center justify-between bg-[#FFFDF1]/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-[#142618]">Customize Patient Vitals</h2>
              <p className="text-xs text-[#4E6552]">Adjust temperature, oxygen (SpO2), and heart rate parameters for intake evaluation.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4E6552] hover:text-[#142618] hover:bg-[#F7F4E1] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Current Live Vitals Display */}
          <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] flex items-center justify-between">
            <span className="text-xs text-[#4E6552] uppercase font-bold">Live Vitals Readout</span>
            <div className="flex items-center gap-4 text-xs font-mono">
              <div className="text-right">
                <span className="text-[#526857] block">Temperature</span>
                <span className="text-[#9A6B10] font-bold text-sm">{currentVitals.temperature_c}°C</span>
              </div>
              <div className="text-right">
                <span className="text-[#526857] block">SpO2</span>
                <span className="text-[#245229] font-bold text-sm">{currentVitals.spo2_percent}%</span>
              </div>
              <div className="text-right">
                <span className="text-[#526857] block">Heart Rate</span>
                <span className="text-[#A62139] font-bold text-sm">{currentVitals.heart_rate_bpm} BPM</span>
              </div>
            </div>
          </div>

          {/* Preset Buttons */}
          <div>
            <h3 className="text-xs font-bold text-[#4E6552] uppercase tracking-wider mb-3 flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#245229]" /> Instant Vitals Presets
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                onClick={() => hardwareAdapter.injectPreset('NORMAL')}
                className="p-3 rounded-xl bg-[#1F7A3D]/10 border border-[#1F7A3D]/30 hover:bg-[#1F7A3D]/20 text-left transition-all"
              >
                <div className="flex items-center gap-1.5 text-[#1F7A3D] font-bold text-xs mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Normal
                </div>
                <p className="text-[11px] text-[#4E6552]">36.8°C | 99% | 72 BPM</p>
              </button>

              <button
                onClick={() => hardwareAdapter.injectPreset('HIGH_FEVER')}
                className="p-3 rounded-xl bg-[#9A6B10]/10 border border-[#9A6B10]/30 hover:bg-[#9A6B10]/20 text-left transition-all"
              >
                <div className="flex items-center gap-1.5 text-[#9A6B10] font-bold text-xs mb-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> High Fever
                </div>
                <p className="text-[11px] text-[#4E6552]">39.4°C | 110 BPM</p>
              </button>

              <button
                onClick={() => hardwareAdapter.injectPreset('HYPOXIA_RED_FLAG')}
                className="p-3 rounded-xl bg-[#A62139]/10 border border-[#A62139]/30 hover:bg-[#A62139]/20 text-left transition-all"
              >
                <div className="flex items-center gap-1.5 text-[#A62139] font-bold text-xs mb-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Hypoxia
                </div>
                <p className="text-[11px] text-[#4E6552]">87% SpO2 | 124 BPM</p>
              </button>

              <button
                onClick={() => hardwareAdapter.injectPreset('TACHYCARDIA')}
                className="p-3 rounded-xl bg-[#6B3FA0]/10 border border-[#6B3FA0]/30 hover:bg-[#6B3FA0]/20 text-left transition-all"
              >
                <div className="flex items-center gap-1.5 text-[#6B3FA0] font-bold text-xs mb-1">
                  <Zap className="w-3.5 h-3.5" /> Tachycardia
                </div>
                <p className="text-[11px] text-[#4E6552]">145 BPM | 37.2°C</p>
              </button>
            </div>
          </div>

          {/* Sliders Customizer */}
          <div className="p-4 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[#33473A] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#245229]" /> Custom Vitals Controls
              </h4>
              <button
                onClick={handleApplySliders}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#59C749] text-[#142618] text-xs font-bold rounded-lg hover:bg-[#4EBD3E] transition-colors shadow"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Apply Vitals
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#4E6552]">Body Temp</span>
                  <span className="font-mono text-[#9A6B10] font-bold">{tempInput}°C</span>
                </div>
                <input
                  type="range"
                  min="35.0"
                  max="42.0"
                  step="0.1"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#4E6552]">Oxygen (SpO2)</span>
                  <span className="font-mono text-[#245229] font-bold">{spo2Input}%</span>
                </div>
                <input
                  type="range"
                  min="75"
                  max="100"
                  step="1"
                  value={spo2Input}
                  onChange={(e) => setSpo2Input(e.target.value)}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#4E6552]">Heart Rate</span>
                  <span className="font-mono text-[#A62139] font-bold">{hrInput} BPM</span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="180"
                  step="1"
                  value={hrInput}
                  onChange={(e) => setHrInput(e.target.value)}
                  className="w-full accent-rose-400 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-[#F7F4E1] bg-[#FFFDF1]/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1D2E20] text-xs font-bold rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
