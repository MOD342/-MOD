import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ImagePlus,
  Sparkles,
  BarChart3,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
  AlertCircle,
  Send,
  Star,
} from 'lucide-react';
import {
  COMMUNITY_CATEGORIES,
  MAX_POLL_OPTIONS,
  MAX_POLL_OPTION_LEN,
  MAX_POST_CONTENT_LEN,
  MAX_POST_IMAGES,
  checkR2MediaStatus,
  createCommunityPost,
  getLinkedWorkKindLabel,
  uploadCompressedCommunityImage,
  type CommunityPost,
  type CommunityPostCategory,
  type CommunityPostImage,
  type LinkedWork,
} from '../services/communityService';
import {
  compressCommunityImage,
  type CompressedImageResult,
} from '../utils/imageCompression';
import CommunityWorkPickerModal from './CommunityWorkPickerModal';
import MentionAutocompletePopup from './MentionAutocompletePopup';
import {
  applyMentionSelection,
  detectActiveMention,
  type ActiveMentionToken,
  type MentionUserCandidate,
} from '../services/mentionsService';

interface CommunityPostComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (post: CommunityPost) => void;
  currentUser: {
    uid: string;
    displayName: string;
    photoURL: string;
    frame?: string | null;
    title?: string | null;
    badge?: string | null;
    role?: string | null;
  };
}

interface TemplateDraft {
  title: string;
  body: string;
  extra: string;
  pros: string;
  cons: string;
  rating: number | null;
}

const EMPTY_TEMPLATE_DRAFT: TemplateDraft = {
  title: '',
  body: '',
  extra: '',
  pros: '',
  cons: '',
  rating: null,
};

const CATEGORY_TEMPLATE_META: Record<
  CommunityPostCategory,
  { badge: string; hint: string; requireWork?: boolean; autoSpoiler?: boolean }
> = {
  discussion: {
    badge: 'قالب النقاش',
    hint: 'طرح منظم يسهّل تفاعل الأعضاء في التعليقات.',
  },
  review: {
    badge: 'قالب المراجعة',
    hint: 'اربط العمل وحدد تقييمك وإيجابياته وسلبياته.',
    requireWork: true,
  },
  recommendation: {
    badge: 'قالب التوصية',
    hint: 'اربط العمل ووضح لمن يناسبه ولماذا تنصح به.',
    requireWork: true,
  },
  question: {
    badge: 'قالب السؤال',
    hint: 'اكتب سؤالك بوضوح مع أي تفاصيل تساعد على الإجابة.',
  },
  theory: {
    badge: 'قالب النظرية',
    hint: 'قسّم نظريتك والأدلة الداعمة لها. تم تفعيل تحذير الحرق تلقائياً.',
    autoSpoiler: true,
  },
};

function composeTemplateContent(category: CommunityPostCategory, d: TemplateDraft): string {
  const parts: string[] = [];
  const t = d.title.trim();
  const b = d.body.trim();
  const ex = d.extra.trim();
  const pros = d.pros.trim();
  const cons = d.cons.trim();

  if (category === 'discussion') {
    if (t) parts.push(`📌 ${t}`);
    if (b) parts.push(b);
    if (ex) parts.push(`💬 سؤال للنقاش:\n${ex}`);
  } else if (category === 'review') {
    if (d.rating !== null) parts.push(`⭐ التقييم: ${d.rating}/10`);
    if (pros) parts.push(`✅ الإيجابيات:\n${pros}`);
    if (cons) parts.push(`⚠️ السلبيات:\n${cons}`);
    if (b) parts.push(`📝 الخلاصة:\n${b}`);
  } else if (category === 'recommendation') {
    if (ex) parts.push(`🎯 لمن يناسبه:\n${ex}`);
    if (b) parts.push(`✨ سبب التوصية:\n${b}`);
  } else if (category === 'question') {
    if (t) parts.push(`❓ ${t}`);
    if (b) parts.push(`🔎 التفاصيل:\n${b}`);
  } else if (category === 'theory') {
    if (t) parts.push(`🧠 نظرية: ${t}`);
    if (b) parts.push(b);
    if (ex) parts.push(`🔍 الأدلة والتلميحات:\n${ex}`);
  }

  return parts.join('\n\n').slice(0, MAX_POST_CONTENT_LEN);
}

export default function CommunityPostComposerModal({
  open,
  onClose,
  onCreated,
  currentUser,
}: CommunityPostComposerModalProps) {
  const [category, setCategory] = useState<CommunityPostCategory>('discussion');
  const [draft, setDraft] = useState<TemplateDraft>(EMPTY_TEMPLATE_DRAFT);
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [linkedWork, setLinkedWork] = useState<LinkedWork | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mentionToken, setMentionToken] = useState<ActiveMentionToken | null>(null);
  const explicitMentionsRef = useRef<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  const [images, setImages] = useState<CompressedImageResult[]>([]);
  const [compressingImage, setCompressingImage] = useState(false);
  const [r2Configured, setR2Configured] = useState<boolean | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    void checkR2MediaStatus().then((st) => setR2Configured(st.configured));
  }, [open]);

  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, []);

  if (!open) return null;

  const templateMeta = CATEGORY_TEMPLATE_META[category];
  const compiledContent = composeTemplateContent(category, draft);

  const handleCategoryChange = (nextCategory: CommunityPostCategory) => {
    setCategory(nextCategory);
    setError('');
    setMentionToken(null);
    if (CATEGORY_TEMPLATE_META[nextCategory].autoSpoiler) {
      setIsSpoiler(true);
    }
  };

  const resetAndClose = () => {
    images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setImages([]);
    setDraft(EMPTY_TEMPLATE_DRAFT);
    setLinkedWork(null);
    setIsSpoiler(false);
    setShowPoll(false);
    setPollOptions(['', '']);
    setCategory('discussion');
    setMentionToken(null);
    setError('');
    onClose();
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (selected.length === 0) return;

    const remaining = MAX_POST_IMAGES - images.length;
    if (remaining <= 0) {
      setError(`الحد الأقصى ${MAX_POST_IMAGES} صور في كل منشور.`);
      return;
    }

    setError('');
    setCompressingImage(true);
    try {
      const next: CompressedImageResult[] = [];
      for (const file of selected.slice(0, remaining)) {
        const compressed = await compressCommunityImage(file);
        next.push(compressed);
      }
      setImages((prev) => [...prev, ...next]);
    } catch (err: any) {
      setError(err?.message || 'تعذر معالجة الصورة المختارة.');
    } finally {
      setCompressingImage(false);
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || compressingImage) return;

    const cleanPoll = showPoll
      ? pollOptions.map((o) => o.trim()).filter(Boolean)
      : [];

    if (showPoll && cleanPoll.length < 2) {
      setError('أدخل خيارين على الأقل للتصويت أو ألغِ التصويت.');
      return;
    }

    if (category === 'discussion') {
      if (!draft.title.trim()) {
        setError('اكتب عنوان النقاش أولاً.');
        return;
      }
      if (!draft.body.trim()) {
        setError('اكتب رأيك أو طرحك للنقاش.');
        return;
      }
    } else if (category === 'review') {
      if (!linkedWork) {
        setError('اختر العمل الذي تريد مراجعته أولاً.');
        return;
      }
      if (draft.rating === null) {
        setError('حدد تقييمك للعمل من 1 إلى 10.');
        return;
      }
      if (!draft.body.trim()) {
        setError('اكتب خلاصة المراجعة قبل النشر.');
        return;
      }
    } else if (category === 'recommendation') {
      if (!linkedWork) {
        setError('اختر العمل الذي تريد التوصية به أولاً.');
        return;
      }
      if (!draft.body.trim()) {
        setError('وضح سبب توصيتك بهذا العمل.');
        return;
      }
    } else if (category === 'question') {
      if (!draft.title.trim()) {
        setError('اكتب سؤالك المباشر أولاً.');
        return;
      }
    } else if (category === 'theory') {
      if (!draft.title.trim()) {
        setError('اكتب عنوان النظرية أولاً.');
        return;
      }
      if (!draft.body.trim()) {
        setError('اكتب نص النظرية قبل النشر.');
        return;
      }
    }

    const finalContent = composeTemplateContent(category, draft);
    if (!finalContent.trim() && !linkedWork && images.length === 0 && cleanPoll.length < 2) {
      setError('أكمل حقول القالب قبل النشر.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const uploadedImages: CommunityPostImage[] = [];
      if (images.length > 0) {
        if (r2Configured === false) {
          throw new Error(
            'تخزين الصور (Cloudflare R2) غير مرتبط بعد — يمكنك النشر بدون صور حالياً ريثما يتم ربط الـ Bucket.',
          );
        }
        for (const img of images) {
          const uploaded = await uploadCompressedCommunityImage(img.file);
          uploadedImages.push({
            ...uploaded,
            width: img.width,
            height: img.height,
          });
        }
      }

      const created = await createCommunityPost({
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        authorAvatar: currentUser.photoURL,
        authorFrame: currentUser.frame,
        authorTitle: currentUser.title,
        authorBadge: currentUser.badge,
        authorRole: currentUser.role,
        category,
        content: finalContent,
        isSpoiler,
        linkedWork,
        images: uploadedImages,
        pollOptions: showPoll ? cleanPoll : undefined,
        explicitMentions: explicitMentionsRef.current,
      });

      explicitMentionsRef.current = {};
      setMentionToken(null);
      onCreated(created);
      resetAndClose();
    } catch (err: any) {
      setError(err?.message || 'تعذر نشر المنشور حالياً، حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const primaryFieldLabel =
    category === 'review'
      ? 'الخلاصة النهائية *'
      : category === 'recommendation'
      ? 'لماذا أنصح بهذا العمل؟ *'
      : category === 'question'
      ? 'تفاصيل إضافية (اختياري)'
      : category === 'theory'
      ? 'نص النظرية *'
      : 'رأيك وطرحك *';

  const primaryPlaceholder =
    category === 'review'
      ? 'لخّص انطباعك النهائي... اكتب @ للإشارة إلى عضو'
      : category === 'recommendation'
      ? 'اشرح بإيجاز ما يميّز العمل بدون حرق... اكتب @ للإشارة'
      : category === 'question'
      ? 'أضف سياقاً أو الحلقة/الفصل المعني... اكتب @ للإشارة'
      : category === 'theory'
      ? 'اشرح نظريتك بوضوح وتسلسل... اكتب @ للإشارة'
      : 'شارك وجهة نظرك وحجتك... اكتب @ للإشارة إلى عضو';

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
        dir="rtl"
        onClick={resetAndClose}
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-xl max-h-[90vh] bg-app-surface text-white rounded-t-3xl sm:rounded-3xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
            <h2 className="text-base font-black text-white">منشور جديد في المجتمع</h2>
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-app-surface-2 hover:bg-rose-600/20 text-neutral-300 hover:text-rose-500 flex items-center justify-center transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* التصنيف */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {COMMUNITY_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategoryChange(cat.id)}
                      className={`min-h-[34px] px-3 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 ${
                        active
                          ? `${cat.activeClass} shadow-sm`
                          : 'bg-app-surface-2 text-neutral-300 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-app-surface-2 border border-white/5 text-[11px] font-bold text-neutral-300">
                <span>{templateMeta.hint}</span>
                <span className="text-purple-400 font-black shrink-0">{templateMeta.badge}</span>
              </div>
            </div>

            {/* حقول القالب المنظمة حسب نوع المنشور */}
            <div className="space-y-3">
              {templateMeta.requireWork && !linkedWork && (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="w-full min-h-[46px] px-3.5 rounded-2xl bg-purple-600/15 hover:bg-purple-600/25 border border-dashed border-purple-500/60 text-purple-200 text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Sparkles size={15} className="text-purple-400" />
                  <span>
                    {category === 'review'
                      ? 'اختر العمل الذي تريد مراجعته (مطلوب) *'
                      : 'اختر العمل الذي تريد التوصية به (مطلوب) *'}
                  </span>
                </button>
              )}

              {(category === 'discussion' || category === 'question' || category === 'theory') && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-black text-neutral-300 px-1">
                    {category === 'question'
                      ? 'السؤال المباشر *'
                      : category === 'theory'
                      ? 'عنوان النظرية *'
                      : 'عنوان النقاش *'}
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value.slice(0, 140) }))}
                    dir="auto"
                    placeholder={
                      category === 'question'
                        ? 'مثال: ما أفضل ترتيب لمشاهدة سلسلة Fate؟'
                        : category === 'theory'
                        ? 'مثال: سر القوة الحقيقية في المشهد الأخير'
                        : 'مثال: هل تحولت النهاية إلى نقطة قوة أم ضعف؟'
                    }
                    className="w-full bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                </div>
              )}

              {category === 'review' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[11px] font-black text-neutral-300">التقييم من 10 *</label>
                      {draft.rating !== null && (
                        <span className="text-xs font-black text-amber-400 flex items-center gap-1">
                          <Star size={12} className="fill-current" />
                          {draft.rating}/10
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                        const active = draft.rating === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setDraft((prev) => ({ ...prev, rating: num }))}
                            className={`h-9 rounded-xl text-xs font-black transition cursor-pointer border ${
                              active
                                ? 'bg-amber-500 border-amber-400 text-neutral-950 shadow-sm'
                                : 'bg-app-surface-2 border-white/10 text-neutral-300 hover:border-amber-500/50 hover:text-white'
                            }`}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-black text-emerald-400 px-1">الإيجابيات</label>
                      <textarea
                        value={draft.pros}
                        onChange={(e) => setDraft((prev) => ({ ...prev, pros: e.target.value.slice(0, 600) }))}
                        rows={3}
                        dir="auto"
                        placeholder="مثال: الإخراج، تطور الشخصيات، الموسيقى..."
                        className="w-full resize-none bg-app-surface-2 border border-white/10 focus:border-emerald-500 rounded-2xl p-3 text-xs text-white placeholder:text-neutral-500 focus:outline-none leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-black text-rose-400 px-1">السلبيات</label>
                      <textarea
                        value={draft.cons}
                        onChange={(e) => setDraft((prev) => ({ ...prev, cons: e.target.value.slice(0, 600) }))}
                        rows={3}
                        dir="auto"
                        placeholder="مثال: بطء البداية، حشو بعض الحلقات..."
                        className="w-full resize-none bg-app-surface-2 border border-white/10 focus:border-rose-500 rounded-2xl p-3 text-xs text-white placeholder:text-neutral-500 focus:outline-none leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              )}

              {category === 'recommendation' && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-black text-neutral-300 px-1">لمن يناسبه؟ / الأجواء</label>
                  <input
                    type="text"
                    value={draft.extra}
                    onChange={(e) => setDraft((prev) => ({ ...prev, extra: e.target.value.slice(0, 180) }))}
                    dir="auto"
                    placeholder="مثال: محبي الغموض النفسي والإيقاع السريع"
                    className="w-full bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                </div>
              )}

              {/* الحقل الأساسي مع دعم @mention */}
              <div className="space-y-1.5 relative">
                <label className="block text-[11px] font-black text-neutral-300 px-1">
                  {primaryFieldLabel}
                </label>
                <MentionAutocompletePopup
                  queryText={mentionToken ? mentionToken.query : null}
                  excludeUid={currentUser.uid}
                  positionClassName="top-full mt-1 right-0 left-0"
                  onSelect={(candidate: MentionUserCandidate) => {
                    if (!mentionToken) return;
                    const { nextText, nextCursor } = applyMentionSelection(draft.body, mentionToken, candidate);
                    explicitMentionsRef.current[candidate.handle.toLowerCase()] = candidate.uid;
                    explicitMentionsRef.current[candidate.displayName.toLowerCase()] = candidate.uid;
                    setDraft((prev) => ({ ...prev, body: nextText.slice(0, MAX_POST_CONTENT_LEN) }));
                    setMentionToken(null);
                    requestAnimationFrame(() => {
                      textareaRef.current?.focus();
                      textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
                    });
                  }}
                />
                <textarea
                  ref={textareaRef}
                  value={draft.body}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, MAX_POST_CONTENT_LEN);
                    setDraft((prev) => ({ ...prev, body: val }));
                    setMentionToken(detectActiveMention(val, e.target.selectionStart));
                  }}
                  onClick={(e) =>
                    setMentionToken(detectActiveMention(draft.body, e.currentTarget.selectionStart))
                  }
                  onKeyUp={(e) =>
                    setMentionToken(detectActiveMention(draft.body, e.currentTarget.selectionStart))
                  }
                  onBlur={() => setTimeout(() => setMentionToken(null), 160)}
                  rows={category === 'review' ? 3 : 4}
                  dir="auto"
                  placeholder={primaryPlaceholder}
                  className="w-full resize-none bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-2xl p-3 text-sm text-white placeholder:text-neutral-500 focus:outline-none leading-relaxed"
                />
              </div>

              {(category === 'discussion' || category === 'theory') && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-black text-neutral-300 px-1">
                    {category === 'theory'
                      ? 'الأدلة أو التلميحات (اختياري)'
                      : 'سؤال للأعضاء في التعليقات (اختياري)'}
                  </label>
                  <textarea
                    value={draft.extra}
                    onChange={(e) => setDraft((prev) => ({ ...prev, extra: e.target.value.slice(0, 500) }))}
                    rows={2}
                    dir="auto"
                    placeholder={
                      category === 'theory'
                        ? 'اذكر المشاهد أو الحوارات التي تدعم نظريتك...'
                        : 'مثال: برأيكم من الشخصية التي تستحق الفوز؟'
                    }
                    className="w-full resize-none bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-2xl p-3 text-xs text-white placeholder:text-neutral-500 focus:outline-none leading-relaxed"
                  />
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400 px-1">
                <span>اكتب @ للإشارة لعضو · الصور (JPG / PNG / WebP)</span>
                <span dir="ltr">
                  {compiledContent.length}/{MAX_POST_CONTENT_LEN}
                </span>
              </div>
            </div>

            {/* بطاقة العمل المرفق */}
            {linkedWork && (
              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-app-surface-2 border border-purple-500/30">
                <div className="w-12 h-16 rounded-xl overflow-hidden bg-neutral-900 shrink-0">
                  {linkedWork.posterUrl && (
                    <img
                      src={linkedWork.posterUrl}
                      alt={linkedWork.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug" dir="auto">
                    {linkedWork.title}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-purple-600/15 text-purple-500">
                      {getLinkedWorkKindLabel(linkedWork.kind)}
                    </span>
                    {linkedWork.rating && (
                      <span className="text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
                        <Star size={10} className="fill-current" />
                        {linkedWork.rating.toFixed(1)}
                      </span>
                    )}
                    {linkedWork.year && <span className="text-neutral-400">{linkedWork.year}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLinkedWork(null)}
                  aria-label="إزالة العمل"
                  className="w-8 h-8 rounded-xl bg-black/20 hover:bg-rose-600/20 text-neutral-300 hover:text-rose-500 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {/* معاينة الصور المضغوطة محلياً */}
            {images.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5">
                {images.map((img, idx) => (
                  <div
                    key={img.previewUrl}
                    className="relative rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 aspect-video"
                  >
                    <img
                      src={img.previewUrl}
                      alt={`صورة ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(idx)}
                      aria-label="حذف الصورة"
                      className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/80 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer transition"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* تنبيه حالة R2 */}
            {r2Configured === false && images.length > 0 && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold leading-relaxed">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>
                  تم ضغط الصورة محلياً وجاهزة للرفع، لكن تخزين الصور (Cloudflare R2) بانتظار ربط الـ Bucket في الإعدادات.
                </span>
              </div>
            )}

            {/* منشئ التصويت */}
            {showPoll && (
              <div className="p-3 rounded-2xl bg-app-surface-2 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <BarChart3 size={14} className="text-purple-500" />
                    خيارات التصويت
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPoll(false);
                      setPollOptions(['', '']);
                    }}
                    className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                  >
                    إلغاء التصويت
                  </button>
                </div>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const val = e.target.value.slice(0, MAX_POLL_OPTION_LEN);
                        setPollOptions((prev) => prev.map((x, i) => (i === idx ? val : x)));
                      }}
                      placeholder={`الخيار ${idx + 1}`}
                      className="flex-1 bg-app-surface border border-white/10 focus:border-purple-500 rounded-xl px-3 py-2 text-xs text-white placeholder:text-neutral-400 focus:outline-none"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < MAX_POLL_OPTIONS && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-xs font-black text-purple-500 hover:underline cursor-pointer pt-1"
                  >
                    <Plus size={14} />
                    إضافة خيار
                  </button>
                )}
              </div>
            )}

            {/* أزرار الإضافات */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="min-h-[38px] px-3 rounded-xl bg-app-surface-2 hover:bg-purple-600/15 border border-white/10 text-xs font-black text-white flex items-center gap-1.5 transition cursor-pointer"
              >
                <Sparkles size={14} className="text-purple-500" />
                <span>{linkedWork ? 'تغيير العمل' : 'إرفاق عمل'}</span>
              </button>

              <button
                type="button"
                disabled={compressingImage || images.length >= MAX_POST_IMAGES}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl bg-app-surface-2 hover:bg-sky-600/15 border border-white/10 text-xs font-black text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {compressingImage ? (
                  <Loader2 size={14} className="animate-spin text-sky-500" />
                ) : (
                  <ImagePlus size={14} className="text-sky-500" />
                )}
                <span>
                  {compressingImage
                    ? 'جاري الضغط...'
                    : `صورة (${images.length}/${MAX_POST_IMAGES})`}
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={handleFilesSelected}
              />

              <button
                type="button"
                onClick={() => setShowPoll((v) => !v)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                  showPoll
                    ? 'bg-purple-600 border-purple-600 text-white'
                    : 'bg-app-surface-2 border-white/10 text-white hover:bg-purple-600/15'
                }`}
              >
                <BarChart3 size={14} />
                <span>تصويت</span>
              </button>

              <button
                type="button"
                onClick={() => setIsSpoiler((v) => !v)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                  isSpoiler
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-app-surface-2 border-white/10 text-white hover:bg-rose-600/15'
                }`}
              >
                <EyeOff size={14} />
                <span>تحذير حرق</span>
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold leading-relaxed">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="px-4 py-3 border-t border-white/10 flex items-center justify-end gap-2 shrink-0 bg-app-surface">
            <button
              type="button"
              onClick={resetAndClose}
              className="min-h-[42px] px-4 rounded-xl bg-app-surface-2 text-neutral-300 hover:text-white text-xs font-black cursor-pointer transition"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || compressingImage}
              className="min-h-[42px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition disabled:opacity-50 shadow-sm"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{submitting ? 'جاري النشر...' : 'نشر'}</span>
            </button>
          </div>
        </form>
      </div>

      <CommunityWorkPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={setLinkedWork}
      />
    </>
  );
}
