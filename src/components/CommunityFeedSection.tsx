import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ThumbsUp,
  ThumbsDown,
  MessageCircle,
  Share2,
  MoreHorizontal,
  Flag,
  Trash2,
  Pencil,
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
  RefreshCw,
  UserPlus,
  UserCheck,
  Download,
  ImageOff,
} from 'lucide-react';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_MAP,
  MAX_COMMENT_LEN,
  MAX_POST_CONTENT_LEN,
  POST_COOLDOWN_MS,
  addCommunityComment,
  deleteCommunityComment,
  deleteCommunityPost,
  fetchCommunityComments,
  fetchCommunityPostById,
  fetchCommunityPosts,
  fetchUserFollowingSet,
  fetchUserPostInteractions,
  getLinkedWorkKindLabel,
  reportCommunityPost,
  setCommunityPostReaction,
  toggleCommunityPostPin,
  toggleFollowUser,
  updateCommunityPost,
  voteOnCommunityPoll,
  type CommunityComment,
  type CommunityPost,
  type CommunityPostCategory,
} from '../services/communityService';
import { useAuth } from '../contexts/AuthContext';
import RemoteAdSlot from './RemoteAdSlot';
import { useRemoteAdsConfig } from '../services/remoteAdsService';
import { isUserVipActive } from '../services/storeCatalogService';
import { getAllKnownStoreItems, useStoreCatalog } from '../services/storeCatalogService';
import { downloadImageInApp } from '../utils/imageDownloadHelper';
import { buildCommunityPostSharePayload, shareContent } from '../utils/shareHelper';
import UserAvatarWithFrame from './UserAvatarWithFrame';
import CommunityPostComposerModal from './CommunityPostComposerModal';
import ImageLightboxModal from './ImageLightboxModal';
import MentionAutocompletePopup from './MentionAutocompletePopup';
import {
  applyMentionSelection,
  detectActiveMention,
  registerMentionCandidates,
  renderTextWithMentions,
  resolveUserIdByMentionHandle,
  type ActiveMentionToken,
  type MentionUserCandidate,
} from '../services/mentionsService';

interface CommunityFeedSectionProps {
  composerOpen: boolean;
  onComposerOpenChange: (open: boolean) => void;
  refreshSignal?: number;
  focusPostId?: string;
  initialCategory?: CommunityPostCategory | 'all';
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

function CommunityImageItem({
  src,
  alt,
  single,
  onOpen,
  onDownload,
}: {
  src: string;
  alt: string;
  single: boolean;
  onOpen: () => void;
  onDownload: () => void;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full flex flex-col items-center justify-center gap-2 bg-[#1a1a24] text-neutral-400 ${
          single ? 'h-56' : 'aspect-[4/3]'
        }`}
      >
        <ImageOff size={26} className="opacity-60" />
        <span className="text-xs font-bold">تعذر تحميل الصورة</span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-neutral-950 ${
        single ? 'max-h-[480px]' : 'aspect-[4/3]'
      }`}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onClick={onOpen}
        className="w-full h-full object-cover cursor-zoom-in block"
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDownload();
        }}
        aria-label="تنزيل الصورة"
        title="تنزيل الصورة"
        className="absolute bottom-2.5 left-2.5 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
      >
        <Download size={15} />
      </button>
    </div>
  );
}

export default function CommunityFeedSection({
  composerOpen,
  onComposerOpenChange,
  refreshSignal = 0,
  focusPostId,
  initialCategory,
  onAnimeClick,
  onMangaClick,
  onUserClick,
}: CommunityFeedSectionProps) {
  const { user, userData, userRole, signIn } = useAuth();
  const remoteAds = useRemoteAdsConfig();
  const isVip = useMemo(() => isUserVipActive(userData), [userData]);
  const communityAdInterval = Math.max(2, Math.min(20, Number(remoteAds.communityEveryNPosts) || 5));
  const { customItems } = useStoreCatalog();
  const allStoreItems = useMemo(() => getAllKnownStoreItems(), [customItems]);
  const storeItemById = useMemo(() => {
    const map = new Map<string, any>();
    allStoreItems.forEach((it) => map.set(it.id, it));
    return map;
  }, [allStoreItems]);

  const isStaff = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator';

  const [categoryFilter, setCategoryFilter] = useState<CommunityPostCategory | 'all'>(
    initialCategory || 'all',
  );
  useEffect(() => {
    if (initialCategory) setCategoryFilter(initialCategory);
  }, [initialCategory]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionToast, setActionToast] = useState('');

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [dislikedIds, setDislikedIds] = useState<Set<string>>(new Set());
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
  const [votesByPost, setVotesByPost] = useState<Record<string, number>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(new Set());
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);

  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityComment[]>>({});
  const [loadingCommentsId, setLoadingCommentsId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const commentInputRef = React.useRef<HTMLInputElement | null>(null);
  const [commentMentionToken, setCommentMentionToken] = useState<ActiveMentionToken | null>(null);
  const commentMentionsRef = React.useRef<Record<string, string>>({});

  const [lightboxState, setLightboxState] = useState<{ src: string; caption?: string } | null>(null);
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<CommunityPostCategory>('discussion');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const editTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [editMentionToken, setEditMentionToken] = useState<ActiveMentionToken | null>(null);

  const [lastPostAtMs, setLastPostAtMs] = useState(0);

  const handleMentionClick = useCallback(
    async (handle: string) => {
      if (!onUserClick) return;
      const uid = await resolveUserIdByMentionHandle(handle);
      if (uid) {
        onUserClick(uid);
      } else {
        showToast(`لم يتم العثور على حساب @${handle}`);
      }
    },
    [onUserClick],
  );

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast((curr) => (curr === msg ? '' : curr)), 2800);
  };

  useEffect(() => {
    if (!openMenuPostId) return;
    const onDocClick = () => setOpenMenuPostId(null);
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [openMenuPostId]);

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
        registerMentionCandidates(
          res.posts.map((p) => ({
            uid: p.authorId,
            displayName: p.authorName,
            photoURL: p.authorAvatar,
            role: p.authorRole,
          })),
        );
        setLastCursor(res.lastCursor);
        setHasMore(res.hasMore);

        if (user?.uid && res.posts.length > 0) {
          const [inter, following] = await Promise.all([
            fetchUserPostInteractions(
              res.posts.map((p) => p.id),
              user.uid,
            ),
            fetchUserFollowingSet(
              user.uid,
              res.posts.map((p) => p.authorId),
            ),
          ]);
          setLikedIds((prev) => {
            const next = new Set(append ? prev : []);
            inter.likedIds.forEach((id) => next.add(id));
            return next;
          });
          setDislikedIds((prev) => {
            const next = new Set(append ? prev : []);
            inter.dislikedIds.forEach((id) => next.add(id));
            return next;
          });
          setFollowingIds((prev) => {
            const next = new Set(append ? prev : []);
            following.forEach((id) => next.add(id));
            return next;
          });
          setVotesByPost((prev) => (append ? { ...prev, ...inter.votesByPost } : inter.votesByPost));
        } else if (!append) {
          setLikedIds(new Set());
          setDislikedIds(new Set());
          setFollowingIds(new Set());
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

  const handleReaction = async (post: CommunityPost, target: 'like' | 'dislike') => {
    if (!user) {
      void signIn('login');
      return;
    }
    const wasLiked = likedIds.has(post.id);
    const wasDisliked = dislikedIds.has(post.id);
    const prevReaction: 'like' | 'dislike' | null = wasLiked
      ? 'like'
      : wasDisliked
        ? 'dislike'
        : null;
    const nextReaction: 'like' | 'dislike' | null = prevReaction === target ? null : target;

    const likesDelta =
      (nextReaction === 'like' ? 1 : 0) - (prevReaction === 'like' ? 1 : 0);
    const dislikesDelta =
      (nextReaction === 'dislike' ? 1 : 0) - (prevReaction === 'dislike' ? 1 : 0);

    setLikedIds((prev) => {
      const next = new Set(prev);
      if (nextReaction === 'like') next.add(post.id);
      else next.delete(post.id);
      return next;
    });
    setDislikedIds((prev) => {
      const next = new Set(prev);
      if (nextReaction === 'dislike') next.add(post.id);
      else next.delete(post.id);
      return next;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likesCount: Math.max(0, p.likesCount + likesDelta),
              dislikesCount: Math.max(0, (p.dislikesCount || 0) + dislikesDelta),
            }
          : p,
      ),
    );

    try {
      await setCommunityPostReaction(post.id, user.uid, prevReaction, nextReaction, {
        authorId: post.authorId,
        actorName: userData?.displayName || user.displayName || 'عضو',
        actorAvatar: userData?.photoURL || user.photoURL || '',
        postSnippet: post.content || post.linkedWork?.title || '',
      });
    } catch {
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setDislikedIds((prev) => {
        const next = new Set(prev);
        if (wasDisliked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                likesCount: post.likesCount,
                dislikesCount: post.dislikesCount || 0,
              }
            : p,
        ),
      );
      showToast('تعذر تحديث التفاعل حالياً.');
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    if (!user) {
      void signIn('login');
      return;
    }
    if (!targetUserId || targetUserId === user.uid || followBusyId === targetUserId) return;
    const wasFollowing = followingIds.has(targetUserId);
    setFollowBusyId(targetUserId);
    setFollowingIds((prev) => {
      const next = new Set(prev);
      if (wasFollowing) next.delete(targetUserId);
      else next.add(targetUserId);
      return next;
    });
    try {
      const isNow = await toggleFollowUser(user.uid, targetUserId, wasFollowing, {
        actorName: userData?.displayName || user.displayName || 'عضو',
        actorAvatar: userData?.photoURL || user.photoURL || '',
      });
      showToast(isNow ? 'تمت المتابعة.' : 'تم إلغاء المتابعة.');
    } catch {
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (wasFollowing) next.add(targetUserId);
        else next.delete(targetUserId);
        return next;
      });
      showToast('تعذر تحديث المتابعة حالياً.');
    } finally {
      setFollowBusyId(null);
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const payload = buildCommunityPostSharePayload({
      id: post.id,
      authorName: post.authorName,
      content: post.isSpoiler ? '' : post.content,
      linkedWorkTitle: post.isSpoiler ? '' : post.linkedWork?.title,
    });
    const res = await shareContent(payload);
    if (res === 'copied') showToast('تم نسخ رابط المنشور.');
  };

  const handleDownloadPostImage = async (url: string, label: string) => {
    showToast('جاري تنزيل الصورة...');
    const res = await downloadImageInApp(url, label);
    showToast(res.ok ? res.locationLabel || 'تم تنزيل الصورة.' : res.error || 'تعذر تنزيل الصورة.');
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
        registerMentionCandidates(
          items.map((c) => ({
            uid: c.authorId,
            displayName: c.authorName,
            photoURL: c.authorAvatar,
          })),
        );
      } catch {
        showToast('تعذر تحميل التعليقات.');
      } finally {
        setLoadingCommentsId(null);
      }
    }
  };

  // Focus & highlight a deep-linked community post (/post/:postId or notification)
  useEffect(() => {
    const targetId = String(focusPostId || '').trim();
    if (!targetId || loading) return;
    let cancelled = false;

    const focusDomElement = (id: string) => {
      setHighlightedPostId(id);
      setTimeout(() => {
        if (cancelled) return;
        const el = document.getElementById(`community-post-${id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
      setTimeout(() => {
        if (!cancelled) setHighlightedPostId((curr) => (curr === id ? null : curr));
      }, 3600);
    };

    if (posts.some((p) => p.id === targetId)) {
      focusDomElement(targetId);
      return;
    }

    fetchCommunityPostById(targetId).then((fetched) => {
      if (cancelled || !fetched) return;
      setPosts((prev) => (prev.some((p) => p.id === fetched.id) ? prev : [fetched, ...prev]));
      registerMentionCandidates([
        {
          uid: fetched.authorId,
          displayName: fetched.authorName,
          photoURL: fetched.authorAvatar,
          role: fetched.authorRole,
        },
      ]);
      focusDomElement(fetched.id);
    });

    return () => {
      cancelled = true;
    };
  }, [focusPostId, loading]);

  const handleSendComment = async (postId: string) => {
    if (!user) {
      void signIn('login');
      return;
    }
    const text = commentDraft.trim();
    if (!text || sendingComment) return;
    const targetPost = posts.find((p) => p.id === postId);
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
        postAuthorId: targetPost?.authorId,
        explicitMentions: commentMentionsRef.current,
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
      setCommentMentionToken(null);
      commentMentionsRef.current = {};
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
    setOpenMenuPostId(null);
    try {
      await deleteCommunityPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast('تم حذف المنشور.');
    } catch {
      showToast('تعذر حذف المنشور.');
    }
  };

  const handleStartEdit = (post: CommunityPost) => {
    setOpenMenuPostId(null);
    setEditingPost(post);
    setEditContent(post.content);
    setEditCategory(post.category);
    setEditSpoiler(post.isSpoiler);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateCommunityPost(editingPost.id, {
        content: editContent,
        category: editCategory,
        isSpoiler: editSpoiler,
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === editingPost.id
            ? {
                ...p,
                content: editContent.trim(),
                category: editCategory,
                isSpoiler: editSpoiler,
              }
            : p,
        ),
      );
      setEditingPost(null);
      showToast('تم تعديل المنشور.');
    } catch {
      showToast('تعذر حفظ التعديلات.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    setOpenMenuPostId(null);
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
    <div className="w-full pb-8">
      {actionToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-black shadow-xl">
          {actionToast}
        </div>
      )}

      {/* فلاتر التصنيفات */}
      <div className="px-3 md:px-4 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-2xl mx-auto">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-purple-600 text-white'
                : 'bg-[#12141c] text-neutral-300 hover:text-white'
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
                    ? cat.activeClass
                    : 'bg-[#12141c] text-neutral-300 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* قائمة المنشورات بنمط فيسبوك (بلا حدود خارجية مع خط فاصل بين المنشورات) */}
      {loading ? (
        <div className="max-w-2xl mx-auto divide-y divide-white/10">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-48 bg-[#12141c]/50 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="text-center py-14 space-y-3 px-4 max-w-2xl mx-auto">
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
        <div className="text-center py-16 space-y-3 px-4 max-w-2xl mx-auto">
          <MessageSquare size={38} className="mx-auto text-neutral-400 opacity-60" />
          <p className="text-sm font-black text-white">لا توجد منشورات في هذا التصنيف بعد</p>
          <p className="text-xs font-bold text-neutral-400">
            كن أول من يفتح نقاشاً أو يشارك توصية لأنمي أو مانهوا
          </p>
          <button
            type="button"
            onClick={handleOpenComposer}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black cursor-pointer"
          >
            <Plus size={14} />
            اكتب أول منشور
          </button>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto w-full">
          {posts.map((post, postIdx) => {
            const catMeta = COMMUNITY_CATEGORY_MAP[post.category] || COMMUNITY_CATEGORY_MAP.discussion;
            const liked = likedIds.has(post.id);
            const disliked = dislikedIds.has(post.id);
            const isOwner = Boolean(user && post.authorId === user.uid);
            const isFollowing = followingIds.has(post.authorId);
            const myVote = votesByPost[post.id];
            const spoilerHidden = post.isSpoiler && !revealedSpoilers.has(post.id);
            const authorFrameObj = post.authorFrame ? storeItemById.get(post.authorFrame) || null : null;
            const canDelete = Boolean(user && (isOwner || isStaff));
            const totalVotes = post.poll
              ? post.poll.counts.reduce((acc, n) => acc + n, 0)
              : 0;
            const commentsOpen = openCommentsPostId === post.id;
            const comments = commentsByPost[post.id] || [];
            const menuOpen = openMenuPostId === post.id;

            const showFeedAdAfter =
              !isVip &&
              remoteAds.enabled &&
              remoteAds.provider !== 'off' &&
              remoteAds.provider !== 'startio' &&
              remoteAds.placements.communityFeed !== false &&
              (postIdx + 1) % communityAdInterval === 0;

            return (
              <React.Fragment key={post.id}>
              <article
                id={`community-post-${post.id}`}
                className={`w-full bg-[#060608] border-b-[6px] border-white/[0.06] pt-3.5 pb-0 space-y-2.5 transition-all duration-500 ${
                  highlightedPostId === post.id ? 'ring-2 ring-inset ring-purple-500/80 bg-purple-600/5' : ''
                }`}
              >
                {/* رأس المنشور: اسم الناشر + زر المتابعة مقابله + زر المزيد */}
                <div className="flex items-center justify-between gap-2 px-3.5 sm:px-4">
                  <button
                    type="button"
                    onClick={() => onUserClick?.(post.authorId)}
                    className="flex items-center gap-2.5 text-right min-w-0 flex-1 cursor-pointer"
                  >
                    <UserAvatarWithFrame
                      avatarUrl={post.authorAvatar}
                      frame={authorFrameObj}
                      sizeClass="w-10 h-10"
                      alt={post.authorName}
                      compact
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-black text-white truncate max-w-[170px]">
                          {post.authorName}
                        </span>
                        {post.pinned && (
                          <Pin size={12} className="text-amber-500 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-400">
                        <span>{formatRelativeTimeAr(post.createdAtMs)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{catMeta.label}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isOwner && post.authorId && (
                      <button
                        type="button"
                        disabled={followBusyId === post.authorId}
                        onClick={() => void handleToggleFollow(post.authorId)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-black inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                          isFollowing
                            ? 'bg-[#1a1a24] text-neutral-200 hover:text-white'
                            : 'bg-purple-600/15 text-purple-400 hover:bg-purple-600/25'
                        }`}
                      >
                        {isFollowing ? <UserCheck size={13} /> : <UserPlus size={13} />}
                        <span>{isFollowing ? 'تتابع' : 'متابعة'}</span>
                      </button>
                    )}

                    <div className="relative">
                      <button
                        type="button"
                        aria-label="المزيد من الخيارات"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuPostId((curr) => (curr === post.id ? null : post.id));
                        }}
                        className="w-9 h-9 rounded-full hover:bg-[#1a1a24] text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                      >
                        <MoreHorizontal size={18} />
                      </button>

                      {menuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-0 top-10 z-30 min-w-[160px] rounded-xl bg-[#12141c] shadow-2xl border border-white/10 py-1.5 overflow-hidden"
                        >
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => handleStartEdit(post)}
                              className="w-full px-3.5 py-2.5 text-right text-xs font-bold text-white hover:bg-[#1a1a24] flex items-center gap-2 cursor-pointer"
                            >
                              <Pencil size={14} className="text-sky-400" />
                              <span>تعديل المنشور</span>
                            </button>
                          )}
                          {isStaff && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(post)}
                              className="w-full px-3.5 py-2.5 text-right text-xs font-bold text-white hover:bg-[#1a1a24] flex items-center gap-2 cursor-pointer"
                            >
                              <Pin size={14} className="text-amber-400" />
                              <span>{post.pinned ? 'إلغاء التثبيت' : 'تثبيت المنشور'}</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(post.id)}
                              className="w-full px-3.5 py-2.5 text-right text-xs font-bold text-rose-500 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 size={14} />
                              <span>حذف المنشور</span>
                            </button>
                          )}
                          {!isOwner && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuPostId(null);
                                if (!user) {
                                  void signIn('login');
                                  return;
                                }
                                setReportingPostId(post.id);
                                setReportReason('');
                              }}
                              className="w-full px-3.5 py-2.5 text-right text-xs font-bold text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                            >
                              <Flag size={14} />
                              <span>إبلاغ عن المنشور</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* جسم المنشور */}
                <div className="space-y-2.5">
                  {spoilerHidden ? (
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedSpoilers((prev) => new Set(prev).add(post.id))
                      }
                      className="w-full py-8 px-4 bg-[#12141c] flex flex-col items-center justify-center gap-2 text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      <EyeOff size={22} />
                      <span className="text-xs font-black">تحذير: يحتوي هذا المنشور على حرق</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-rose-600 px-3 py-1 rounded-lg">
                        <Eye size={12} />
                        إظهار المحتوى
                      </span>
                    </button>
                  ) : (
                    <>
                      {post.content && (() => {
                        const isLongText =
                          post.content.length > 280 || post.content.split('\n').length > 5;
                        const isExpanded = expandedPostIds.has(post.id);
                        const displayedText =
                          isLongText && !isExpanded
                            ? (() => {
                                const byLines = post.content.split('\n').slice(0, 5).join('\n');
                                const base = byLines.length > 260 ? byLines.slice(0, 260) : byLines;
                                return `${base.trimEnd()}...`;
                              })()
                            : post.content;
                        return (
                          <div className="px-3.5 sm:px-4 space-y-1">
                            <p
                              dir="auto"
                              className="text-sm text-white leading-relaxed whitespace-pre-wrap break-words"
                            >
                              {renderTextWithMentions(
                                displayedText,
                                (handle) => void handleMentionClick(handle),
                              )}
                            </p>
                            {isLongText && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedPostIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(post.id)) next.delete(post.id);
                                    else next.add(post.id);
                                    return next;
                                  })
                                }
                                className="text-xs font-black text-purple-400 hover:text-purple-300 transition cursor-pointer"
                              >
                                {isExpanded ? 'عرض أقل' : 'عرض المزيد'}
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {/* الصور بعرض المنشور الكامل */}
                      {post.images.length > 0 && (
                        <div
                          className={`grid w-full ${
                            post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2 gap-0.5'
                          }`}
                        >
                          {post.images.map((img, i) => (
                            <React.Fragment key={`${post.id}-img-${i}`}>
                              <CommunityImageItem
                                src={img.url}
                                alt={`صورة من ${post.authorName}`}
                                single={post.images.length === 1}
                                onOpen={() =>
                                  setLightboxState({
                                    src: img.url,
                                    caption: post.authorName,
                                  })
                                }
                                onDownload={() =>
                                  void handleDownloadPostImage(
                                    img.url,
                                    `otakuhub_post_${post.id}_${i + 1}`,
                                  )
                                }
                              />
                            </React.Fragment>
                          ))}
                        </div>
                      )}

                      {/* العمل المرتبط (أنمي/مانجا/مانهوا) */}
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
                          className="w-full flex items-center gap-3 px-3.5 sm:px-4 py-2.5 bg-[#12141c] hover:bg-[#1a1a24] transition cursor-pointer text-right"
                        >
                          <div className="w-12 h-16 rounded-lg overflow-hidden bg-neutral-900 shrink-0">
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
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-400">
                              <span className="text-purple-400">
                                {getLinkedWorkKindLabel(post.linkedWork.kind)}
                              </span>
                              {post.linkedWork.rating ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-500 inline-flex items-center gap-0.5">
                                    <Star size={10} className="fill-current" />
                                    {post.linkedWork.rating.toFixed(1)}
                                  </span>
                                </>
                              ) : null}
                              {post.linkedWork.year && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{post.linkedWork.year}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      )}

                      {/* التصويت */}
                      {post.poll && post.poll.options.length >= 2 && (
                        <div className="px-3.5 sm:px-4 py-1 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
                            <span className="flex items-center gap-1 text-purple-500 font-black">
                              <BarChart3 size={13} />
                              تصويت
                            </span>
                            <span className="tabular-nums">{totalVotes} صوت</span>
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
                                className={`relative w-full overflow-hidden rounded-xl bg-[#12141c] text-right px-3 py-2.5 text-xs font-black transition ${
                                  votedThis
                                    ? 'ring-1 ring-purple-500 text-white'
                                    : hasVoted
                                      ? 'text-neutral-300'
                                      : 'text-white hover:bg-[#1a1a24] cursor-pointer'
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
                                    <span dir="ltr" className="shrink-0 text-[11px] font-black tabular-nums">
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

                {/* شريط التفاعل بنمط فيسبوك: إعجاب · عدم إعجاب · تعليق · مشاركة */}
                <div className="grid grid-cols-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleReaction(post, 'like')}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                      liked
                        ? 'text-purple-500'
                        : 'text-neutral-300 hover:bg-[#12141c]'
                    }`}
                  >
                    <ThumbsUp size={15} className={liked ? 'fill-current' : ''} />
                    <span className="tabular-nums">
                      {post.likesCount > 0 ? post.likesCount : 'إعجاب'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleReaction(post, 'dislike')}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                      disliked
                        ? 'text-rose-500'
                        : 'text-neutral-300 hover:bg-[#12141c]'
                    }`}
                  >
                    <ThumbsDown size={15} className={disliked ? 'fill-current' : ''} />
                    <span className="tabular-nums">
                      {(post.dislikesCount || 0) > 0 ? post.dislikesCount : 'عدم'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleComments(post.id)}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                      commentsOpen
                        ? 'text-sky-400'
                        : 'text-neutral-300 hover:bg-[#12141c]'
                    }`}
                  >
                    <MessageCircle size={15} />
                    <span className="tabular-nums">
                      {post.commentsCount > 0 ? post.commentsCount : 'تعليق'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSharePost(post)}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold text-neutral-300 hover:bg-[#12141c] transition cursor-pointer"
                  >
                    <Share2 size={15} />
                    <span>مشاركة</span>
                  </button>
                </div>

                {/* التعليقات المحمّلة عند الطلب */}
                {commentsOpen && (
                  <div className="px-3.5 sm:px-4 py-3 space-y-2.5 border-t border-white/10 bg-[#0b0c12]">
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
                              className="p-2.5 rounded-xl bg-[#12141c] flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="font-black text-white">{c.authorName}</span>
                                  <span aria-hidden="true" className="text-neutral-500">·</span>
                                  <span className="text-neutral-400">
                                    {formatRelativeTimeAr(c.createdAtMs)}
                                  </span>
                                </div>
                                <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-wrap break-words" dir="auto">
                                  {renderTextWithMentions(
                                    c.text,
                                    (handle) => void handleMentionClick(handle),
                                  )}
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

                    <div className="relative flex items-center gap-2">
                      <MentionAutocompletePopup
                        queryText={commentMentionToken ? commentMentionToken.query : null}
                        excludeUid={user?.uid}
                        onSelect={(candidate: MentionUserCandidate) => {
                          if (!commentMentionToken) return;
                          const { nextText, nextCursor } = applyMentionSelection(
                            commentDraft,
                            commentMentionToken,
                            candidate,
                          );
                          commentMentionsRef.current[candidate.handle.toLowerCase()] = candidate.uid;
                          commentMentionsRef.current[candidate.displayName.toLowerCase()] =
                            candidate.uid;
                          setCommentDraft(nextText.slice(0, MAX_COMMENT_LEN));
                          setCommentMentionToken(null);
                          requestAnimationFrame(() => {
                            commentInputRef.current?.focus();
                            commentInputRef.current?.setSelectionRange(nextCursor, nextCursor);
                          });
                        }}
                      />
                      <input
                        ref={commentInputRef}
                        type="text"
                        value={commentDraft}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, MAX_COMMENT_LEN);
                          setCommentDraft(val);
                          setCommentMentionToken(detectActiveMention(val, e.target.selectionStart));
                        }}
                        onClick={(e) =>
                          setCommentMentionToken(
                            detectActiveMention(commentDraft, e.currentTarget.selectionStart),
                          )
                        }
                        onKeyUp={(e) =>
                          setCommentMentionToken(
                            detectActiveMention(commentDraft, e.currentTarget.selectionStart),
                          )
                        }
                        onBlur={() => setTimeout(() => setCommentMentionToken(null), 160)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendComment(post.id);
                          }
                        }}
                        placeholder={
                          user ? 'اكتب تعليقاً... (استخدم @ للإشارة)' : 'سجّل دخولك للتعليق'
                        }
                        className="flex-1 bg-[#12141c] rounded-xl px-3 py-2.5 text-xs text-white placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
                      />
                      <button
                        type="button"
                        disabled={sendingComment}
                        onClick={() => void handleSendComment(post.id)}
                        className="w-10 h-10 rounded-xl bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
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
              {showFeedAdAfter && (
                <div className="w-full border-b-[6px] border-white/[0.06]">
                  <RemoteAdSlot slot="native" placement="communityFeed" />
                </div>
              )}
              </React.Fragment>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-4 px-4">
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

      {/* نافذة كتابة منشور جديد */}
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

      {/* عارض الصورة المكبّرة مع تنزيل داخل التطبيق */}
      <ImageLightboxModal
        src={lightboxState?.src || null}
        caption={lightboxState?.caption}
        alt={lightboxState?.caption || 'صورة المنشور'}
        downloadFileName={lightboxState?.caption ? `post_${lightboxState.caption}` : 'otakuhub_post'}
        onClose={() => setLightboxState(null)}
      />

      {/* نافذة تعديل المنشور */}
      {editingPost && (
        <div
          className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setEditingPost(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141c] text-white rounded-2xl p-4 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-black text-white">تعديل المنشور</h3>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {COMMUNITY_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setEditCategory(cat.id)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-black whitespace-nowrap shrink-0 cursor-pointer ${
                    editCategory === cat.id
                      ? cat.activeClass
                      : 'bg-[#1a1a24] text-neutral-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <MentionAutocompletePopup
                queryText={editMentionToken ? editMentionToken.query : null}
                excludeUid={user?.uid}
                positionClassName="top-full mt-1 right-0 left-0"
                onSelect={(candidate: MentionUserCandidate) => {
                  if (!editMentionToken) return;
                  const { nextText, nextCursor } = applyMentionSelection(
                    editContent,
                    editMentionToken,
                    candidate,
                  );
                  setEditContent(nextText.slice(0, MAX_POST_CONTENT_LEN));
                  setEditMentionToken(null);
                  requestAnimationFrame(() => {
                    editTextareaRef.current?.focus();
                    editTextareaRef.current?.setSelectionRange(nextCursor, nextCursor);
                  });
                }}
              />
              <textarea
                ref={editTextareaRef}
                value={editContent}
                onChange={(e) => {
                  const val = e.target.value.slice(0, MAX_POST_CONTENT_LEN);
                  setEditContent(val);
                  setEditMentionToken(detectActiveMention(val, e.target.selectionStart));
                }}
                onClick={(e) =>
                  setEditMentionToken(
                    detectActiveMention(editContent, e.currentTarget.selectionStart),
                  )
                }
                onKeyUp={(e) =>
                  setEditMentionToken(
                    detectActiveMention(editContent, e.currentTarget.selectionStart),
                  )
                }
                onBlur={() => setTimeout(() => setEditMentionToken(null), 160)}
                rows={5}
                dir="auto"
                className="w-full resize-none bg-[#1a1a24] rounded-xl p-3 text-sm text-white placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editSpoiler}
                onChange={(e) => setEditSpoiler(e.target.checked)}
                className="accent-rose-500"
              />
              <span>يحتوي على حرق</span>
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                className="px-4 py-2 rounded-xl bg-[#1a1a24] text-neutral-300 text-xs font-black cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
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
            className="w-full max-w-sm bg-[#12141c] text-white rounded-2xl p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black text-white">الإبلاغ عن منشور</h3>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value.slice(0, 400))}
              rows={3}
              placeholder="اذكر سبب الإبلاغ (حرق غير محجوب، سبام، إساءة...)"
              className="w-full resize-none bg-[#1a1a24] rounded-xl p-2.5 text-xs text-white placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-rose-500"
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
