import React from 'react';
import { Smile, Frown, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function VisualPainScale({ value, onChange, language = 'hi' }) {
  const { t } = useTranslation();

  const painLevels = [
    { level: 0, emoji: '😃', labelKey: 'painScale.ratings.0', color: 'border-[#1F7A3D] bg-[#1F7A3D]/10 text-[#1F7A3D]' },
    { level: 2, emoji: '😊', labelKey: 'painScale.ratings.2', color: 'border-[#1F7A3D] bg-[#1F7A3D]/10 text-[#1F7A3D]' },
    { level: 4, emoji: '😐', labelKey: 'painScale.ratings.4', color: 'border-[#9A6B10] bg-[#9A6B10]/10 text-[#9A6B10]' },
    { level: 6, emoji: '😣', labelKey: 'painScale.ratings.6', color: 'border-orange-500 bg-orange-500/10 text-orange-300' },
    { level: 8, emoji: '😫', labelKey: 'painScale.ratings.8', color: 'border-[#A62139] bg-[#A62139]/10 text-[#A62139]' },
    { level: 10, emoji: '🤬', labelKey: 'painScale.ratings.10', color: 'border-[#A62139] bg-[#A62139]/20 text-[#A62139] animate-pulse' }
  ];

  return (
    <div className="bg-[#FFFDF1] border border-[#F7F4E1] rounded-2xl p-5 shadow-2xl space-y-4">
      <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
        <div>
          <h4 className="font-bold text-sm text-[#142618] flex items-center gap-2">
            {t('painScale.title')}
          </h4>
          <p className="text-xs text-[#4E6552]">
            {t('painScale.subtitle')}
          </p>
        </div>
        <span className="font-mono text-sm font-extrabold text-[#245229] px-3 py-1 bg-[#59C749]/10 border border-[#59C749]/30 rounded-xl">
          {t('painScale.selected')}: {value} / 10
        </span>
      </div>

      {/* Pictorial Emoji Card Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {painLevels.map((p) => {
          const isSelected = value >= p.level && (value < p.level + 2 || p.level === 10);
          return (
            <button
              key={p.level}
              onClick={() => onChange(p.level)}
              className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center justify-between h-32 cursor-pointer ${
                isSelected
                  ? `border-2 shadow-xl ${p.color} scale-105 z-10`
                  : 'bg-[#FFFFFF]/60 border-[#F7F4E1]/80 hover:border-[#EFEAD5] text-[#4E6552]'
              }`}
            >
              <span className="text-3xl my-1 select-none">{p.emoji}</span>
              <div>
                <span className="font-bold text-xs block text-[#1D2E20]">
                  {t(p.labelKey)}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold text-[#526857] mt-1">
                Level {p.level}
              </span>
            </button>
          );
        })}
      </div>

      {/* Touch Pain Slider */}
      <div className="pt-2">
        <input
          type="range"
          min="0"
          max="10"
          step="1"
          value={value}
          onChange={(e) => onChange(parseInt(e.target.value, 10))}
          className="w-full h-3 bg-gradient-to-r from-[#1F7A3D] via-[#9A6B10] via-orange-500 to-rose-600 rounded-lg cursor-pointer accent-teal-400 shadow-inner"
        />
      </div>
    </div>
  );
}
