import React, { useState } from 'react';
import { 
  Heart, ShieldAlert, AlertTriangle, CheckCircle2, ChevronRight, ChevronLeft, 
  Sparkles, Activity, Wind, Flame, User, RefreshCw, Zap, Stethoscope
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DECISION_TREES, decisionTreeEngine, getOptionLabel, getStepTitle, getStepSubtitle } from '../services/decisionTreeEngine';

export default function ClinicalDecisionTreeWizard({ 
  category = 'chest_pain', 
  vitals = {}, 
  treeAnswers = {}, 
  onTreeAnswersChange, 
  onCompleteTree,
  language = 'hi'
}) {
  const { t, i18n } = useTranslation();
  const activeLang = i18n.language || language || 'en';
  const isHindi = activeLang === 'hi';
  const treeConfig = DECISION_TREES[category] || DECISION_TREES.chest_pain;
  const [currentStepIdx, setCurrentStepIdx] = useState(0);

  const currentStep = treeConfig.steps[currentStepIdx] || treeConfig.steps[0];
  const totalSteps = treeConfig.steps.length;

  // Calculate live differential diagnosis & triage evaluation for selected category
  const evaluation = decisionTreeEngine.evaluateTree(category, treeAnswers, vitals);

  // Handle Option Select for current step
  const handleSelectOption = (optionId, isMultiSelect = false) => {
    if (isMultiSelect) {
      const currentList = treeAnswers[currentStep.id] || [];
      const updated = currentList.includes(optionId)
        ? currentList.filter(id => id !== optionId)
        : [...currentList, optionId];
      
      const newAnswers = { ...treeAnswers, [currentStep.id]: updated };
      onTreeAnswersChange(newAnswers);
    } else {
      const newAnswers = { ...treeAnswers, [currentStep.id]: optionId };
      onTreeAnswersChange(newAnswers);
    }
  };

  const isStepAnswered = () => {
    const ans = treeAnswers[currentStep.id];
    if (currentStep.isMultiSelect) return true; // Optional multi-select
    return Boolean(ans);
  };

  const handleNextStep = () => {
    if (currentStepIdx < totalSteps - 1) {
      setCurrentStepIdx(prev => prev + 1);
    } else if (onCompleteTree) {
      onCompleteTree(evaluation);
    }
  };

  const handlePrevStep = () => {
    if (currentStepIdx > 0) {
      setCurrentStepIdx(prev => prev - 1);
    }
  };

  return (
    <div className="bg-[#FFFDF1] border-2 border-[#F7F4E1] rounded-3xl p-5 md:p-6 shadow-2xl space-y-6">
      {/* Wizard Header & Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F7F4E1] pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-[#A62139]/10 border border-[#A62139]/30 text-[#A62139]">
            <Heart className="w-6 h-6 fill-current animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-[#142618] text-base">
                {isHindi ? `नैदानिक निर्णय वृक्ष: ${treeConfig.name_hi || treeConfig.name}` : `Clinical Decision Tree: ${treeConfig.name}`}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#59C749]/10 text-[#1F7A3D] font-mono text-xs font-bold border border-[#59C749]/30">
                {isHindi ? 'डायनामिक शाखाएं' : 'DYNAMIC BRANCHING'}
              </span>
            </div>
            <p className="text-xs text-[#4E6552]">
              {isHindi ? 'लक्षणों एवं आपातकालीन चेतावनी का मूल्यांकन करने वाला इंटरैक्टिव निर्णय वृक्ष' : 'Interactive clinical decision tree evaluating ischemic patterns & red flags'}
            </p>
          </div>
        </div>

        {/* Step Progress Indicators */}
        <div className="flex items-center gap-2">
          {treeConfig.steps.map((s, idx) => (
            <button
              key={s.id}
              onClick={() => setCurrentStepIdx(idx)}
              className={`h-2.5 rounded-full transition-all ${
                idx === currentStepIdx
                  ? 'w-10 bg-[#4EBD3E] shadow shadow-[#4EBD3E]/50'
                  : treeAnswers[s.id]
                  ? 'w-5 bg-[#59C749]/50'
                  : 'w-4 bg-[#F7F4E1]'
              }`}
              title={`${isHindi ? 'चरण' : 'Step'} ${idx + 1}: ${isHindi ? (s.title_hi || s.title) : s.title}`}
            />
          ))}
          <span className="text-xs font-mono text-[#4E6552] ml-2 font-bold">
            {isHindi ? `चरण ${currentStepIdx + 1} कुल ${totalSteps} में से` : `Step ${currentStepIdx + 1} of ${totalSteps}`}
          </span>
        </div>
      </div>

      {/* EMERGENCY RED-FLAG REALTIME ALERT BANNER */}
      {evaluation.isRedFlag && (
        <div className="p-4 rounded-2xl bg-[#A62139]/10 border-2 border-[#A62139]/50 text-[#A62139] space-y-2 shadow-xl shadow-[#A62139]/10 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-black text-[#A62139] text-sm uppercase">
              <ShieldAlert className="w-5 h-5 text-[#A62139]" />
              {isHindi 
                ? `🚨 गंभीर आपातकालीन चेतावनी दर्ज (${evaluation.riskPercentage}% हृदय जोखिम)`
                : `CRITICAL ISCHEMIC RED FLAG DETECTED (${evaluation.riskPercentage}% CARDIAC RISK)`}
            </div>
            {/* Dark maroon fill + dark ink text was illegible on a critical red-flag
                badge specifically — the one place this must never fail to read. */}
            <span className="px-2.5 py-0.5 rounded bg-[#A62139] text-white font-black text-[10px] uppercase">
              {isHindi ? 'आपातकालीन प्राथमिकता' : 'PRIORITY TRIAGE'}
            </span>
          </div>
          <p className="text-xs text-[#A62139]/90 font-medium">
            {evaluation.recommendation}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {evaluation.redFlags.map((flag, i) => (
              <span key={i} className="px-2 py-0.5 rounded bg-[#F9E7EA] border border-[#A62139]/40 text-[10px] font-mono font-bold text-[#A62139]">
                🚨 {flag}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Decision Tree Question Step (7 Cols) */}
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-5 space-y-5 shadow-xl">
          <div>
            <span className="text-[11px] font-bold font-mono text-[#245229] uppercase tracking-widest block mb-1">
              {isHindi ? `निर्णय वृक्ष चरण ${currentStepIdx + 1} / ${totalSteps}` : `DECISION TREE STEP ${currentStepIdx + 1} / ${totalSteps}`}
            </span>
            <h4 className="font-extrabold text-[#142618] text-base">
              {getStepTitle(currentStep, activeLang)}
            </h4>
            <p className="text-xs text-[#4E6552] mt-0.5">
              {getStepSubtitle(currentStep, activeLang)}
            </p>
          </div>

          {/* Options Grid */}
          <div className="space-y-2.5">
            {currentStep.options.map((opt) => {
              const isSelected = currentStep.isMultiSelect
                ? (treeAnswers[currentStep.id] || []).includes(opt.id)
                : treeAnswers[currentStep.id] === opt.id;

              return (
                <button
                  key={opt.id}
                  onClick={() => handleSelectOption(opt.id, currentStep.isMultiSelect)}
                  className={`w-full p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                    isSelected
                      ? opt.isRedFlag
                        ? 'bg-[#A62139]/20 border-[#A62139] text-[#A62139] font-bold shadow-lg shadow-[#A62139]/10'
                        : 'bg-[#59C749]/20 border-[#4EBD3E] text-[#1F7A3D] font-bold shadow-lg shadow-[#59C749]/10'
                      : 'bg-[#FFFDF1] border-[#F7F4E1] text-[#33473A] hover:border-[#EFEAD5] hover:bg-[#FFFFFF]/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`p-2 rounded-xl border ${
                      isSelected 
                        ? opt.isRedFlag ? 'bg-[#A62139]/20 text-[#A62139] border-[#A62139]/30' : 'bg-[#59C749]/20 text-[#1F7A3D] border-[#59C749]/30'
                        : 'bg-[#FFFFFF] text-[#4E6552] border-[#F7F4E1]'
                    }`}>
                      {opt.icon === 'Heart' && <Heart className="w-4 h-4" />}
                      {opt.icon === 'ShieldAlert' && <ShieldAlert className="w-4 h-4" />}
                      {opt.icon === 'AlertTriangle' && <AlertTriangle className="w-4 h-4" />}
                      {opt.icon === 'Activity' && <Activity className="w-4 h-4" />}
                      {opt.icon === 'Wind' && <Wind className="w-4 h-4" />}
                      {opt.icon === 'Flame' && <Flame className="w-4 h-4" />}
                      {opt.icon === 'User' && <User className="w-4 h-4" />}
                      {(!opt.icon || opt.icon === 'CheckCircle2') && <CheckCircle2 className="w-4 h-4" />}
                    </span>
                    <span className="text-xs font-semibold">
                      {getOptionLabel(opt, activeLang)}
                    </span>
                  </div>

                  {opt.isRedFlag && (
                    <span className="px-2 py-0.5 rounded bg-[#A62139]/20 text-[#A62139] border border-[#A62139]/40 text-[9px] font-mono font-bold shrink-0">
                      {isHindi ? 'खतरे की चेतावनी' : 'RED FLAG'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Stepper Navigation Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-[#F7F4E1]">
            <button
              onClick={handlePrevStep}
              disabled={currentStepIdx === 0}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs transition-all border cursor-pointer ${
                currentStepIdx === 0
                  ? 'bg-[#FFFDF1] border-[#F7F4E1] text-[#7C8F81] cursor-not-allowed'
                  : 'bg-[#F7F4E1] border-[#EFEAD5] text-[#1D2E20] hover:bg-[#EFEAD5]'
              }`}
            >
              <ChevronLeft className="w-4 h-4" /> {t('decisionTree.prevStep')}
            </button>

            <button
              onClick={handleNextStep}
              disabled={!isStepAnswered()}
              className={`flex items-center gap-1.5 px-6 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                isStepAnswered()
                  ? 'bg-gradient-to-r from-[#4EBD3E] to-[#4EBD3E] text-[#142618] shadow-lg hover:brightness-110'
                  : 'bg-[#F7F4E1] text-[#526857] cursor-not-allowed'
              }`}
            >
              {currentStepIdx === totalSteps - 1 
                ? t('decisionTree.finishTree') 
                : t('decisionTree.nextStep')}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Column: Realtime Differential Diagnosis Probability Breakdown (5 Cols) */}
        <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#F7F4E1] rounded-2xl p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
                <Stethoscope className="w-4 h-4" />
              </span>
              <h4 className="font-extrabold text-sm text-[#142618]">
                {isHindi ? 'नैदानिक विभेदक निदान' : 'Clinical Differential Diagnosis'}
              </h4>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] font-bold">
              {isHindi ? 'एआई विश्लेषण' : 'REALTIME AI PATHWAYS'}
            </span>
          </div>

          {/* Differential Diagnosis Probabilities */}
          <div className="space-y-3">
            {evaluation.differentials.map((diff, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1D2E20]">{diff.name}</span>
                  <span className={`font-mono font-black ${
                    diff.probability >= 50 ? 'text-[#A62139]' : diff.probability >= 25 ? 'text-[#9A6B10]' : 'text-[#245229]'
                  }`}>
                    {diff.probability}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-[#FFFFFF] rounded-full h-2 overflow-hidden border border-[#F7F4E1]">
                  <div
                    className={`h-full transition-all duration-500 rounded-full ${
                      diff.probability >= 50
                        ? 'bg-gradient-to-r from-[#A62139] to-[#A62139] shadow shadow-[#A62139]/30'
                        : diff.probability >= 25
                        ? 'bg-gradient-to-r from-[#9A6B10] to-yellow-400'
                        : 'bg-gradient-to-r from-[#59C749] to-[#4EBD3E]'
                    }`}
                    style={{ width: `${diff.probability}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#4E6552] font-mono pt-1">
                  <span>{isHindi ? 'कार्रवाई:' : 'Action:'} {diff.action}</span>
                  <span className="font-bold text-[#33473A]">{diff.riskLevel}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-[#FFFDF1]/80 border border-[#F7F4E1] text-xs text-[#4E6552] space-y-1">
            <span className="font-bold text-[#1F7A3D] block">
              {isHindi ? 'एआई ट्राइएज सारांश' : 'AI Triage Summary'}
            </span>
            <p className="text-[11px] leading-relaxed">
              {isHindi 
                ? 'चयनित विकल्प एसीसी/एएचए दिशानिर्देशों के आधार पर नैदानिक निर्णय का मूल्यांकन करते हैं।'
                : 'Selected options trigger clinical decision pathways based on ACC/AHA guidelines for chest pain evaluation.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
