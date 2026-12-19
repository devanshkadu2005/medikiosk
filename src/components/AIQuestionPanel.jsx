import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Send, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../services/api';

const QUESTION_URL = `${API_URL}/api/ai/next-question`;

// The opening question is served locally rather than fetched, so the patient has
// something to answer immediately instead of watching a spinner through Ollama's
// cold start (measured 24s on the demo machine) — the first model call then
// happens while they are typing. It must still target a REAL field from the
// track's whitelist, otherwise it doesn't count toward the bounded set and the
// server can't tell it was already asked. The previous seed used
// 'visit_purpose', which exists in no whitelist at all.
const SEED_QUESTION = {
  ayush: {
    question_text: 'What feels different or out of balance in your body right now, compared to how you normally feel?',
    target_field: 'vikriti',
    field_category: 'dashavidha',
    intake_complete: false
  },
  allopathy: {
    question_text: 'When did this start, and how did it begin — suddenly or gradually?',
    target_field: 'onset',
    field_category: 'history',
    intake_complete: false
  }
};

export default function AIQuestionPanel({
  chiefComplaint,
  careMode,
  module,
  voiceTranscript,
  onAnswer,
  onFallback,
  onComplete
}) {
  const { t } = useTranslation();
  const seed = SEED_QUESTION[careMode] || SEED_QUESTION.allopathy;
  const [question, setQuestion] = useState(seed);
  const [progress, setProgress] = useState({ asked: 0, total: careMode === 'ayush' ? 10 : 6 });
  const [answer, setAnswer] = useState('');
  const [history, setHistory] = useState([]);

  // Dual-mode: the parent only forwards a transcript while this panel is the
  // active sub-screen, so any non-empty value here is genuinely meant for
  // this question. Live-updates the textarea the same way the chief-complaint
  // field already does, so the patient can review/edit before submitting.
  useEffect(() => {
    if (voiceTranscript) setAnswer(voiceTranscript);
  }, [voiceTranscript]);
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');

  const requestQuestion = async (priorQa, lastAnswer) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(QUESTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chief_complaint: chiefComplaint,
          track: careMode,
          module,
          prior_qa: priorQa,
          last_answer: lastAnswer
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.question) {
        throw new Error(data.error || 'AI question generation unavailable');
      }
      console.debug('[OLLAMA_OK]', data.question.reasoning_note || '');
      setQuestion(data.question);
      if (typeof data.question.total === 'number') {
        setProgress({ asked: data.question.asked || 0, total: data.question.total });
      }
      if (data.question.intake_complete) {
        setComplete(true);
        onComplete?.();
      }
    } catch (requestError) {
      console.warn('[AI_FALLBACK]', requestError);
      setError(t('kiosk.aiUnavailable'));
      onFallback?.();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setQuestion(seed);
    setProgress({ asked: 0, total: careMode === 'ayush' ? 10 : 6 });
    setAnswer('');
    setHistory([]);
    setComplete(false);
    setError('');
  }, [chiefComplaint, careMode]);

  const submitAnswer = async (event) => {
    event.preventDefault();
    const trimmedAnswer = answer.trim();
    if (!question || !trimmedAnswer || loading) return;

    // target_field must travel with the history — it is what lets the server
    // know which parameters are already covered, and therefore what bounds the
    // interview. Without it the server saw an untyped transcript and had no way
    // to stop, which is exactly why the question count ran away.
    const nextHistory = [
      ...history,
      {
        question_text: question.question_text,
        target_field: question.target_field,
        answer_value: trimmedAnswer
      }
    ];
    setHistory(nextHistory);
    onAnswer?.(question.target_field, trimmedAnswer);
    setAnswer('');
    await requestQuestion(nextHistory, trimmedAnswer);
  };

  return (
    <div className="bg-[#FFFDF1] border-2 border-[#59C749]/30 rounded-3xl p-5 md:p-6 shadow-2xl space-y-5">
      <div className="flex items-center justify-between gap-4 border-b border-[#F7F4E1] pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-[#59C749]/10 border border-[#59C749]/30 text-[#245229]">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-[#142618] text-base">
              {careMode === 'ayush' ? t('kiosk.aiTitleAyush') : t('kiosk.aiTitle')}
            </h3>
            <p className="text-xs text-[#4E6552]">
              {complete
                ? t('kiosk.aiAllAnswered', { total: progress.total })
                : t('kiosk.aiQuestionOf', { n: Math.min(history.length + 1, progress.total), total: progress.total })}
              {careMode === 'ayush' && ` · ${t('kiosk.aiSubtitleAyush')}`}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#59C749]/10 text-[#1F7A3D] font-mono text-xs font-bold border border-[#59C749]/30">
          QWEN3:8B
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-[#9A6B10]/10 border border-[#9A6B10]/40 text-[#9A6B10] text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-sm text-[#1F7A3D]">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('kiosk.aiGenerating')}
        </div>
      )}

      {complete ? (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-[#1F7A3D]/10 border border-[#1F7A3D]/30 text-[#1F7A3D] text-sm">
          <CheckCircle2 className="w-5 h-5" /> {t('kiosk.aiComplete')}
        </div>
      ) : question && !loading && (
        <form onSubmit={submitAnswer} className="space-y-4">
          <label className="block text-sm font-bold text-[#142618]" htmlFor="ai-follow-up-answer">
            {question.question_text}
          </label>
          <textarea
            id="ai-follow-up-answer"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            rows={3}
            placeholder={t('kiosk.aiPlaceholder')}
            className="w-full rounded-xl bg-[#FFFFFF] border border-[#EFEAD5] p-3 text-sm text-[#142618] outline-none focus:border-[#4EBD3E]"
          />
          <button
            type="submit"
            disabled={!answer.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4EBD3E] text-[#142618] font-bold text-xs disabled:bg-[#F7F4E1] disabled:text-[#526857]"
          >
            <Send className="w-4 h-4" /> {t('kiosk.aiSave')}
          </button>
        </form>
      )}
    </div>
  );
}
