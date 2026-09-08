import React, { useState } from 'react';
import { Heart, Brain, Activity, User, ShieldAlert, Sparkles, AlertCircle, ZoomIn, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function VisualBodyMap({ selectedSite, onSelectSite, onSelectCategory, language = 'hi' }) {
  const { t } = useTranslation();
  const [viewAngle, setViewAngle] = useState('front'); // 'front' | 'back'

  const bodyZones = [
    {
      id: 'head_forehead',
      label: 'Head & Brain',
      label_hi: 'सिर एवं मस्तिष्क',
      subtext: 'Headache, Dizziness, Migraine',
      subtext_hi: 'सिरदर्द, चक्कर आना, माइग्रेन',
      category: 'headache',
      x: 50, y: 12,
      zoomClass: 'scale-[1.8] translate-y-[22%]',
      icon: 'Brain',
      color: 'from-[#6B3FA0] to-indigo-500'
    },
    {
      id: 'throat_neck',
      label: 'Throat & Neck',
      label_hi: 'गला एवं गर्दन',
      subtext: 'Sore throat, Thyroid, Cervical',
      subtext_hi: 'गले में खराश, थायराइड, थकावट',
      category: 'respiratory',
      x: 50, y: 22,
      zoomClass: 'scale-[1.7] translate-y-[14%]',
      icon: 'Activity',
      color: 'from-[#59C749] to-blue-500'
    },
    {
      id: 'chest_center',
      label: 'Center of Chest / Heart',
      label_hi: 'सीने का मध्य भाग / हृदय',
      subtext: 'Pressure, Squeezing, Cardiac',
      subtext_hi: 'दबाव, जकड़न, हृदय संबंधी',
      category: 'chest_pain',
      x: 50, y: 34,
      zoomClass: 'scale-[1.75] translate-y-[2%]',
      icon: 'Heart',
      isRedFlagZone: true,
      color: 'from-[#A62139] to-[#A62139]'
    },
    {
      id: 'chest_left',
      label: 'Left Chest & Arm',
      label_hi: 'बायां सीना एवं बायां हाथ',
      subtext: 'Cardiovascular Radiation',
      subtext_hi: 'हृदय घात के फैलने वाले लक्षण',
      category: 'chest_pain',
      x: 62, y: 36,
      zoomClass: 'scale-[1.75] translate-y-[2%]',
      icon: 'Heart',
      isRedFlagZone: true,
      color: 'from-[#A62139] to-[#A62139]'
    },
    {
      id: 'chest_right',
      label: 'Right Chest / Lungs',
      label_hi: 'दायां सीना / फेफड़े',
      subtext: 'Respiration, Pleuritic Pain',
      subtext_hi: 'सांस लेने में दर्द, फेफड़े',
      category: 'respiratory',
      x: 38, y: 36,
      zoomClass: 'scale-[1.75] translate-y-[2%]',
      icon: 'Activity',
      color: 'from-[#59C749] to-[#1F7A3D]'
    },
    {
      id: 'abdomen_upper',
      label: 'Upper Abdomen / Stomach',
      label_hi: 'ऊपरी पेट / अमाशय',
      subtext: 'Stomach, Liver, Acidity',
      subtext_hi: 'एसिडिटी, नाभि जलन, यकृत',
      category: 'abdominal',
      x: 50, y: 48,
      zoomClass: 'scale-[1.7] translate-y-[-10%]',
      icon: 'Activity',
      color: 'from-[#9A6B10] to-orange-500'
    },
    {
      id: 'abdomen_lower',
      label: 'Lower Abdomen / Pelvis',
      label_hi: 'निचला पेट / पेल्विस',
      subtext: 'Intestines, Urinary, Cramps',
      subtext_hi: 'आंतों में ऐंठन, पेशाब में जलन',
      category: 'abdominal',
      x: 50, y: 60,
      zoomClass: 'scale-[1.7] translate-y-[-20%]',
      icon: 'Activity',
      color: 'from-[#9A6B10] to-yellow-500'
    },
    {
      id: 'joints_limbs',
      label: 'Joints, Arms & Knees',
      label_hi: 'जोड़, हाथ एवं घुटने',
      subtext: 'Arthritis, Muscle Stiffness',
      subtext_hi: 'गठिया, मांसपेशियों में अकड़न',
      category: 'routine_checkup',
      x: 25, y: 78,
      zoomClass: 'scale-[1.5] translate-y-[-32%]',
      icon: 'User',
      color: 'from-blue-500 to-[#4EBD3E]'
    },
    {
      id: 'back_lumbar',
      label: 'Spine & Lower Back',
      label_hi: 'रीढ़ की हड्डी एवं पीठ',
      subtext: 'Lumbar, Sciatica, Kidney',
      subtext_hi: 'कमर दर्द, साइटिका, गुर्दा',
      category: 'routine_checkup',
      x: 50, y: 52,
      zoomClass: 'scale-[1.7] translate-y-[-12%]',
      isBackOnly: true,
      icon: 'User',
      color: 'from-indigo-500 to-[#6B3FA0]'
    }
  ];

  const activeZone = bodyZones.find(z => z.id === selectedSite);
  const filteredZones = bodyZones.filter(z => viewAngle === 'back' ? (z.isBackOnly || z.id === 'head_forehead' || z.id === 'joints_limbs') : !z.isBackOnly);

  const handleZoneClick = (zone) => {
    if (selectedSite === zone.id) {
      onSelectSite('');
    } else {
      onSelectSite(zone.id);
      if (onSelectCategory && zone.category) {
        onSelectCategory(zone.category);
      }
    }
  };

  return (
    <div className="bg-[#FFFDF1] border-2 border-[#F7F4E1] rounded-3xl p-5 shadow-2xl space-y-4">
      {/* Top Map Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F7F4E1]/80 pb-3">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
            <Sparkles className="w-5 h-5" />
          </span>
          <div>
            <h4 className="font-extrabold text-sm text-[#142618] flex items-center gap-2">
              {t('bodyMap.title')}
              {activeZone && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#59C749]/20 text-[#1F7A3D] font-mono text-[10px] uppercase border border-[#59C749]/40 animate-pulse">
                  🔍 ZOOMED: {t(`bodyMap.zones.${activeZone.id}.label`, activeZone.label).toUpperCase()}
                </span>
              )}
            </h4>
            <p className="text-xs text-[#4E6552]">
              {t('bodyMap.subtitle')}
            </p>
          </div>
        </div>

        {/* View Angle & Reset Controls */}
        <div className="flex items-center gap-2">
          {selectedSite && (
            <button
              onClick={() => onSelectSite('')}
              className="px-3 py-1.5 rounded-xl bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1F7A3D] text-xs font-bold transition-all border border-[#EFEAD5] flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {t('bodyMap.views.reset')}
            </button>
          )}

          <div className="flex items-center p-1 bg-[#FFFFFF] rounded-xl border border-[#F7F4E1] text-xs">
            <button
              onClick={() => setViewAngle('front')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                viewAngle === 'front' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
              }`}
            >
              {t('bodyMap.views.front')}
            </button>
            <button
              onClick={() => setViewAngle('back')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                viewAngle === 'back' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
              }`}
            >
              {t('bodyMap.views.back')}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* Left: Graphic Human Body SVG Diagram with Smooth Zoom Animation (5 Cols) */}
        <div className="md:col-span-5 relative flex items-center justify-center p-4 bg-[#FFFFFF]/80 rounded-2xl border border-[#F7F4E1] overflow-hidden min-h-[380px] shadow-2xl">
          {/* Zoom Overlay Status Badge */}
          {activeZone && (
            <div className="absolute top-3 left-3 z-30 px-3 py-1 bg-[#FFFDF1]/90 border border-[#59C749]/50 rounded-xl text-[11px] font-bold text-[#1F7A3D] shadow-xl flex items-center gap-1.5">
              <ZoomIn className="w-3.5 h-3.5 text-[#245229] animate-spin" />
              <span>Target Region: {activeZone.label}</span>
            </div>
          )}

          {/* Silhouette Container with CSS Zoom Transform */}
          <div className={`relative w-60 h-[360px] flex items-center justify-center transition-all duration-700 ease-out origin-center ${
            activeZone ? activeZone.zoomClass : 'scale-100 translate-y-0'
          }`}>
            {/* Human Body SVG Outline */}
            <svg viewBox="0 0 200 400" className="w-full h-full text-[#245229] stroke-slate-700 fill-slate-900/90 drop-shadow-2xl">
              {/* Head */}
              <circle cx="100" cy="50" r="32" strokeWidth="2.5" className={selectedSite?.startsWith('head') ? 'fill-indigo-950/80 stroke-teal-400' : ''} />
              {/* Neck */}
              <path d="M 88 80 L 112 80 L 115 95 L 85 95 Z" strokeWidth="2" className={selectedSite?.startsWith('throat') ? 'fill-cyan-950/80 stroke-teal-400' : ''} />
              {/* Torso & Chest */}
              <path d="M 50 110 L 85 95 L 115 95 L 150 110 L 140 240 L 60 240 Z" strokeWidth="2.5" className={selectedSite?.startsWith('chest') ? 'fill-rose-950/80 stroke-rose-400' : selectedSite?.startsWith('abdomen') ? 'fill-amber-950/80 stroke-amber-400' : ''} />
              {/* Arms */}
              <path d="M 50 110 L 25 210 L 35 215 L 60 140" strokeWidth="2" />
              <path d="M 150 110 L 175 210 L 165 215 L 140 140" strokeWidth="2" />
              {/* Pelvis & Legs */}
              <path d="M 60 240 L 140 240 L 130 370 L 110 370 L 100 270 L 90 370 L 70 370 Z" strokeWidth="2.5" className={selectedSite?.startsWith('joints') ? 'fill-blue-950/80 stroke-teal-400' : ''} />
            </svg>

            {/* Interactive Anatomical Click Nodes */}
            {filteredZones.map((zone) => {
              const isSelected = selectedSite === zone.id;
              return (
                <button
                  key={zone.id}
                  onClick={() => handleZoneClick(zone)}
                  style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 group transition-all duration-300 ${
                    isSelected ? 'scale-125 z-40' : 'hover:scale-110 z-20'
                  }`}
                  title={`${zone.label} - ${zone.subtext}`}
                >
                  {/* Pulse Ring if Selected */}
                  {isSelected && (
                    <span className="absolute inset-0 -m-3 rounded-full bg-[#4EBD3E]/50 animate-ping" />
                  )}

                  {/* Node Button Icon */}
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center border-2 shadow-2xl transition-all ${
                      isSelected
                        ? 'bg-gradient-to-tr from-[#4EBD3E] to-[#4EBD3E] border-white text-[#142618] shadow-[#59C749]/80'
                        : zone.isRedFlagZone
                        ? 'bg-[#A62139]/20 border-[#A62139]/70 text-[#A62139] hover:bg-[#A62139]/40'
                        : 'bg-[#FFFFFF]/90 border-[#EFEAD5] text-[#33473A] hover:border-[#4EBD3E]'
                    }`}
                  >
                    {zone.icon === 'Heart' && <Heart className="w-5 h-5 fill-current" />}
                    {zone.icon === 'Brain' && <Brain className="w-5 h-5" />}
                    {zone.icon === 'Activity' && <Activity className="w-5 h-5" />}
                    {zone.icon === 'User' && <User className="w-5 h-5" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Graphical Anatomical Region Selector Cards (7 Cols) */}
        <div className="md:col-span-7 space-y-3">
          <span className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block mb-1">
            Tap Region to Focus Zoom & Launch Decision Cards:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto pr-1">
            {filteredZones.map((zone) => {
              const isSelected = selectedSite === zone.id;
              return (
                <button
                  key={zone.id}
                  onClick={() => handleZoneClick(zone)}
                  className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden flex items-center justify-between ${
                    isSelected
                      ? 'bg-gradient-to-br from-[#59C749]/30 via-[#FFFFFF] to-[#59C749]/20 border-[#4EBD3E] shadow-xl shadow-[#59C749]/20 ring-2 ring-[#4EBD3E]/40'
                      : 'bg-[#FFFFFF]/60 border-[#F7F4E1]/80 hover:border-[#EFEAD5] hover:bg-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-xl bg-gradient-to-tr ${zone.color} text-[#142618] font-bold shadow-lg`}>
                      {zone.icon === 'Heart' && <Heart className="w-5 h-5 stroke-[2.5]" />}
                      {zone.icon === 'Brain' && <Brain className="w-5 h-5 stroke-[2.5]" />}
                      {zone.icon === 'Activity' && <Activity className="w-5 h-5 stroke-[2.5]" />}
                      {zone.icon === 'User' && <User className="w-5 h-5 stroke-[2.5]" />}
                    </div>
                    <div>
                      <h5 className="font-extrabold text-xs text-[#142618]">{t(`bodyMap.zones.${zone.id}.label`, zone.label)}</h5>
                      <p className="text-[11px] text-[#4E6552] leading-tight mt-0.5">{t(`bodyMap.zones.${zone.id}.subtext`, zone.subtext)}</p>
                    </div>
                  </div>

                  {isSelected ? (
                    <span className="px-2 py-1 rounded-lg bg-[#4EBD3E] text-[#142618] font-black text-[10px] uppercase flex items-center gap-1 shadow">
                      <CheckCircle2 className="w-3 h-3" /> ZOOMED
                    </span>
                  ) : (
                    zone.isRedFlagZone && (
                      <span className="px-2 py-0.5 rounded bg-[#A62139]/20 text-[#A62139] border border-[#A62139]/30 text-[9px] font-mono font-bold">
                        RED FLAG
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
