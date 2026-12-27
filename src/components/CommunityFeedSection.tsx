import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Heart,
  MessageCircle,
  Flag,
  Trash2,
  Pin,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Send,
  Star,
  AlertCircle,
  BarChart3,
  MessageSquare,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_MAP,
  MAX_COMMENT_LEN,
  POST_COOLDOWN_MS,
  addCommunityComment,
  deleteCommunityComment,
  deleteCommunityPost,
  fetchCommunityComments,
  fetchCommunityPosts,
  fetchUserPostInteractions,
  getLinkedWorkKindLabel,
  reportCommunityPost,
  toggleCommunityPostLike,
  toggleCommunityPostPin,
  voteOnCommunityPoll,
  type CommunityComment,
  type CommunityPost,
  type CommunityPostCategory,
} from '../services/communityService';
import { useAuth } from '../contexts/AuthContext';
import { getAllKnownStoreItems, useStoreCatalog } from '../services/storeCatalogService';
import UserAvatarWithFrame from './UserAvatarWithFrame';
import CommunityPostComposerModal from './CommunityPostComposerModal';

interface CommunityFeedSectionProps {
  composerOpen: boolean;
  onComposerOpenChange: (open: boolean) => void;
  refreshSignal?: number;
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onUserClick?: (userId: string) => void;
}

function formatRelativeTimeAr(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'الآن';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `منذ ${days} ي`;
  try {
    return new Date(ms).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export default function CommunityFeedSection({
  composerOpen,
  onComposerOpenChange,
  refreshSignal = 0,
  onAnimeClick,
  onMangaClick,
  onUserClick,
}: CommunityFeedSectionProps) {
  const { user, userData, userRole, signIn } = useAuth();
  const { customItems } = useStoreCatalog();
  const allStoreItems = useMemo(() => getAllKnownStoreItems(), [customItems]);
  const storeItemById = useMemo(() => {
    const map = new Map<string, any>();
    allStoreItems.forEach((it) => map.set(it.id, it));
    return map;
  }, [allStoreItems]);

  const isStaff = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator';

  const [categoryFilter, setCategoryFilter] = useState<CommunityPostCategory | 'all'>('all');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionToast, setActionToast] = useState('');

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [votesByPost, setVotesByPost] = useState<Record<string, number>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityComment[]>>({});
  const [loadingCommentsId, setLoadingCommentsId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [sendingReport, setSendingReport] = useState(false);
  const [lastPostAtMs, setLastPostAtMs] = useState(0);

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast((curr) => (curr === msg ? '' : curr)), 2800);
  };

  const loadFeed = useCallback(
    async (opts?: { append?: boolean; cat?: CommunityPostCategory | 'all' }) => {
      const append = Boolean(opts?.append);
      const cat = opts?.cat ?? categoryFilter;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');

      try {
        const res = await fetchCommunityPosts({
          category: cat,
          pageSize: 15,
          cursor: append ? lastCursor : null,
        });
        setPosts((prev) => {
          if (!append) return res.posts;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.posts.filter((p) => !seen.has(p.id))];
        });
        setLastCursor(res.lastCursor);
        setHasMore(res.hasMore);

        if (user?.uid && res.posts.length > 0) {
          const inter = await fetchUserPostInteractions(
            res.posts.map((p) => p.id),
            user.uid,
          );
          setLikedIds((prev) => {
            const next = new Set(append ? prev : []);
            inter.likedIds.forEach((id) => next.add(id));
            return next;
          });
          setVotesByPost((prev) => (append ? { ...prev, ...inter.votesByPost } : inter.votesByPost));
        } else if (!append) {
          setLikedIds(new Set());
          setVotesByPost({});
        }
      } catch (err: any) {
        console.error('Community feed load error:', err);
        setError('تعذر تحميل منشورات المجتمع حالياً.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [categoryFilter, lastCursor, user?.uid],
  );

  useEffect(() => {
    void loadFeed({ append: false, cat: categoryFilter });
  }, [categoryFilter, user?.uid, refreshSignal]);

  const handleOpenComposer = () => {
    if (!user) {
      void signIn('login');
      return;
    }
    const elapsed = Date.now() - lastPostAtMs;
    if (!isStaff && lastPostAtMs > 0 && elapsed < POST_COOLDOWN_MS) {
      const wait = Math.ceil((POST_COOLDOWN_MS - elapsed) / 1000);
      showToast(`انتظر ${wait} ثوانٍ قبل نشر منشور جديد.`);
      return;
    }
    onComposerOpenChange(true);
  };

  const handlePostCreated = (post: CommunityPost) => {
    setLastPostAtMs(Date.now());
    setPosts((prev) => {
      const pinned = prev.filter((p) => p.pinned);
      const regular = prev.filter((p) => !p.pinned);
      return [...pinned, post, ...regular];
    });
    showToast('تم نشر منشورك بنجاح.');
  };

  const handleToggleLike = async (post: CommunityPost) => {
    if (!user) {
      void signIn('login');
      return;
    }
    const wasLiked = likedIds.has(post.id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likesCount: Math.max(0, p.likesCount + (wasLiked ? -1 : 1)) }
          : p,
      ),
    );
    try {
      await toggleCommunityPostLike(post.id, user.uid, wasLiked);
    } catch {
      // Revert on failure
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likesCount: post.likesCount } : p)),
      );
      showToast('تعذر تحديث الإعجاب حالياً.');
    }
  };

  const handleVotePoll = async (post: CommunityPost, optionIndex: number) => {
    if (!user) {
      void signIn('login');
      return;
    }
    if (votesByPost[post.id] !== undefined) return;
    try {
      const nextPoll = await voteOnCommunityPoll(post, user.uid, optionIndex);
      setVotesByPost((prev) => ({ ...prev, [post.id]: optionIndex }));
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, poll: nextPoll } : p)));
    } catch {
      showToast('تعذر تسجيل صوتك حالياً.');
    }
  };

  const handleToggleComments = async (postId: string) => {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    setCommentDraft('');
    setCommentSpoiler(false);
    if (!commentsByPost[postId]) {
      setLoadingCommentsId(postId);
      try {
        const items = await fetchCommunityComments(postId, 30);
        setCommentsByPost((prev) => ({ ...prev, [postId]: items }));
      } catch {
        showToast('تعذر تحميل التعليقات.');
      } finally {
        setLoadingCommentsId(null);
      }
    }
  };

  const handleSendComment = async (postId: string) => {
    if (!user) {
      void signIn('login');
      return;
    }
    const text = commentDraft.trim();
    if (!text || sendingComment) return;
    setSendingComment(true);
    try {
      const created = await addCommunityComment({
        postId,
        authorId: user.uid,
        authorName: userData?.displayName || user.displayName || 'عضو النخبة',
        authorAvatar: userData?.photoURL || user.photoURL || '',
        authorFrame: userData?.activeFrame || userData?.equippedFrame || null,
        authorBadge: userData?.activeBadge || null,
        text,
        isSpoiler: commentSpoiler,
      });
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), created],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p)),
      );
      setCommentDraft('');
      setCommentSpoiler(false);
    } catch {
      showToast('تعذر إرسال التعليق.');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    try {
      await deleteCommunityComment(postId, commentId);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
      }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, commentsCount: Math.max(0, p.commentsCount - 1) } : p,
        ),
      );
    } catch {
      showToast('تعذر حذف التعليق.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteCommunityPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast('تم حذف المنشور.');
    } catch {
      showToast('تعذر حذف المنشور.');
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    const nextPinned = !post.pinned;
    try {
      await toggleCommunityPostPin(post.id, nextPinned);
      setPosts((prev) => {
        const updated = prev.map((p) => (p.id === post.id ? { ...p, pinned: nextPinned } : p));
        updated.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.createdAtMs - a.createdAtMs;
        });
        return updated;
      });
      showToast(nextPinned ? 'تم تثبيت المنشور.' : 'تم إلغاء التثبيت.');
    } catch {
      showToast('تعذر تحديث حالة التثبيت.');
    }
  };

  const handleSendReport = async () => {
    if (!user || !reportingPostId || sendingReport) return;
    setSendingReport(true);
    try {
      await reportCommunityPost(reportingPostId, user.uid, reportReason || 'محتوى مخالف');
      setReportingPostId(null);
      setReportReason('');
      showToast('تم إرسال البلاغ للإدارة، شكراً لك.');
    } catch {
      showToast('تعذر إرسال البلاغ.');
    } finally {
      setSendingReport(false);
    }
  };

  return (
    <div className="px-3 md:px-4 pt-3 space-y-3 pb-6">
      {actionToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-black shadow-xl border border-white/10">
          {actionToast}
        </div>
      )}

      {/* فلاتر التصنيفات + زر كتابة سريع */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-[#12141c] text-neutral-300 hover:text-white border border-white/5'
            }`}
          >
            الكل
          </button>
          {COMMUNITY_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? `${cat.activeClass} shadow-sm`
                    : 'bg-[#12141c] text-neutral-300 hover:text-white border border-white/5'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* شريط دعوة سريع للمشاركة */}
      <button
        type="button"
        onClick={handleOpenComposer}
        className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#12141c] hover:bg-[#1a1a24] border border-white/10 transition cursor-pointer text-right"
      >
        <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
          <Plus size={18} />
        </div>
        <span className="text-xs sm:text-sm font-bold text-neutral-300 flex-1">
          {user
            ? 'شارك نقاشاً، مراجعة، أو أرفق أنمي/مانجا مع صورة مضغوطة...'
            : 'سجّل دخولك للنشر والمشاركة مع أعضاء المجتمع...'}
        </span>
      </button>

      {/* المحتوى */}
      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-[#12141c] border border-white/5 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="text-center py-12 bg-[#12141c] rounded-2xl border border-white/10 space-y-3 px-4">
          <AlertCircle size={32} className="mx-auto text-rose-500" />
          <p className="text-sm font-bold text-neutral-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadFeed({ append: false })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black cursor-pointer"
          >
            <RefreshCw size={14} />
            إعادة المحاولة
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="text-center py-16 bg-[#12141c] rounded-2xl border border-white/10 space-y-3 px-4">
          <MessageSquare size={38} className="mx-auto text-neutral-400 opacity-60" />
          <p className="text-sm font-black text-white">لا توجد منشورات في هذا التصنيف بعد</p>
          <p className="text-xs font-bold text-neutral-400">
            كن أول من يفتح نقاشاً أو يشارك توصية لأنمي أو مانهوا
          </p>
          <button
            type="button"
            onClick={handleOpenComposer}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black cursor-pointer shadow-sm"
          >
            <Plus size={14} />
            اكتب أول منشور
          </button>
        </div>
      ) : (
        <div className="space-y-3 max-w-3xl mx-auto">
          {posts.map((post) => {
            const catMeta = COMMUNITY_CATEGORY_MAP[post.category] || COMMUNITY_CATEGORY_MAP.discussion;
            const liked = likedIds.has(post.id);
            const myVote = votesByPost[post.id];
            const spoilerHidden = post.isSpoiler && !revealedSpoilers.has(post.id);
            const authorFrameObj = post.authorFrame ? storeItemById.get(post.authorFrame) || null : null;
            const canDelete = Boolean(user && (post.authorId === user.uid || isStaff));
            const totalVotes = post.poll
              ? post.poll.counts.reduce((acc, n) => acc + n, 0)
              : 0;
            const commentsOpen = openCommentsPostId === post.id;
            const comments = commentsByPost[post.id] || [];

            return (
              <article
                key={post.id}
                className="bg-[#12141c] rounded-2xl border border-white/10 p-3.5 sm:p-4 space-y-3 shadow-sm"
              >
                {/* رأس المنشور */}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onUserClick?.(post.authorId)}
                    className="flex items-center gap-2.5 text-right min-w-0 cursor-pointer"
                  >
                    <UserAvatarWithFrame
                      avatarUrl={post.authorAvatar}
                      frame={authorFrameObj}
                      sizeClass="w-10 h-10"
                      alt={post.authorName}
                      compact
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-black text-white truncate max-w-[180px]">
                          {post.authorName}
                        </span>
                        {post.pinned && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                            <Pin size={10} />
                            مثبت
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-400">
                        <span>{formatRelativeTimeAr(post.createdAtMs)}</span>
                        <span>•</span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${catMeta.badgeClass}`}>
                          {catMeta.label}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(post)}
                        title={post.pinned ? 'إلغاء التثبيت' : 'تثبيت المنشور'}
                        className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                          post.pinned
                            ? 'bg-amber-500/20 text-amber-500'
                            : 'bg-[#1a1a24] text-neutral-400 hover:text-amber-500'
                        }`}
                      >
                        <Pin size={14} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeletePost(post.id)}
                        title="حذف المنشور"
                        className="w-8 h-8 rounded-xl bg-[#1a1a24] text-neutral-400 hover:text-rose-500 flex items-center justify-center transition cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    {user && post.authorId !== user.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          setReportingPostId(post.id);
                          setReportReason('');
                        }}
                        title="إبلاغ"
                        className="w-8 h-8 rounded-xl bg-[#1a1a24] text-neutral-400 hover:text-rose-500 flex items-center justify-center transition cursor-pointer"
                      >
                        <Flag size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* جسم المنشور مع دعم حجب الحرق */}
                <div className="relative space-y-3">
                  {spoilerHidden && (
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedSpoilers((prev) => new Set(prev).add(post.id))
                      }
                      className="w-full py-6 px-4 rounded-2xl bg-[#1a1a24] border border-rose-500/30 flex flex-col items-center justify-center gap-2 text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      <EyeOff size={22} />
                      <span className="text-xs font-black">تحذير: يحتوي هذا المنشور على حرق</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-rose-600 px-3 py-1 rounded-lg">
                        <Eye size={12} />
                        إظهار المحتوى
                      </span>
                    </button>
                  )}

                  {!spoilerHidden && (
                    <>
                      {post.content && (
                        <p
                          dir="auto"
                          className="text-sm text-white leading-relaxed whitespace-pre-wrap break-words"
                        >
                          {post.content}
                        </p>
                      )}

                      {post.images.length > 0 && (
                        <div
                          className={`grid gap-2 ${
                            post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                          }`}
                        >
                          {post.images.map((img, i) => (
                            <button
                              key={`${post.id}-img-${i}`}
                              type="button"
                              onClick={() => setLightboxUrl(img.url)}
                              className={`overflow-hidden rounded-2xl bg-neutral-900 border border-white/10 cursor-zoom-in ${
                                post.images.length === 1 ? 'max-h-[420px]' : 'aspect-[4/3]'
                              }`}
                            >
                              <img
                                src={img.url}
                                alt={`صورة مرفقة ${i + 1}`}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}

                      {post.linkedWork && (
                        <button
                          type="button"
                          onClick={() => {
                            if (post.linkedWork!.kind === 'anime') {
                              onAnimeClick?.(post.linkedWork!.id);
                            } else {
                              onMangaClick?.(post.linkedWork!.id);
                            }
                          }}
                          className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-[#1a1a24] hover:bg-purple-600/12 border border-white/10 hover:border-purple-500/40 transition cursor-pointer text-right"
                        >
                          <div className="w-12 h-16 rounded-xl overflow-hidden bg-neutral-900 shrink-0">
                            {post.linkedWork.posterUrl && (
                              <img
                                src={post.linkedWork.posterUrl}
                                alt={post.linkedWork.title}
                                className="w-full h-full object-cover"
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <p
                              className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug"
                              dir="auto"
                            >
                              {post.linkedWork.title}
                            </p>
                            <div className="flex items-center gap-1.5 text-[10px] font-bold">
                              <span className="px-2 py-0.5 rounded-md bg-purple-600/15 text-purple-500">
                                {getLinkedWorkKindLabel(post.linkedWork.kind)}
                              </span>
                              {post.linkedWork.rating && (
                                <span className="text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
                                  <Star size={10} className="fill-current" />
                                  {post.linkedWork.rating.toFixed(1)}
                                </span>
                              )}
                              {post.linkedWork.year && (
                                <span className="text-neutral-400">{post.linkedWork.year}</span>
                              )}
                            </div>
                          </div>
                        </button>
                      )}

                      {post.poll && post.poll.options.length >= 2 && (
                        <div className="p-3 rounded-2xl bg-[#1a1a24] border border-white/10 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
                            <span className="flex items-center gap-1 text-purple-500 font-black">
                              <BarChart3 size={13} />
                              تصويت
                            </span>
                            <span>{totalVotes} صوت</span>
                          </div>
                          {post.poll.options.map((option, idx) => {
                            const count = post.poll!.counts[idx] || 0;
                            const pct =
                              totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            const votedThis = myVote === idx;
                            const hasVoted = myVote !== undefined;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={hasVoted}
                                onClick={() => void handleVotePoll(post, idx)}
                                className={`relative w-full overflow-hidden rounded-xl border text-right px-3 py-2 text-xs font-black transition ${
                                  votedThis
                                    ? 'border-purple-500 text-white'
                                    : hasVoted
                                      ? 'border-white/10 text-neutral-300'
                                      : 'border-white/10 text-white hover:border-purple-500 cursor-pointer'
                                }`}
                              >
                                {hasVoted && (
                                  <span
                                    className={`absolute inset-y-0 right-0 transition-all duration-500 ${
                                      votedThis ? 'bg-purple-600/30' : 'bg-white/10'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                )}
                                <span className="relative z-10 flex items-center justify-between gap-2">
                                  <span className="line-clamp-2">{option}</span>
                                  {hasVoted && (
                                    <span dir="ltr" className="shrink-0 text-[11px] font-black">
                                      {pct}%
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* شريط التفاعل */}
                <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike(post)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                      liked
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'bg-[#1a1a24] text-neutral-300 hover:text-rose-500'
                    }`}
                  >
                    <Heart size={14} className={liked ? 'fill-rose-500' : ''} />
                    <span>{post.likesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleComments(post.id)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                      commentsOpen
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#1a1a24] text-neutral-300 hover:text-white'
                    }`}
                  >
                    <MessageCircle size={14} />
                    <span>{post.commentsCount} تعليق</span>
                  </button>
                </div>

                {/* التعليقات المحمّلة عند الطلب فقط */}
                {commentsOpen && (
                  <div className="pt-2 space-y-2.5 border-t border-white/10">
                    {loadingCommentsId === post.id ? (
                      <div className="flex items-center justify-center py-4 text-neutral-400">
                        <Loader2 size={18} className="animate-spin text-purple-500" />
                      </div>
                    ) : comments.length === 0 ? (
                      <p className="text-xs font-bold text-neutral-400 text-center py-2">
                        لا توجد تعليقات بعد — اكتب أول تعليق
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pl-0.5">
                        {comments.map((c) => {
                          const canDelComment = Boolean(user && (c.authorId === user.uid || isStaff));
                          return (
                            <div
                              key={c.id}
                              className="p-2.5 rounded-xl bg-[#1a1a24] flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="font-black text-white">{c.authorName}</span>
                                  <span className="text-neutral-400">
                                    {formatRelativeTimeAr(c.createdAtMs)}
                                  </span>
                                </div>
                                <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-wrap break-words" dir="auto">
                                  {c.text}
                                </p>
                              </div>
                              {canDelComment && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(post.id, c.id)}
                                  className="text-neutral-400 hover:text-rose-500 p-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value.slice(0, MAX_COMMENT_LEN))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendComment(post.id);
                          }
                        }}
                        placeholder={user ? 'اكتب تعليقاً...' : 'سجّل دخولك للتعليق'}
                        className="flex-1 bg-[#1a1a24] border border-white/10 focus:border-purple-500 rounded-xl px-3 py-2 text-xs text-white placeholder:text-neutral-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={sendingComment}
                        onClick={() => void handleSendComment(post.id)}
                        className="w-9 h-9 rounded-xl bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {sendingComment ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Send size={14} />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadFeed({ append: true })}
                className="min-h-[42px] px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loadingMore && <Loader2 size={14} className="animate-spin" />}
                <span>{loadingMore ? 'جاري التحميل...' : 'عرض المزيد'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* نافذة كتابة منشور */}
      {user && (
        <CommunityPostComposerModal
          open={composerOpen}
          onClose={() => onComposerOpenChange(false)}
          onCreated={handlePostCreated}
          currentUser={{
            uid: user.uid,
            displayName: userData?.displayName || user.displayName || 'عضو النخبة',
            photoURL: userData?.photoURL || user.photoURL || '',
            frame: userData?.activeFrame || userData?.equippedFrame || null,
            title: userData?.activeTitle || null,
            badge: userData?.activeBadge || null,
            role: userRole,
          }}
        />
      )}

      {/* عارض الصورة المكبّرة */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[95] bg-black/92 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="إغلاق الصورة"
            className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="صورة مكبّرة"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* نافذة الإبلاغ */}
      {reportingPostId && (
        <div
          className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setReportingPostId(null)}
        >
          <div
            className="w-full max-w-sm bg-[#12141c] text-white rounded-2xl border border-white/10 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black text-white">الإبلاغ عن منشور</h3>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value.slice(0, 400))}
              rows={3}
              placeholder="اذكر سبب الإبلاغ (حرق غير محجوب، سبام، إساءة...)"
              className="w-full resize-none bg-[#1a1a24] border border-white/10 focus:border-rose-500 rounded-xl p-2.5 text-xs text-white placeholder:text-neutral-400 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingPostId(null)}
                className="px-4 py-2 rounded-xl bg-[#1a1a24] text-neutral-300 text-xs font-black cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={sendingReport}
                onClick={() => void handleSendReport()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {sendingReport ? 'جاري الإرسال...' : 'إرسال البلاغ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
