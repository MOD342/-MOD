import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  ShieldAlert,
  X,
  Lightbulb,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Sparkles,
  BookOpen,
  Tv,
  Lock,
} from 'lucide-react';
import ViewportPortal from './ViewportPortal';
import {
  type AntiCheatMediaType,
  type AntiCheatQuestion,
  type AntiCheatLockStatus,
  buildLocalAntiCheatQuestions,
  shuffleQuestionOptions,
  getAntiCheatLockStatus,
  recordAntiCheatFailure,
  recordAntiCheatSuccess,
  formatCooldownMmSs,
  getRequiredAntiCheatQuestionCount,
} from '../utils/antiCheatEngine';

interface AntiCheatModalProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  mediaType: AntiCheatMediaType;
  mediaId: string;
  title: string;
  englishTitle?: string;
  season?: number;
  totalCount?: number;
  synopsis?: string;
  characters?: string[];
  genres?: string[];
  rewardXp: number;
  rewardCoins: number;
  hintCount?: number;
  onUseHint?: () => Promise<boolean>;
  onPassed: () => void;
  onSkipWithoutReward: () => void;
}

const READ_GUARD_SECONDS = 2.5;
const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];

export default function AntiCheatModal({
  open,
  onClose,
  userId,
  mediaType,
  mediaId,
  title,
  englishTitle,
  season = 1,
  totalCount,
  synopsis,
  characters,
  genres,
  rewardXp,
  rewardCoins,
  hintCount = 0,
  onUseHint,
  onPassed,
  onSkipWithoutReward,
}: AntiCheatModalProps) {
  const requiredCount = useMemo(
    () => getRequiredAntiCheatQuestionCount(totalCount),
    [totalCount],
  );

  const [questions, setQuestions] = useState<AntiCheatQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [answerState, setAnswerState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [verifying, setVerifying] = useState(false);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [hintUsedForCurrent, setHintUsedForCurrent] = useState(false);
  const [usingHint, setUsingHint] = useState(false);
  const [hintNotice, setHintNotice] = useState<string | null>(null);
  const [localHintCount, setLocalHintCount] = useState(hintCount);
  const [lockStatus, setLockStatus] = useState<AntiCheatLockStatus>({
    locked: false,
    remainingMs: 0,
    strikes: 0,
    lockLevel: 0,
    lockedUntil: 0,
  });
  const [readGuardRemaining, setReadGuardRemaining] = useState(0);
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLocalHintCount(Math.max(0, Number(hintCount) || 0));
  }, [hintCount]);

  const clearAdvanceTimer = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  useEffect(() => () => clearAdvanceTimer(), []);

  const refreshLock = useCallback(() => {
    const status = getAntiCheatLockStatus(userId, mediaType, mediaId);
    setLockStatus(status);
    return status;
  }, [userId, mediaType, mediaId]);

  // Live countdown when locked out
  useEffect(() => {
    if (!open || !lockStatus.locked) return;
    const id = window.setInterval(() => {
      const next = getAntiCheatLockStatus(userId, mediaType, mediaId);
      setLockStatus(next);
    }, 500);
    return () => window.clearInterval(id);
  }, [open, lockStatus.locked, userId, mediaType, mediaId]);

  const loadQuestions = useCallback(async () => {
    clearAdvanceTimer();
    setLoading(true);
    setError('');
    setSelectedIdx(null);
    setAnswerState('idle');
    setEliminatedIndices([]);
    setHintUsedForCurrent(false);
    setHintNotice(null);
    setCurrentIdx(0);

    const requestPayload = {
      title,
      englishTitle,
      mediaType,
      season,
      totalCount,
      synopsis,
      characters,
      genres,
    };

    const ensureShuffledList = (rawList: any[]): AntiCheatQuestion[] => {
      const cleaned = rawList
        .filter(
          (q) =>
            q &&
            typeof q.question === 'string' &&
            q.question.trim().length > 5 &&
            Array.isArray(q.options) &&
            q.options.length >= 2,
        )
        .map((q) =>
          shuffleQuestionOptions({
            id: q.id,
            question: String(q.question).replace(/<[^>]*>/g, '').trim(),
            options: q.options.slice(0, 4).map((o: any) => String(o || '').trim()),
            correct: Number(q.correct) || 0,
            difficulty: q.difficulty,
            hint: q.hint,
          }),
        );
      return cleaned;
    };

    try {
      const qs = new URLSearchParams();
      qs.set('title', String(title || ''));
      if (englishTitle) qs.set('englishTitle', String(englishTitle));
      qs.set('mediaType', mediaType);
      qs.set('season', String(Math.max(1, Number(season || 1))));
      if (totalCount && totalCount > 0) {
        qs.set(mediaType === 'manga' ? 'chaptersCount' : 'episodesCount', String(totalCount));
      }
      if (synopsis) qs.set('synopsis', String(synopsis).slice(0, 600));
      if (Array.isArray(characters) && characters.length > 0) {
        qs.set('characters', characters.slice(0, 8).filter(Boolean).join(', '));
      }
      if (Array.isArray(genres) && genres.length > 0) {
        qs.set('genres', genres.slice(0, 6).filter(Boolean).join(', '));
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 9500);
      const res = await fetch(`/api/ai/anti-cheat?${qs.toString()}`, {
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      const json = await res.json();
      let pool: AntiCheatQuestion[] = [];
      if (json?.success) {
        const isServerVerified = Boolean(json.verifyOnServer && json.bankKey);
        const rawList =
          Array.isArray(json.questions) && json.questions.length > 0
            ? json.questions
            : json.data
            ? [json.data]
            : [];
        if (isServerVerified) {
          pool = rawList
            .filter(
              (q: any) =>
                q &&
                typeof q.question === 'string' &&
                q.question.trim().length > 5 &&
                Array.isArray(q.options) &&
                q.options.length >= 2,
            )
            .map((q: any) => ({
              id: String(q.id || ''),
              question: String(q.question).replace(/<[^>]*>/g, '').trim(),
              options: q.options.slice(0, 4).map((o: any) => String(o || '').trim()),
              verifyOnServer: true,
              bankKey: String(q.bankKey || json.bankKey),
              difficulty: q.difficulty || 'hard',
            }));
        } else {
          pool = ensureShuffledList(rawList);
        }
      }

      if (pool.length < requiredCount) {
        const local = buildLocalAntiCheatQuestions(requestPayload);
        const existingTexts = new Set(pool.map((p) => p.question));
        for (const q of local) {
          if (!existingTexts.has(q.question)) {
            pool.push(q);
            existingTexts.add(q.question);
          }
          if (pool.length >= Math.max(requiredCount, 3)) break;
        }
      }

      if (pool.length === 0) {
        pool = buildLocalAntiCheatQuestions(requestPayload);
      }
      setQuestions(pool);
    } catch {
      const local = buildLocalAntiCheatQuestions(requestPayload);
      if (local.length > 0) {
        setQuestions(local);
      } else {
        setError('تعذّر تجهيز أسئلة التحقق حالياً. حاول مرة أخرى بعد لحظات.');
      }
    } finally {
      setLoading(false);
    }
  }, [title, englishTitle, mediaType, season, totalCount, synopsis, characters, genres, requiredCount]);

  // Trigger fetch & lock check on modal open
  useEffect(() => {
    if (!open) {
      clearAdvanceTimer();
      return;
    }
    const status = refreshLock();
    if (!status.locked) {
      void loadQuestions();
    } else {
      setQuestions([]);
    }
  }, [open, refreshLock, loadQuestions]);

  // Reload fresh questions automatically when lockout expires while modal is open
  const prevLockedRef = useRef(false);
  useEffect(() => {
    if (open && prevLockedRef.current && !lockStatus.locked && questions.length === 0 && !loading) {
      void loadQuestions();
    }
    prevLockedRef.current = lockStatus.locked;
  }, [open, lockStatus.locked, questions.length, loading, loadQuestions]);

  const currentQuestion = questions[currentIdx] || null;

  // 2.5s anti-speed-click guard when a new question appears
  useEffect(() => {
    if (!open || loading || lockStatus.locked || !currentQuestion || answerState !== 'idle') {
      setReadGuardRemaining(0);
      return;
    }
    const startedAt = Date.now();
    setReadGuardRemaining(READ_GUARD_SECONDS);
    const id = window.setInterval(() => {
      const left = Math.max(0, READ_GUARD_SECONDS - (Date.now() - startedAt) / 1000);
      setReadGuardRemaining(left);
      if (left <= 0) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [open, loading, lockStatus.locked, currentIdx, currentQuestion?.id, answerState]);

  const handleUseHintBooster = async () => {
    if (!currentQuestion || hintUsedForCurrent || usingHint || verifying || answerState !== 'idle') return;
    if (localHintCount <= 0 || !onUseHint) return;
    setUsingHint(true);
    setHintNotice(null);
    try {
      const ok = await onUseHint();
      if (!ok) {
        setHintNotice('تعذّر خصم التلميح الآن، حاول مرة أخرى.');
        return;
      }

      let toRemove: number[] = [];
      if (currentQuestion.verifyOnServer && currentQuestion.bankKey) {
        const res = await fetch('/api/ai/anti-cheat/hint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bankKey: currentQuestion.bankKey,
            questionId: currentQuestion.id,
            options: currentQuestion.options,
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.success && Array.isArray(data.removeIndices)) {
          toRemove = data.removeIndices.filter(
            (idx: any) => typeof idx === 'number' && idx >= 0 && idx < currentQuestion.options.length && !eliminatedIndices.includes(idx),
          );
        }
      } else if (typeof currentQuestion.correct === 'number') {
        const wrongIndices = currentQuestion.options
          .map((_, i) => i)
          .filter((i) => i !== currentQuestion.correct && !eliminatedIndices.includes(i));
        for (let i = wrongIndices.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [wrongIndices[i], wrongIndices[j]] = [wrongIndices[j], wrongIndices[i]];
        }
        toRemove = wrongIndices.slice(0, Math.min(2, Math.max(0, wrongIndices.length - 1)));
      }

      if (toRemove.length > 0) {
        setEliminatedIndices((prev) => [...prev, ...toRemove]);
      }
      setHintUsedForCurrent(true);
      setLocalHintCount((c) => Math.max(0, c - 1));
      setHintNotice('تم حذف خيارين خاطئين باستخدام تلميحك!');
    } catch {
      setHintNotice('حدث خطأ أثناء تفعيل التلميح.');
    } finally {
      setUsingHint(false);
    }
  };

  const handleSelectOption = async (idx: number) => {
    if (!currentQuestion || answerState !== 'idle' || verifying || lockStatus.locked) return;
    if (readGuardRemaining > 0.05) return;
    if (eliminatedIndices.includes(idx)) return;

    setSelectedIdx(idx);
    let isCorrect = false;

    if (currentQuestion.verifyOnServer && currentQuestion.bankKey) {
      setVerifying(true);
      try {
        const res = await fetch('/api/ai/anti-cheat/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bankKey: currentQuestion.bankKey,
            questionId: currentQuestion.id,
            selectedOption: currentQuestion.options[idx],
          }),
        });
        const data = await res.json().catch(() => null);
        if (!data?.success || data.found === false) {
          setSelectedIdx(null);
          void loadQuestions();
          return;
        }
        isCorrect = Boolean(data.correct);
      } catch {
        setSelectedIdx(null);
        setError('تعذّر التحقق من الإجابة، تأكد من الاتصال بالإنترنت وأعد المحاولة.');
        return;
      } finally {
        setVerifying(false);
      }
    } else {
      isCorrect = idx === currentQuestion.correct;
    }

    if (isCorrect) {
      setAnswerState('correct');
      const isLastQuestion = currentIdx + 1 >= Math.min(requiredCount, questions.length);
      clearAdvanceTimer();
      advanceTimerRef.current = window.setTimeout(() => {
        if (isLastQuestion) {
          recordAntiCheatSuccess(userId, mediaType, mediaId);
          onPassed();
        } else {
          setCurrentIdx((prev) => prev + 1);
          setSelectedIdx(null);
          setAnswerState('idle');
          setEliminatedIndices([]);
          setHintUsedForCurrent(false);
          setHintNotice(null);
        }
      }, 650);
    } else {
      setAnswerState('wrong');
      const updatedLock = recordAntiCheatFailure(userId, mediaType, mediaId);
      setLockStatus(updatedLock);
      clearAdvanceTimer();
      advanceTimerRef.current = window.setTimeout(() => {
        if (updatedLock.locked) {
          setQuestions([]);
          setSelectedIdx(null);
          setAnswerState('idle');
        } else {
          // Force a fresh shuffled question set on wrong answer so memorization fails
          void loadQuestions();
        }
      }, 950);
    }
  };

  const isManga = mediaType === 'manga';
  const unitLabel = isManga ? 'فصل' : 'حلقة';
  const seasonLabel = !isManga && season > 1 ? ` (الموسم ${season})` : '';
  const totalSteps = Math.max(1, Math.min(requiredCount, questions.length || requiredCount));
  const strikesUntilLock = 3 - (lockStatus.strikes % 3);

  return (
    <ViewportPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            dir="rtl"
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 bg-black/85 z-[165] flex items-center justify-center p-4 backdrop-blur-md font-sans"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-app-surface shadow-2xl border border-app-border relative"
            >
              {/* Accent top bar */}
              <div
                className={`h-1.5 w-full ${
                  lockStatus.locked
                    ? 'bg-gradient-to-l from-red-600 via-rose-500 to-orange-500'
                    : isManga
                    ? 'bg-gradient-to-l from-amber-400 via-orange-500 to-rose-500'
                    : 'bg-gradient-to-l from-rose-500 via-red-500 to-amber-500'
                }`}
              />

              {/* Header */}
              <div className="p-4 border-b border-app-border flex items-center justify-between gap-3 bg-app-canvas/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      lockStatus.locked
                        ? 'bg-red-500/15 text-red-400'
                        : isManga
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {lockStatus.locked ? <Lock size={19} /> : <ShieldCheck size={20} />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-app-text flex items-center gap-1.5">
                      <span>نظام التحقق ومنع الغش</span>
                      {isManga ? (
                        <BookOpen size={13} className="text-amber-400 shrink-0" />
                      ) : (
                        <Tv size={13} className="text-rose-400 shrink-0" />
                      )}
                    </h3>
                    <p className="text-[11px] font-bold text-app-muted truncate">
                      {title}
                      {seasonLabel}
                      {totalCount && totalCount > 0 ? ` • ${totalCount} ${unitLabel}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="w-9 h-9 rounded-xl bg-app-surface-2 hover:bg-app-surface-3 flex items-center justify-center text-app-muted hover:text-app-text transition shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {/* Reward & progress summary */}
                <div className="flex items-center justify-between gap-2 bg-app-surface-2/80 rounded-2xl px-3.5 py-2.5 border border-app-border/60">
                  <div className="flex items-center gap-2 text-[11px] font-black">
                    <Sparkles size={14} className="text-amber-400 shrink-0" />
                    <span className="text-amber-400">+{rewardXp} XP</span>
                    <span className="text-app-muted">•</span>
                    <span className="text-emerald-400">+{rewardCoins} كوينز</span>
                  </div>
                  {!lockStatus.locked && (
                    <span className="text-[11px] font-black text-app-text bg-app-canvas px-2.5 py-1 rounded-xl border border-app-border/70">
                      السؤال {Math.min(currentIdx + 1, totalSteps)} / {totalSteps}
                    </span>
                  )}
                </div>

                {/* Progress dots */}
                {!lockStatus.locked && totalSteps > 1 && (
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalSteps }).map((_, i) => (
                      <div
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                          i < currentIdx || (i === currentIdx && answerState === 'correct')
                            ? 'bg-emerald-500'
                            : i === currentIdx
                            ? isManga
                              ? 'bg-amber-400'
                              : 'bg-rose-500'
                            : 'bg-app-surface-3'
                        }`}
                      />
                    ))}
                  </div>
                )}

                {/* Lockout state */}
                {lockStatus.locked ? (
                  <div className="rounded-2xl bg-red-500/10 border border-red-500/25 p-5 text-center space-y-3">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 flex items-center justify-center text-red-400">
                      <ShieldAlert size={28} />
                    </div>
                    <h4 className="text-sm font-black text-red-400">
                      تم تعليق الاختبار مؤقتاً لحماية المكافآت
                    </h4>
                    <p className="text-xs font-bold text-app-muted leading-relaxed">
                      بسبب عدة محاولات خاطئة متتالية، يرجى الانتظار قبل إعادة المحاولة لهذا {isManga ? 'العمل' : 'الأنمي'}.
                    </p>
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-app-canvas border border-red-500/30 font-mono text-lg font-black text-red-400">
                      <Clock size={18} />
                      <span>{formatCooldownMmSs(lockStatus.remainingMs)}</span>
                    </div>
                    <p className="text-[10px] font-bold text-app-muted">
                      تزداد مدة الانتظار تدريجياً مع تكرار الإجابات الخاطئة (30 ث ← 2 د ← 5 د ← 15 د).
                    </p>
                  </div>
                ) : loading ? (
                  <div className="flex flex-col items-center py-8 gap-3">
                    <Loader2 size={32} className={`animate-spin ${isManga ? 'text-amber-400' : 'text-rose-400'}`} />
                    <p className="text-xs font-bold text-app-muted text-center">
                      جاري تجهيز أسئلة التحقق العميقة من {isManga ? 'قراءة العمل' : `مشاهدة الموسم ${season}`}...
                    </p>
                  </div>
                ) : error ? (
                  <div className="text-center py-5 space-y-3">
                    <p className="text-xs font-bold text-red-400">{error}</p>
                    <button
                      type="button"
                      onClick={() => void loadQuestions()}
                      className="w-full py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-black transition cursor-pointer"
                    >
                      إعادة المحاولة
                    </button>
                  </div>
                ) : currentQuestion ? (
                  <div className="space-y-3.5">
                    {/* Strikes warning banner */}
                    {lockStatus.strikes > 0 && answerState === 'idle' && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-400">
                        <ShieldAlert size={14} className="shrink-0" />
                        <span>
                          محاولات خاطئة مسجلة ({lockStatus.strikes}) — تبقى{' '}
                          <strong>{strikesUntilLock}</strong> {strikesUntilLock === 1 ? 'محاولة' : 'محاولات'} قبل القفل المؤقت.
                        </span>
                      </div>
                    )}

                    {/* Question card */}
                    <div className="rounded-2xl bg-app-canvas border border-app-border p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${
                            isManga
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {isManga ? 'إثبات القراءة الكاملة' : 'إثبات المشاهدة الكاملة'}
                        </span>
                        {readGuardRemaining > 0.05 && answerState === 'idle' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-app-muted">
                            <Clock size={11} />
                            اقرأ السؤال ({Math.ceil(readGuardRemaining)}ث)
                          </span>
                        )}
                      </div>
                      <p className="text-sm leading-relaxed font-black text-app-text">
                        {currentQuestion.question}
                      </p>
                    </div>

                    {/* Hint booster bar */}
                    {onUseHint && (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleUseHintBooster()}
                          disabled={localHintCount <= 0 || hintUsedForCurrent || usingHint || answerState !== 'idle'}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed border ${
                            hintUsedForCurrent
                              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                              : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-400'
                          }`}
                        >
                          {usingHint ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Lightbulb size={13} />
                          )}
                          <span>
                            {hintUsedForCurrent
                              ? 'تم حذف خيارين خاطئين'
                              : `استخدم تلميحاً (رصيدك: ${localHintCount})`}
                          </span>
                        </button>
                        {hintNotice && (
                          <span className="text-[10px] font-bold text-emerald-400 truncate">
                            {hintNotice}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Options */}
                    <div className="space-y-2">
                      {currentQuestion.options.map((opt, idx) => {
                        const isEliminated = eliminatedIndices.includes(idx);
                        const isSelected = selectedIdx === idx;
                        const isCorrectOpt =
                          typeof currentQuestion.correct === 'number' && idx === currentQuestion.correct;
                        const isGuardActive = readGuardRemaining > 0.05 && answerState === 'idle';

                        let styleClass =
                          'bg-app-surface-2 hover:bg-app-surface-3 border-app-border text-app-text';
                        if (isEliminated) {
                          styleClass =
                            'bg-app-canvas/40 border-app-border/40 text-app-muted/40 line-through opacity-45 cursor-not-allowed';
                        } else if (verifying && isSelected) {
                          styleClass =
                            'bg-amber-500/10 border-amber-500/40 text-amber-400';
                        } else if (answerState === 'correct' && isSelected) {
                          styleClass =
                            'bg-emerald-500/15 border-emerald-500 text-emerald-400';
                        } else if (answerState === 'wrong' && isSelected) {
                          styleClass =
                            'bg-red-500/15 border-red-500 text-red-400';
                        } else if (answerState === 'wrong' && isCorrectOpt) {
                          styleClass =
                            'bg-app-surface-2 border-app-border text-app-text opacity-70';
                        }

                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={isEliminated || verifying || answerState !== 'idle' || isGuardActive}
                            onClick={() => void handleSelectOption(idx)}
                            className={`w-full text-right p-3 rounded-2xl border transition flex items-center gap-3 cursor-pointer disabled:cursor-not-allowed active:scale-[0.99] ${styleClass} ${
                              isGuardActive && !isEliminated ? 'opacity-70' : ''
                            }`}
                          >
                            <span className="w-7 h-7 rounded-xl bg-app-canvas/80 border border-app-border/70 flex items-center justify-center text-xs font-black shrink-0">
                              {OPTION_LETTERS[idx] || idx + 1}
                            </span>
                            <span className="flex-1 text-xs font-bold leading-snug">{opt}</span>
                            {verifying && isSelected && (
                              <Loader2 size={16} className="text-amber-400 animate-spin shrink-0" />
                            )}
                            {answerState === 'correct' && isSelected && (
                              <CheckCircle2 size={17} className="text-emerald-400 shrink-0" />
                            )}
                            {answerState === 'wrong' && isSelected && (
                              <XCircle size={17} className="text-red-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {answerState === 'correct' && (
                      <div className="flex items-center justify-center gap-2 text-xs font-black text-emerald-400 py-1">
                        <CheckCircle2 size={15} />
                        <span>
                          {currentIdx + 1 >= totalSteps
                            ? 'أحسنت! جاري تسجيل الإكمال ومنح المكافآت...'
                            : 'إجابة صحيحة! الانتقال للسؤال التالي...'}
                        </span>
                      </div>
                    )}
                    {answerState === 'wrong' && (
                      <div className="flex items-center justify-center gap-2 text-xs font-black text-red-400 py-1">
                        <XCircle size={15} />
                        <span>إجابة غير صحيحة! سيتم استبدال السؤال.</span>
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Honest skip without reward */}
                <div className="pt-3 border-t border-app-border">
                  <button
                    type="button"
                    onClick={onSkipWithoutReward}
                    className="w-full py-2.5 px-3 rounded-xl bg-app-surface-2 hover:bg-app-surface-3 text-[11px] font-bold text-app-muted hover:text-app-text transition cursor-pointer"
                  >
                    {isManga
                      ? 'قرأته سابقاً / إضافة للقائمة بدون مكافأة'
                      : 'شاهدته سابقاً / إضافة للقائمة بدون مكافأة'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ViewportPortal>
  );
}
