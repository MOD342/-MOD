import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { ArrowRight, Loader2, MessageCircle, Send, EyeOff, AlertCircle, ChevronDown } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { getComments, addComment, peekCachedComments } from '../services/animeInteractionService';
import { cloudCatalogService } from '../services/cloudCatalogService';
import { notificationsService } from '../services/notificationsService';
import { clientCache } from '../utils/clientCache';
import AnimeCommentItem from '../components/AnimeCommentItem';
import PullToRefresh from '../components/PullToRefresh';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import ContainedArtwork from '../components/ContainedArtwork';
import MentionAutocompletePopup from '../components/MentionAutocompletePopup';
import {
  applyMentionSelection,
  detectActiveMention,
  registerMentionCandidates,
  resolveMentionedUserIds,
  type ActiveMentionToken,
  type MentionUserCandidate,
} from '../services/mentionsService';

interface AnimePreviewMeta {
  _id?: string;
  title?: string;
  posterUrl?: string;
  mediaKind?: 'anime' | 'manga';
}

interface AnimeCommentsViewProps {
  animeId: string;
  animePreview?: AnimePreviewMeta;
  focusCommentId?: string;
  onBack: () => void;
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onUserClick?: (userId: string) => void;
}

function isMangaThreadId(threadId: string, preview?: AnimePreviewMeta): boolean {
  return String(threadId || '').startsWith('manga:') || preview?.mediaKind === 'manga';
}

function stripMangaThreadPrefix(threadId: string): string {
  return String(threadId || '').replace(/^manga:/, '');
}

function resolveInitialAnimeMeta(animeId: string, preview?: AnimePreviewMeta): any {
  const isManga = isMangaThreadId(animeId, preview);
  const rawId = isManga ? stripMangaThreadPrefix(animeId) : animeId;
  const fromCache = isManga
    ? clientCache.get<any>(`client_manga_details_v12_${rawId}`) ||
      clientCache.get<any>(`client_manga_details_${rawId}`)
    : clientCache.get<any>(`client_anime_details_v15_${animeId}`) ||
      clientCache.get<any>(`client_anime_details_v12_${animeId}`) ||
      clientCache.get<any>(`client_anime_details_v11_${animeId}`) ||
      clientCache.get<any>(`client_anime_details_${animeId}`);
  if (fromCache) return fromCache;
  if (preview && (preview.title || preview.posterUrl)) {
    return {
      _id: preview._id || animeId,
      title: preview.title || '',
      posterUrl: preview.posterUrl || '',
    };
  }
  return null;
}

export default function AnimeCommentsView({
  animeId,
  animePreview,
  focusCommentId,
  onBack,
  onAnimeClick,
  onMangaClick,
  onUserClick,
}: AnimeCommentsViewProps) {
  const isManga = isMangaThreadId(animeId, animePreview);
  const rawWorkId = isManga ? stripMangaThreadPrefix(animeId) : animeId;
  const { user, signIn, userData } = useAuth();
  const {
    anchorRef: commentsHeaderRef,
    isAutoHideActive: autoHideCommentsHeader,
    isVisible: showCommentsHeader,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({ resetKey: animeId });
  const [anime, setAnime] = useState<any>(() => resolveInitialAnimeMeta(animeId, animePreview));
  const [loadingAnime, setLoadingAnime] = useState<boolean>(() => !resolveInitialAnimeMeta(animeId, animePreview));
  const [comments, setComments] = useState<any[]>(() => peekCachedComments(animeId) || []);
  const [loadingComments, setLoadingComments] = useState<boolean>(() => !peekCachedComments(animeId));
  const [commentsError, setCommentsError] = useState(false);
  const [visibleCount, setVisibleCount] = useState(25);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  // New Comment Form state
  const [newComment, setNewComment] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const commentInputRef = React.useRef<HTMLInputElement | null>(null);
  const [mentionToken, setMentionToken] = useState<ActiveMentionToken | null>(null);
  const explicitMentionsRef = React.useRef<Record<string, string>>({});

  const loadComments = useCallback(async (forceSpinner = false) => {
    if (!animeId) return;
    try {
      setCommentsError(false);
      if (forceSpinner && comments.length === 0) {
        setLoadingComments(true);
      }
      const data = await getComments(animeId);
      setComments(data);
      registerMentionCandidates(
        data.map((c: any) => ({
          uid: c.userId,
          displayName: c.userDisplayName,
          photoURL: c.userPhotoUrl,
        })),
      );
    } catch (err) {
      console.error('Error fetching comments:', err);
      if (comments.length === 0) setCommentsError(true);
    } finally {
      setLoadingComments(false);
    }
  }, [animeId]);

  useEffect(() => {
    if (!animeId) return;
    let active = true;

    const initialAnime = resolveInitialAnimeMeta(animeId, animePreview);
    if (initialAnime) {
      setAnime(initialAnime);
      setLoadingAnime(false);
    }

    const cachedComments = peekCachedComments(animeId);
    if (cachedComments) {
      setComments(cachedComments);
      setLoadingComments(false);
    } else {
      setLoadingComments(true);
    }

    const fetchAnimeMeta = async () => {
      try {
        // Only hit network/cloud if we lack full title/poster metadata
        if (initialAnime?.title && initialAnime?.posterUrl) {
          setLoadingAnime(false);
          return;
        }
        if (isManga) {
          const res = await fetch(`/api/manga/details/${encodeURIComponent(rawWorkId)}`);
          const json = await res.json().catch(() => null);
          const resolved = json?.success && json?.data ? json.data : null;
          if (active && resolved) {
            setAnime(resolved);
            clientCache.set(`client_manga_details_v12_${rawWorkId}`, resolved, 12 * 60 * 60 * 1000);
          }
        } else {
          const resolved = await cloudCatalogService.getAnimeDetailsWithCloud(String(animeId), {
            onData: (data) => {
              if (!active || !data) return;
              setAnime(data);
              setLoadingAnime(false);
              clientCache.set(`client_anime_details_v15_${animeId}`, data, 12 * 60 * 60 * 1000);
            },
          });
          if (active && resolved) {
            setAnime(resolved);
            clientCache.set(`client_anime_details_v15_${animeId}`, resolved, 12 * 60 * 60 * 1000);
          }
        }
      } catch (err) {
        console.error('Error fetching work details for comments view:', err);
      } finally {
        if (active) setLoadingAnime(false);
      }
    };

    void fetchAnimeMeta();
    void loadComments(false);

    return () => {
      active = false;
    };
  }, [animeId, animePreview, isManga, rawWorkId, loadComments]);

  useEffect(() => {
    if (comments.length > 0 && focusCommentId) {
      setVisibleCount((prev) => Math.max(prev, comments.length));
      const timer = setTimeout(() => {
        const el = document.getElementById(`comment-${focusCommentId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('bg-[#FF1744]/15', 'rounded-xl', 'p-2.5', 'border', 'border-[#FF1744]/30', 'transition-all', 'duration-500');
          setTimeout(() => {
            el.classList.remove('bg-[#FF1744]/15', 'border-[#FF1744]/30');
          }, 3000);
        }
      }, 280);
      return () => clearTimeout(timer);
    }
  }, [comments, focusCommentId]);

  const parseMentionsAndNotify = async (text: string, currentAnimeId: string, commentId: string, currentUserId: string, animeTitle: string) => {
    try {
      const targetUserIds = await resolveMentionedUserIds(text, {
        excludeUid: currentUserId,
        explicitMentions: explicitMentionsRef.current,
      });
      await Promise.allSettled(
        targetUserIds.map((targetUserId) =>
          notificationsService.createUserNotification(targetUserId, {
            title: '🏷️ تمت الإشارة إليك!',
            body: `${user?.displayName || 'متابع'} أشار إليك في تعليق بـ "${animeTitle}": "${text.substring(0, 55)}"`,
            type: 'social',
            linkTo: `comment_view:${currentAnimeId}:${commentId}`,
            dedupeKey: `work_comment_mention:${commentId}:${targetUserId}`,
            dedupeCooldownMs: 24 * 60 * 60 * 1000,
            metadata: {
              animeId: currentAnimeId,
              commentId,
              kind: 'mention',
            },
          }),
        ),
      );
    } catch (e) {
      console.error('Error notifying mentioned users', e);
    }
  };

  const resolvedAnimeId = isManga ? `manga:${rawWorkId}` : anime?._id || animeId;
  const resolvedAnimeTitle = anime?.titleAr || anime?.title || 'هذا العمل';

  const handleAddComment = async (e: any, parentCommentId?: string, replyText?: string, replySpoiler?: boolean) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!user || !resolvedAnimeId) return;

    if (userData?.isMuted) {
      setFormNotice('تم تقييد حسابك من الكتابة والنشر بواسطة الإدارة');
      return;
    }
    if ((userData?.level || 1) < 2) {
      setFormNotice('تحتاج للوصول إلى المستوى 2 على الأقل للمشاركة في التعليقات');
      return;
    }

    const isReply = !!parentCommentId;
    const textToSubmit = isReply ? replyText : newComment;
    const spoilerFlag = isReply ? replySpoiler : isSpoiler;

    if (!textToSubmit || !textToSubmit.trim()) return;

    setFormNotice(null);
    setSubmittingComment(true);
    try {
      const commentPayload: any = {
        animeId: resolvedAnimeId,
        userId: user.id,
        userDisplayName: user.displayName || 'مستخدم',
        userPhotoUrl: user.photoURL || undefined,
        text: textToSubmit,
        isSpoiler: spoilerFlag,
        likes: 0,
        dislikes: 0,
        equippedAvatar: userData?.equippedAvatar || null,
        equippedFrame: userData?.equippedFrame || null,
        equippedAura: userData?.equippedAura || null,
        equippedCommentCard: userData?.equippedCommentCard || null,
        equippedTitle: userData?.equippedTitle || null,
        equippedBadge: userData?.equippedBadge || null
      };

      if (isReply) {
        commentPayload.parentCommentId = parentCommentId;
      }

      const newId = await addComment(commentPayload);

      import('../services/gamificationService').then(({ incrementInteraction }) => {
        incrementInteraction(user.id, 'comment');
      });

      if (isReply) {
        const parentComment = comments.find(c => c.id === parentCommentId);
        if (parentComment && parentComment.userId !== user.id) {
          await notificationsService.createUserNotification(parentComment.userId, {
            title: '💬 رد جديد على تعليقك!',
            body: `${user.displayName || 'متابع'} رد على تعليقك في ${isManga ? 'مانجا' : 'أنمي'} "${resolvedAnimeTitle}": "${textToSubmit.substring(0, 50)}..."`,
            type: 'social',
            linkTo: `comment_view:${resolvedAnimeId}:${newId}`,
            metadata: {
              ...(isManga ? { mangaId: rawWorkId } : { animeId: resolvedAnimeId }),
              commentId: newId
            }
          });
        }
      }

      void parseMentionsAndNotify(textToSubmit, resolvedAnimeId, newId, user.id, resolvedAnimeTitle);

      if (!isReply) {
        setNewComment('');
        setIsSpoiler(false);
        setMentionToken(null);
        explicitMentionsRef.current = {};
      }

      const updated = await getComments(resolvedAnimeId);
      setComments(updated);
    } catch (err) {
      console.error(err);
      setFormNotice('حدث خطأ أثناء نشر التعليق، حاول مجدداً');
    } finally {
      setSubmittingComment(false);
    }
  };

  const mainComments = useMemo(() => comments.filter(c => !c.parentCommentId), [comments]);
  const visibleMainComments = useMemo(() => mainComments.slice(0, visibleCount), [mainComments, visibleCount]);

  return (
    <PullToRefresh onRefresh={() => loadComments(true)}>
      <div className="min-h-screen bg-black text-white pb-28 font-sans selection:bg-[#FF1744]/50 text-right" dir="rtl" id="anime_comments_screen">
        {/* Top Navigation */}
        <div
          ref={commentsHeaderRef}
          style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
          className={`sticky top-0 bg-black/90 backdrop-blur-md z-40 border-b border-neutral-900 pb-2.5 px-4 ${
            autoHideCommentsHeader
              ? `transition-[transform,opacity] duration-200 will-change-transform ${
                  showCommentsHeader
                    ? 'translate-y-0 opacity-100 pointer-events-auto'
                    : '-translate-y-full opacity-0 pointer-events-none'
                }`
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 pt-1.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="w-9 h-9 bg-app-surface rounded-xl flex items-center justify-center text-neutral-300 hover:text-white transition hover:bg-neutral-800 shrink-0 cursor-pointer"
            >
              <ArrowRight size={18} />
            </button>

            {anime ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <ContainedArtwork
                  src={anime.posterUrl || FALLBACK_POSTER_DATA_URL}
                  alt={anime.title || 'أنمي'}
                  className="w-8 h-10 rounded-lg shrink-0"
                />
                <div className="min-w-0">
                  <h2
                    onClick={() => {
                      if (isManga) {
                        if (onMangaClick) onMangaClick(rawWorkId);
                        else onBack();
                      } else {
                        onAnimeClick?.(resolvedAnimeId);
                      }
                    }}
                    className={`text-xs font-black line-clamp-1 text-white transition cursor-pointer ${
                      isManga ? 'hover:text-amber-400' : 'hover:text-[#FF1744]'
                    }`}
                  >
                    {resolvedAnimeTitle || 'النقاشات والتعليقات'}
                  </h2>
                  <p className="text-[11px] text-neutral-400 font-bold">
                    {isManga ? 'نقاش وتعليقات القراء' : 'نقاش وتعليقات الأعضاء'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <h2 className="text-xs font-black text-white">
                  {isManga ? 'نقاش وتعليقات القراء' : 'نقاش وتعليقات الأعضاء'}
                </h2>
                {loadingAnime && <div className="h-2.5 w-24 bg-neutral-800/80 rounded mt-1 animate-pulse" />}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-neutral-300 text-xs font-bold shrink-0 tabular-nums">
            <MessageCircle size={14} className={isManga ? 'text-amber-400' : 'text-[#FF1744]'} />
            <span>{comments.length}</span>
          </div>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-white text-xs font-black select-none tabular-nums">
                النقاشات ({mainComments.length})
              </h4>
            </div>

            {commentsError && (
              <div className="bg-rose-500/10 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-right min-w-0">
                  <AlertCircle size={17} className="text-rose-400 shrink-0" />
                  <p className="text-xs font-bold text-white truncate">تعذر تحميل التعليقات</p>
                </div>
                <button
                  onClick={loadComments}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shrink-0 cursor-pointer"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {loadingComments ? (
              <div className="flex justify-center py-10">
                <Loader2 className="animate-spin text-neutral-500" size={20} />
              </div>
            ) : mainComments.length === 0 ? (
              <div className="text-center py-14 text-neutral-400 font-bold text-xs">
                كن أول من يعلق ويبدأ النقاش حول هذا العمل
              </div>
            ) : (
              <div className="space-y-1 pb-8">
                {visibleMainComments.map((comment, cIdx) => {
                  const commentReplies = comments
                    .filter(c => c.parentCommentId === comment.id)
                    .sort((a, b) => {
                      const timeA = a.createdAt?.seconds || (a.createdAt instanceof Date ? a.createdAt.getTime() / 1000 : 0) || 0;
                      const timeB = b.createdAt?.seconds || (b.createdAt instanceof Date ? b.createdAt.getTime() / 1000 : 0) || 0;
                      return timeA - timeB;
                    });
                  return (
                    <AnimeCommentItem
                      key={`${comment.id || cIdx}-${cIdx}`}
                      comment={comment}
                      user={user}
                      workPoster={anime?.posterUrl}
                      onReply={(c: any) => setNewComment(`@${c.userDisplayName} `)}
                      onDeleteLocally={(id: string) => setComments(prev => prev.filter(c => c.id !== id))}
                      replies={commentReplies}
                      onAddReply={(parentId: string, text: string, spoiler: boolean) => handleAddComment(null, parentId, text, spoiler)}
                      onUserClick={onUserClick}
                    />
                  );
                })}

                {mainComments.length > visibleCount && (
                  <div className="pt-4 flex justify-center">
                    <button
                      onClick={() => setVisibleCount(prev => prev + 25)}
                      className="min-h-[40px] px-5 bg-app-surface hover:bg-app-surface-2 rounded-xl text-xs font-black text-neutral-200 transition flex items-center gap-2 cursor-pointer"
                    >
                      <span>عرض تعليقات أقدم ({mainComments.length - visibleCount}+)</span>
                      <ChevronDown size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

        {/* Bottom Fixed Comment Form bar */}
        <div
          className="fixed bottom-0 left-0 right-0 max-w-3xl mx-auto px-4 pt-2 bg-gradient-to-t from-neutral-950 via-neutral-950/95 to-transparent z-40"
          style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)' }}
        >
          {user ? (
            <form onSubmit={(e) => handleAddComment(e)} className="flex flex-col gap-1.5 w-full">
              {formNotice && (
                <div className="text-[11px] text-rose-300 bg-rose-500/15 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5">
                  <AlertCircle size={13} />
                  <span>{formNotice}</span>
                </div>
              )}
              {isSpoiler && (
                <div className="text-[11px] text-amber-300 bg-amber-500/15 px-3 py-1 rounded-xl self-start font-bold inline-flex items-center gap-1.5">
                  <EyeOff size={12} />
                  <span>سيتم نشر هذا التعليق كحرق للأحداث</span>
                </div>
              )}
              <div className="relative bg-[#12161E]/95 px-2.5 py-1.5 rounded-2xl flex items-center justify-between gap-2.5 shadow-[0_-8px_32px_rgba(0,0,0,0.8)] w-full">
                <MentionAutocompletePopup
                  queryText={mentionToken ? mentionToken.query : null}
                  excludeUid={user.id}
                  onSelect={(candidate: MentionUserCandidate) => {
                    if (!mentionToken) return;
                    const { nextText, nextCursor } = applyMentionSelection(newComment, mentionToken, candidate);
                    explicitMentionsRef.current[candidate.handle.toLowerCase()] = candidate.uid;
                    explicitMentionsRef.current[candidate.displayName.toLowerCase()] = candidate.uid;
                    setNewComment(nextText);
                    setMentionToken(null);
                    requestAnimationFrame(() => {
                      commentInputRef.current?.focus();
                      commentInputRef.current?.setSelectionRange(nextCursor, nextCursor);
                    });
                  }}
                />
                <button
                  type="button"
                  title="تنبيه حرق"
                  onClick={() => setIsSpoiler(!isSpoiler)}
                  className={`p-2 rounded-xl transition shrink-0 flex items-center justify-center cursor-pointer ${isSpoiler ? 'text-amber-400 bg-amber-500/15 border-amber-500/25' : 'text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900'}`}
                >
                  <EyeOff size={16} />
                </button>

                <input
                  ref={commentInputRef}
                  type="text"
                  value={newComment}
                  onChange={e => {
                    const val = e.target.value;
                    setNewComment(val);
                    setMentionToken(detectActiveMention(val, e.target.selectionStart));
                  }}
                  onClick={e => setMentionToken(detectActiveMention(newComment, e.currentTarget.selectionStart))}
                  onKeyUp={e => setMentionToken(detectActiveMention(newComment, e.currentTarget.selectionStart))}
                  onBlur={() => setTimeout(() => setMentionToken(null), 160)}
                  placeholder={
                    userData?.isMuted
                      ? "تم تقييد حسابك من النشر والتعليق"
                      : (userData?.level || 1) < 2
                        ? "المستوى 2 مطلوب على الأقل للتعليق"
                        : "اكتب تعليقاً... (للإشارة استخدم @اسمه)"
                  }
                  className="flex-1 bg-transparent text-white text-xs py-2 focus:outline-none placeholder-neutral-500 font-sans text-right disabled:opacity-50 font-bold"
                  dir="rtl"
                  disabled={submittingComment || userData?.isMuted || (userData?.level || 1) < 2}
                />

                <button
                  type="submit"
                  disabled={!newComment.trim() || submittingComment || userData?.isMuted || (userData?.level || 1) < 2}
                  className={`w-9 h-9 rounded-xl disabled:opacity-35 flex items-center justify-center transition shrink-0 shadow-md cursor-pointer ${
                    isManga
                      ? 'bg-amber-400 hover:bg-amber-300 text-black'
                      : 'bg-[#FF1744] hover:bg-red-600 text-white'
                  }`}
                >
                  {submittingComment ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} className="transform rotate-180" />
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-[#12161E]/95 px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 shadow-[0_-8px_32px_rgba(0,0,0,0.8)] w-full">
              <span className="text-neutral-300 text-xs font-bold px-1">تسجيل الدخول مطلوب للمشاركة في التعليقات</span>
              <button
                onClick={() => signIn('login')}
                className={`font-black px-4 py-2 rounded-xl text-xs cursor-pointer transition shadow-md shrink-0 ${
                  isManga
                    ? 'bg-amber-400 hover:bg-amber-300 text-black'
                    : 'bg-[#FF1744] hover:bg-red-600 text-white'
                }`}
              >
                سجل الدخول
              </button>
            </div>
          )}
        </div>
      </div>
    </PullToRefresh>
  );
}
