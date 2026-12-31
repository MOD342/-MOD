import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { resolveMediaAssetUrl } from '../utils/imageDownloadHelper';
import { notificationsService } from './notificationsService';
import { resolveMentionedUserIds } from './mentionsService';

export type CommunityPostCategory =
  | 'discussion'
  | 'review'
  | 'recommendation'
  | 'question'
  | 'theory';

export type LinkedWorkKind = 'anime' | 'manga' | 'manhwa' | 'manhua';

export interface LinkedWork {
  kind: LinkedWorkKind;
  id: string;
  title: string;
  posterUrl: string;
  rating?: number;
  year?: string;
}

export interface CommunityPostImage {
  url: string;
  key?: string;
  width?: number;
  height?: number;
}

export interface CommunityPoll {
  options: string[];
  counts: number[];
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorFrame?: string | null;
  authorTitle?: string | null;
  authorBadge?: string | null;
  authorRole?: string | null;
  category: CommunityPostCategory;
  content: string;
  isSpoiler: boolean;
  pinned: boolean;
  linkedWork?: LinkedWork | null;
  images: CommunityPostImage[];
  poll?: CommunityPoll | null;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  reportsCount: number;
  createdAtMs: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface CommunityComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorFrame?: string | null;
  authorBadge?: string | null;
  parentCommentId?: string | null;
  replyToName?: string | null;
  likesCount: number;
  text: string;
  isSpoiler: boolean;
  createdAtMs: number;
  createdAt?: any;
}

export interface BlockedCommunityUser {
  id: string;
  displayName?: string;
  createdAtMs?: number;
}

export interface CommunityCategoryMeta {
  id: CommunityPostCategory;
  label: string;
  badgeClass: string;
  activeClass: string;
}

export const COMMUNITY_CATEGORIES: CommunityCategoryMeta[] = [
  {
    id: 'discussion',
    label: 'نقاش',
    badgeClass: 'bg-sky-500/12 text-sky-400',
    activeClass: 'bg-sky-600 text-white',
  },
  {
    id: 'review',
    label: 'مراجعة',
    badgeClass: 'bg-emerald-500/12 text-emerald-400',
    activeClass: 'bg-emerald-600 text-white',
  },
  {
    id: 'recommendation',
    label: 'توصية',
    badgeClass: 'bg-amber-500/12 text-amber-400',
    activeClass: 'bg-amber-600 text-white',
  },
  {
    id: 'question',
    label: 'سؤال',
    badgeClass: 'bg-purple-500/12 text-purple-400',
    activeClass: 'bg-purple-600 text-white',
  },
  {
    id: 'theory',
    label: 'نظرية',
    badgeClass: 'bg-rose-500/12 text-rose-400',
    activeClass: 'bg-rose-600 text-white',
  },
];

export const COMMUNITY_CATEGORY_MAP = Object.fromEntries(
  COMMUNITY_CATEGORIES.map((c) => [c.id, c]),
) as Record<CommunityPostCategory, CommunityCategoryMeta>;

export const MAX_POST_CONTENT_LEN = 2000;
export const MAX_POST_IMAGES = 2;
export const MAX_COMMENT_LEN = 600;
export const MAX_POLL_OPTIONS = 4;
export const MAX_POLL_OPTION_LEN = 80;
export const POST_COOLDOWN_MS = 12_000;

export function getLinkedWorkKindLabel(kind: LinkedWorkKind): string {
  switch (kind) {
    case 'manhwa':
      return 'مانهوا';
    case 'manhua':
      return 'مانها';
    case 'manga':
      return 'مانجا';
    default:
      return 'أنمي';
  }
}

function toTimestampMs(val: any): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function mapDocToPost(snap: QueryDocumentSnapshot): CommunityPost {
  const d: any = snap.data() || {};
  const rawImages = Array.isArray(d.images) ? d.images : [];
  const rawPoll = d.poll && Array.isArray(d.poll.options) ? d.poll : null;
  const poll: CommunityPoll | null = rawPoll
    ? {
        options: rawPoll.options.slice(0, MAX_POLL_OPTIONS).map((o: any) => String(o || '').slice(0, MAX_POLL_OPTION_LEN)),
        counts: rawPoll.options.slice(0, MAX_POLL_OPTIONS).map((_: any, i: number) => Math.max(0, Number(rawPoll.counts?.[i] || 0))),
      }
    : null;
  const rawWork = d.linkedWork && typeof d.linkedWork === 'object' && d.linkedWork.id ? d.linkedWork : null;
  const linkedWork: LinkedWork | null = rawWork
    ? {
        kind: (['anime', 'manga', 'manhwa', 'manhua'].includes(rawWork.kind) ? rawWork.kind : 'anime') as LinkedWorkKind,
        id: String(rawWork.id).slice(0, 128),
        title: String(rawWork.title || '').slice(0, 200),
        posterUrl: String(rawWork.posterUrl || '').slice(0, 800),
        rating: typeof rawWork.rating === 'number' && Number.isFinite(rawWork.rating) ? rawWork.rating : undefined,
        year: rawWork.year ? String(rawWork.year).slice(0, 16) : undefined,
      }
    : null;

  return {
    id: snap.id,
    authorId: String(d.authorId || ''),
    authorName: String(d.authorName || 'عضو النخبة'),
    authorAvatar: String(d.authorAvatar || ''),
    authorFrame: d.authorFrame ? String(d.authorFrame) : null,
    authorTitle: d.authorTitle ? String(d.authorTitle) : null,
    authorBadge: d.authorBadge ? String(d.authorBadge) : null,
    authorRole: d.authorRole ? String(d.authorRole) : null,
    category: (COMMUNITY_CATEGORY_MAP[d.category as CommunityPostCategory]
      ? d.category
      : 'discussion') as CommunityPostCategory,
    content: String(d.content || ''),
    isSpoiler: Boolean(d.isSpoiler),
    pinned: Boolean(d.pinned),
    linkedWork,
    images: rawImages
      .slice(0, MAX_POST_IMAGES)
      .map((img: any) => {
        const key = img && typeof img.key === 'string' ? String(img.key).trim().slice(0, 200) : '';
        const rawUrl = key
          ? `/api/media/${key.replace(/^\/+/, '')}`
          : img && typeof img.url === 'string'
            ? String(img.url).trim().slice(0, 800)
            : '';
        if (!rawUrl || (!rawUrl.startsWith('/api/media/') && !rawUrl.startsWith('https://'))) {
          return null;
        }
        const derivedUrl = rawUrl.startsWith('/api/media/') ? resolveMediaAssetUrl(rawUrl) : rawUrl;
        return {
          url: derivedUrl,
          ...(key ? { key } : {}),
          ...(typeof img.width === 'number' ? { width: img.width } : {}),
          ...(typeof img.height === 'number' ? { height: img.height } : {}),
        };
      })
      .filter((x): x is CommunityPostImage => x !== null),
    poll,
    likesCount: Math.max(0, Number(d.likesCount || 0)),
    dislikesCount: Math.max(0, Number(d.dislikesCount || 0)),
    commentsCount: Math.max(0, Number(d.commentsCount || 0)),
    reportsCount: Math.max(0, Number(d.reportsCount || 0)),
    createdAtMs: toTimestampMs(d.createdAt),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

export interface R2StatusResult {
  configured: boolean;
  maxBytes: number;
}

export async function checkR2MediaStatus(): Promise<R2StatusResult> {
  try {
    const res = await fetch(resolveMediaAssetUrl('/api/media/status'), { cache: 'no-store' });
    if (!res.ok) return { configured: false, maxBytes: 1_800_000 };
    const json = await res.json().catch(() => null);
    return {
      configured: Boolean(json?.configured),
      maxBytes: Number(json?.maxBytes || 1_800_000),
    };
  } catch {
    return { configured: false, maxBytes: 1_800_000 };
  }
}

export async function uploadCompressedCommunityImage(file: File): Promise<CommunityPostImage> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يرجى تسجيل الدخول لرفع الصور.');
  }
  const token = await currentUser.getIdToken(false);
  const form = new FormData();
  form.append('file', file, file.name);

  const res = await fetch(resolveMediaAssetUrl('/api/media/upload'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.url) {
    throw new Error(
      json?.message ||
        (res.status === 503
          ? 'تخزين الصور (Cloudflare R2) غير مرتبط بعد.'
          : 'تعذر رفع الصورة، حاول مرة أخرى.'),
    );
  }
  const rawUrl = String(json.url);
  return {
    url: rawUrl.startsWith('/api/media/') ? resolveMediaAssetUrl(rawUrl) : rawUrl,
    key: json.key ? String(json.key) : undefined,
  };
}

export async function fetchCommunityPosts(options?: {
  category?: CommunityPostCategory | 'all';
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<{
  posts: CommunityPost[];
  lastCursor: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const pageSize = Math.min(25, Math.max(5, options?.pageSize || 15));
  const colRef = collection(db, 'communityPosts');
  const constraints: any[] = [];
  if (options?.category && options.category !== 'all') {
    constraints.push(where('category', '==', options.category));
  }
  constraints.push(orderBy('createdAt', 'desc'), orderBy(documentId(), 'desc'));
  if (options?.cursor) {
    constraints.push(startAfter(options.cursor));
  }
  constraints.push(limit(pageSize));

  try {
    const snap = await getDocs(query(colRef, ...constraints));
    const posts = snap.docs.map(mapDocToPost);
    // Keep pinned posts floated to the top on the first page
    if (!options?.cursor) {
      posts.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAtMs - a.createdAtMs;
      });
    }
    return {
      posts,
      lastCursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length >= pageSize,
    };
  } catch (err) {
    // Fallback without composite index on filtered queries (sort client-side from recent window)
    if (options?.category && options.category !== 'all') {
      try {
        const snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(40)));
        const filtered = snap.docs
          .map(mapDocToPost)
          .filter((p) => p.category === options.category);
        return { posts: filtered.slice(0, pageSize), lastCursor: null, hasMore: false };
      } catch (innerErr) {
        handleFirestoreError(innerErr, OperationType.LIST, 'communityPosts');
      }
    }
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}

export async function fetchCommunityPostById(postId: string): Promise<CommunityPost | null> {
  const cleanId = String(postId || '').trim();
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(db, 'communityPosts', cleanId));
    if (!snap.exists()) return null;
    return mapDocToPost(snap as QueryDocumentSnapshot);
  } catch {
    return null;
  }
}

export async function fetchCommunityPostsByAuthor(
  authorId: string,
  maxItems = 20,
): Promise<CommunityPost[]> {
  const cleanUid = String(authorId || '').trim();
  if (!cleanUid) return [];
  try {
    const snap = await getDocs(
      query(
        collection(db, 'communityPosts'),
        where('authorId', '==', cleanUid),
        orderBy('createdAt', 'desc'),
        limit(Math.min(40, Math.max(5, maxItems))),
      ),
    );
    return snap.docs.map(mapDocToPost);
  } catch {
    // Fallback without composite index: filter recent posts client-side
    try {
      const snap = await getDocs(
        query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(60)),
      );
      return snap.docs
        .map(mapDocToPost)
        .filter((p) => p.authorId === cleanUid)
        .slice(0, maxItems);
    } catch {
      return [];
    }
  }
}

export async function fetchUserPostInteractions(
  postIds: string[],
  userId?: string | null,
): Promise<{
  likedIds: Set<string>;
  dislikedIds: Set<string>;
  votesByPost: Record<string, number>;
}> {
  const likedIds = new Set<string>();
  const dislikedIds = new Set<string>();
  const votesByPost: Record<string, number> = {};
  if (!userId || postIds.length === 0) return { likedIds, dislikedIds, votesByPost };

  // Check only visible batch (bounded <= 20) in parallel
  const slice = postIds.slice(0, 20);
  await Promise.allSettled(
    slice.map(async (postId) => {
      const [likeSnap, dislikeSnap, voteSnap] = await Promise.all([
        getDoc(doc(db, 'communityPosts', postId, 'likes', userId)).catch(() => null),
        getDoc(doc(db, 'communityPosts', postId, 'dislikes', userId)).catch(() => null),
        getDoc(doc(db, 'communityPosts', postId, 'votes', userId)).catch(() => null),
      ]);
      if (likeSnap?.exists()) likedIds.add(postId);
      if (dislikeSnap?.exists()) dislikedIds.add(postId);
      if (voteSnap?.exists()) {
        const idx = Number(voteSnap.data()?.optionIndex);
        if (Number.isInteger(idx) && idx >= 0 && idx < MAX_POLL_OPTIONS) {
          votesByPost[postId] = idx;
        }
      }
    }),
  );
  return { likedIds, dislikedIds, votesByPost };
}

export interface CreateCommunityPostInput {
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorFrame?: string | null;
  authorTitle?: string | null;
  authorBadge?: string | null;
  authorRole?: string | null;
  category: CommunityPostCategory;
  content: string;
  isSpoiler: boolean;
  linkedWork?: LinkedWork | null;
  images?: CommunityPostImage[];
  pollOptions?: string[];
  explicitMentions?: Record<string, string>;
}

export async function createCommunityPost(input: CreateCommunityPostInput): Promise<CommunityPost> {
  const cleanContent = input.content.trim().slice(0, MAX_POST_CONTENT_LEN);
  const cleanImages = (input.images || []).slice(0, MAX_POST_IMAGES).map((img) => ({
    key: String(img.key || img.url.replace(/^\/api\/media\//, '')).replace(/^\/+/, '').slice(0, 200),
    ...(typeof img.width === 'number' ? { width: Math.round(img.width) } : {}),
    ...(typeof img.height === 'number' ? { height: Math.round(img.height) } : {}),
  }));
  const cleanPollOpts = (input.pollOptions || [])
    .map((o) => String(o || '').trim().slice(0, MAX_POLL_OPTION_LEN))
    .filter(Boolean)
    .slice(0, MAX_POLL_OPTIONS);
  const poll: CommunityPoll | null =
    cleanPollOpts.length >= 2
      ? { options: cleanPollOpts, counts: cleanPollOpts.map(() => 0) }
      : null;

  if (!cleanContent && !input.linkedWork && cleanImages.length === 0 && !poll) {
    throw new Error('اكتب نصاً أو أرفق عملاً أو صورة أو تصويتاً قبل النشر.');
  }

  const linkedWork: LinkedWork | null = input.linkedWork
    ? {
        kind: input.linkedWork.kind,
        id: String(input.linkedWork.id).slice(0, 128),
        title: String(input.linkedWork.title).slice(0, 200),
        posterUrl: String(input.linkedWork.posterUrl || '').slice(0, 800),
        ...(typeof input.linkedWork.rating === 'number' && Number.isFinite(input.linkedWork.rating)
          ? { rating: Number(input.linkedWork.rating.toFixed(1)) }
          : {}),
        ...(input.linkedWork.year ? { year: String(input.linkedWork.year).slice(0, 16) } : {}),
      }
    : null;

  const payload: Record<string, any> = {
    authorId: input.authorId,
    authorName: (input.authorName || 'عضو النخبة').slice(0, 100),
    authorAvatar: String(input.authorAvatar || '').slice(0, 800),
    authorFrame: input.authorFrame ? String(input.authorFrame).slice(0, 120) : null,
    authorTitle: input.authorTitle ? String(input.authorTitle).slice(0, 120) : null,
    authorBadge: input.authorBadge ? String(input.authorBadge).slice(0, 120) : null,
    authorRole: input.authorRole ? String(input.authorRole).slice(0, 32) : 'user',
    category: input.category,
    content: cleanContent,
    isSpoiler: Boolean(input.isSpoiler),
    pinned: false,
    linkedWork,
    images: cleanImages,
    poll,
    likesCount: 0,
    dislikesCount: 0,
    commentsCount: 0,
    reportsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, 'communityPosts'), payload);
    const createdId = ref.id;
    const authorDisplay = payload.authorName || 'عضو النخبة';
    const postSnippet = cleanContent.replace(/\s+/g, ' ').slice(0, 70);

    // Fire-and-forget notifications for mentioned users and followers
    void (async () => {
      const notifiedIds = new Set<string>([input.authorId]);
      try {
        const mentionedUids = await resolveMentionedUserIds(cleanContent, {
          excludeUid: input.authorId,
          explicitMentions: input.explicitMentions,
        });
        await Promise.allSettled(
          mentionedUids.map((targetUid) => {
            notifiedIds.add(targetUid);
            return notificationsService.createUserNotification(targetUid, {
              title: '🏷️ تمت الإشارة إليك في منشور',
              body: postSnippet
                ? `${authorDisplay} أشار إليك: "${postSnippet}"`
                : `${authorDisplay} أشار إليك في منشور جديد بالمجتمع.`,
              type: 'social',
              imageUrl: payload.authorAvatar || undefined,
              linkTo: `community_post:${createdId}`,
              dedupeKey: `post_mention:${createdId}:${targetUid}`,
              dedupeCooldownMs: 24 * 60 * 60 * 1000,
              metadata: { postId: createdId, authorId: input.authorId, kind: 'mention' },
            });
          }),
        );
      } catch {}

      try {
        const followersSnap = await getDocs(
          query(collection(db, 'users', input.authorId, 'followers'), limit(50)),
        );
        if (!followersSnap.empty) {
          await Promise.allSettled(
            followersSnap.docs.map((fDoc) => {
              const followerId = fDoc.id;
              if (!followerId || notifiedIds.has(followerId)) return Promise.resolve();
              return notificationsService.createUserNotification(followerId, {
                title: `📝 منشور جديد من ${authorDisplay}`,
                body: postSnippet
                  ? `"${postSnippet}"`
                  : linkedWork
                    ? `نشر عن "${linkedWork.title}" في المجتمع.`
                    : 'نشر منشوراً جديداً في المجتمع.',
                type: 'social',
                imageUrl: payload.authorAvatar || linkedWork?.posterUrl || undefined,
                linkTo: `community_post:${createdId}`,
                dedupeKey: `new_post:${createdId}:${followerId}`,
                dedupeCooldownMs: 24 * 60 * 60 * 1000,
                metadata: { postId: createdId, authorId: input.authorId, kind: 'new_post' },
              });
            }),
          );
        }
      } catch {}
    })();

    return {
      id: createdId,
      authorId: payload.authorId,
      authorName: payload.authorName,
      authorAvatar: payload.authorAvatar,
      authorFrame: payload.authorFrame,
      authorTitle: payload.authorTitle,
      authorBadge: payload.authorBadge,
      authorRole: payload.authorRole,
      category: payload.category,
      content: payload.content,
      isSpoiler: payload.isSpoiler,
      pinned: false,
      linkedWork,
      images: cleanImages.map((img) => ({
        key: img.key,
        url: resolveMediaAssetUrl(`/api/media/${img.key}`),
        ...(typeof img.width === 'number' ? { width: img.width } : {}),
        ...(typeof img.height === 'number' ? { height: img.height } : {}),
      })),
      poll,
      likesCount: 0,
      dislikesCount: 0,
      commentsCount: 0,
      reportsCount: 0,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'communityPosts');
  }
}

export async function toggleCommunityPostLike(
  postId: string,
  userId: string,
  currentlyLiked: boolean,
): Promise<boolean> {
  const postRef = doc(db, 'communityPosts', postId);
  const likeRef = doc(db, 'communityPosts', postId, 'likes', userId);
  const batch = writeBatch(db);
  if (currentlyLiked) {
    batch.delete(likeRef);
    batch.update(postRef, { likesCount: increment(-1) });
  } else {
    batch.set(likeRef, { userId, createdAt: serverTimestamp() });
    batch.update(postRef, { likesCount: increment(1) });
  }
  try {
    await batch.commit();
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${postId}/likes/${userId}`);
  }
}

export async function voteOnCommunityPoll(
  post: CommunityPost,
  userId: string,
  optionIndex: number,
): Promise<CommunityPoll> {
  if (!post.poll || optionIndex < 0 || optionIndex >= post.poll.options.length) {
    throw new Error('خيار التصويت غير صالح.');
  }
  const postRef = doc(db, 'communityPosts', post.id);
  const voteRef = doc(db, 'communityPosts', post.id, 'votes', userId);
  const nextCounts = post.poll.counts.map((c, idx) => (idx === optionIndex ? c + 1 : c));
  const nextPoll: CommunityPoll = {
    options: post.poll.options,
    counts: nextCounts,
  };
  const batch = writeBatch(db);
  batch.set(voteRef, {
    userId,
    optionIndex,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, { poll: nextPoll });
  try {
    await batch.commit();
    return nextPoll;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${post.id}/votes/${userId}`);
  }
}

export async function fetchCommunityComments(postId: string, maxItems = 60): Promise<CommunityComment[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'communityPosts', postId, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(Math.min(100, Math.max(10, maxItems))),
      ),
    );
    return snap.docs.map((d) => {
      const data: any = d.data() || {};
      return {
        id: d.id,
        postId,
        authorId: String(data.authorId || ''),
        authorName: String(data.authorName || 'عضو'),
        authorAvatar: String(data.authorAvatar || ''),
        authorFrame: data.authorFrame ? String(data.authorFrame) : null,
        authorBadge: data.authorBadge ? String(data.authorBadge) : null,
        parentCommentId: data.parentCommentId ? String(data.parentCommentId) : null,
        replyToName: data.replyToName ? String(data.replyToName) : null,
        likesCount: Math.max(0, Number(data.likesCount || 0)),
        text: String(data.text || ''),
        isSpoiler: Boolean(data.isSpoiler),
        createdAtMs: toTimestampMs(data.createdAt),
        createdAt: data.createdAt,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `communityPosts/${postId}/comments`);
  }
}

export async function fetchUserLikedCommentIds(
  postId: string,
  commentIds: string[],
  userId?: string | null,
): Promise<Set<string>> {
  const liked = new Set<string>();
  if (!userId || !postId || commentIds.length === 0) return liked;
  const slice = commentIds.slice(0, 40);
  await Promise.allSettled(
    slice.map(async (commentId) => {
      const snap = await getDoc(
        doc(db, 'communityPosts', postId, 'comments', commentId, 'likes', userId),
      ).catch(() => null);
      if (snap?.exists()) liked.add(commentId);
    }),
  );
  return liked;
}

export async function toggleCommunityCommentLike(
  postId: string,
  commentId: string,
  userId: string,
  currentlyLiked: boolean,
): Promise<boolean> {
  const commentRef = doc(db, 'communityPosts', postId, 'comments', commentId);
  const likeRef = doc(db, 'communityPosts', postId, 'comments', commentId, 'likes', userId);
  const batch = writeBatch(db);
  if (currentlyLiked) {
    batch.delete(likeRef);
    batch.update(commentRef, { likesCount: increment(-1) });
  } else {
    batch.set(likeRef, { userId, createdAt: serverTimestamp() });
    batch.update(commentRef, { likesCount: increment(1) });
  }
  try {
    await batch.commit();
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `communityPosts/${postId}/comments/${commentId}/likes/${userId}`,
    );
  }
}

export async function addCommunityComment(input: {
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorFrame?: string | null;
  authorBadge?: string | null;
  parentCommentId?: string | null;
  replyToName?: string | null;
  parentAuthorId?: string | null;
  text: string;
  isSpoiler?: boolean;
  postAuthorId?: string;
  explicitMentions?: Record<string, string>;
}): Promise<CommunityComment> {
  const cleanText = input.text.trim().slice(0, MAX_COMMENT_LEN);
  if (!cleanText) throw new Error('اكتب تعليقاً قبل الإرسال.');

  const commentsCol = collection(db, 'communityPosts', input.postId, 'comments');
  const newCommentRef = doc(commentsCol);
  const postRef = doc(db, 'communityPosts', input.postId);

  const cleanParentId = input.parentCommentId ? String(input.parentCommentId).trim().slice(0, 128) : null;
  const cleanReplyToName =
    cleanParentId && input.replyToName ? String(input.replyToName).trim().slice(0, 100) : null;

  const payload: Record<string, any> = {
    postId: input.postId,
    authorId: input.authorId,
    authorName: (input.authorName || 'عضو').slice(0, 100),
    authorAvatar: String(input.authorAvatar || '').slice(0, 800),
    authorFrame: input.authorFrame ? String(input.authorFrame).slice(0, 120) : null,
    authorBadge: input.authorBadge ? String(input.authorBadge).slice(0, 120) : null,
    parentCommentId: cleanParentId,
    replyToName: cleanReplyToName,
    likesCount: 0,
    text: cleanText,
    isSpoiler: Boolean(input.isSpoiler),
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(newCommentRef, payload);
  batch.update(postRef, { commentsCount: increment(1) });
  try {
    await batch.commit();
    const authorDisplay = payload.authorName || 'عضو';
    const snippet = cleanText.replace(/\s+/g, ' ').slice(0, 70);
    const notifiedIds = new Set<string>([input.authorId]);
    const postAuthorId = String(input.postAuthorId || '').trim();
    const parentAuthorId = String(input.parentAuthorId || '').trim();
    const explicitMentions = input.explicitMentions;

    void (async () => {
      try {
        const mentionedUids = await resolveMentionedUserIds(cleanText, {
          excludeUid: input.authorId,
          explicitMentions,
        });
        await Promise.allSettled(
          mentionedUids.map((targetUid) => {
            notifiedIds.add(targetUid);
            return notificationsService.createUserNotification(targetUid, {
              title: '🏷️ تمت الإشارة إليك في تعليق',
              body: `${authorDisplay}: "${snippet}"`,
              type: 'social',
              imageUrl: payload.authorAvatar || undefined,
              linkTo: `community_post:${input.postId}`,
              dedupeKey: `comment_mention:${newCommentRef.id}:${targetUid}`,
              dedupeCooldownMs: 24 * 60 * 60 * 1000,
              metadata: { postId: input.postId, commentId: newCommentRef.id, kind: 'mention' },
            });
          }),
        );
      } catch {}

      if (cleanParentId && parentAuthorId && !notifiedIds.has(parentAuthorId)) {
        notifiedIds.add(parentAuthorId);
        try {
          await notificationsService.createUserNotification(parentAuthorId, {
            title: '↩️ رد جديد على تعليقك',
            body: `${authorDisplay}: "${snippet}"`,
            type: 'social',
            imageUrl: payload.authorAvatar || undefined,
            linkTo: `community_post:${input.postId}`,
            dedupeKey: `comment_reply:${newCommentRef.id}:${parentAuthorId}`,
            dedupeCooldownMs: 24 * 60 * 60 * 1000,
            metadata: { postId: input.postId, commentId: newCommentRef.id, parentCommentId: cleanParentId, kind: 'reply' },
          });
        } catch {}
      }

      if (postAuthorId && !notifiedIds.has(postAuthorId)) {
        try {
          await notificationsService.createUserNotification(postAuthorId, {
            title: '💬 تعليق جديد على منشورك',
            body: `${authorDisplay}: "${snippet}"`,
            type: 'social',
            imageUrl: payload.authorAvatar || undefined,
            linkTo: `community_post:${input.postId}`,
            dedupeKey: `post_comment:${input.postId}:${input.authorId}:${Math.floor(Date.now() / 30000)}`,
            dedupeCooldownMs: 30 * 1000,
            metadata: { postId: input.postId, commentId: newCommentRef.id, kind: 'comment' },
          });
        } catch {}
      }
    })();

    return {
      id: newCommentRef.id,
      postId: payload.postId,
      authorId: payload.authorId,
      authorName: payload.authorName,
      authorAvatar: payload.authorAvatar,
      authorFrame: payload.authorFrame,
      authorBadge: payload.authorBadge,
      parentCommentId: cleanParentId,
      replyToName: cleanReplyToName,
      likesCount: 0,
      text: payload.text,
      isSpoiler: payload.isSpoiler,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communityPosts/${input.postId}/comments`);
  }
}

export async function deleteCommunityComment(postId: string, commentId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'communityPosts', postId, 'comments', commentId));
  batch.update(doc(db, 'communityPosts', postId), { commentsCount: increment(-1) });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communityPosts/${postId}/comments/${commentId}`);
  }
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'communityPosts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communityPosts/${postId}`);
  }
}

export async function toggleCommunityPostPin(postId: string, nextPinned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'communityPosts', postId), {
      pinned: nextPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${postId}`);
  }
}

export async function setCommunityPostReaction(
  postId: string,
  userId: string,
  prevReaction: 'like' | 'dislike' | null,
  nextReaction: 'like' | 'dislike' | null,
  context?: { authorId?: string; actorName?: string; actorAvatar?: string; postSnippet?: string },
): Promise<void> {
  if (prevReaction === nextReaction) return;
  const postRef = doc(db, 'communityPosts', postId);
  const likeRef = doc(db, 'communityPosts', postId, 'likes', userId);
  const dislikeRef = doc(db, 'communityPosts', postId, 'dislikes', userId);
  const batch = writeBatch(db);
  const updates: Record<string, any> = {};

  if (prevReaction === 'like') {
    batch.delete(likeRef);
    updates.likesCount = increment(-1);
  } else if (prevReaction === 'dislike') {
    batch.delete(dislikeRef);
    updates.dislikesCount = increment(-1);
  }

  if (nextReaction === 'like') {
    batch.set(likeRef, { userId, createdAt: serverTimestamp() });
    updates.likesCount = increment(1);
  } else if (nextReaction === 'dislike') {
    batch.set(dislikeRef, { userId, createdAt: serverTimestamp() });
    updates.dislikesCount = increment(1);
  }

  batch.update(postRef, updates);
  try {
    await batch.commit();
    const authorId = String(context?.authorId || '').trim();
    if (nextReaction && authorId && authorId !== userId) {
      const actor = String(context?.actorName || 'عضو').trim();
      const snippet = String(context?.postSnippet || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const isLike = nextReaction === 'like';
      void notificationsService.createUserNotification(authorId, {
        title: isLike ? '👍 إعجاب جديد على منشورك' : '👎 تفاعل جديد على منشورك',
        body: snippet
          ? `${actor} ${isLike ? 'أعجب بمنشورك' : 'سجّل عدم إعجاب بمنشورك'}: "${snippet}"`
          : `${actor} ${isLike ? 'أعجب بمنشورك في المجتمع.' : 'سجّل عدم إعجاب بمنشورك في المجتمع.'}`,
        type: 'social',
        imageUrl: context?.actorAvatar || undefined,
        linkTo: `community_post:${postId}`,
        dedupeKey: `post_react:${postId}:${userId}:${nextReaction}`,
        dedupeCooldownMs: 6 * 60 * 60 * 1000,
        metadata: { postId, reaction: nextReaction, actorId: userId, kind: 'reaction' },
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${postId}`);
  }
}

export async function updateCommunityPost(
  postId: string,
  input: { content: string; category: CommunityPostCategory; isSpoiler: boolean },
): Promise<void> {
  const cleanContent = input.content.trim().slice(0, MAX_POST_CONTENT_LEN);
  try {
    await updateDoc(doc(db, 'communityPosts', postId), {
      content: cleanContent,
      category: input.category,
      isSpoiler: Boolean(input.isSpoiler),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${postId}`);
  }
}

export async function fetchUserFollowingSet(
  userId: string,
  authorIds: string[],
): Promise<Set<string>> {
  const result = new Set<string>();
  const unique = Array.from(new Set(authorIds.filter((id) => id && id !== userId))).slice(0, 20);
  if (!userId || unique.length === 0) return result;
  await Promise.allSettled(
    unique.map(async (targetId) => {
      const snap = await getDoc(doc(db, 'users', userId, 'following', targetId)).catch(() => null);
      if (snap?.exists()) result.add(targetId);
    }),
  );
  return result;
}

export async function toggleFollowUser(
  userId: string,
  targetUserId: string,
  currentlyFollowing: boolean,
  context?: { actorName?: string; actorAvatar?: string },
): Promise<boolean> {
  if (!userId || !targetUserId || userId === targetUserId) return currentlyFollowing;
  const ref = doc(db, 'users', userId, 'following', targetUserId);
  const followerMirrorRef = doc(db, 'users', targetUserId, 'followers', userId);
  try {
    if (currentlyFollowing) {
      await deleteDoc(ref);
      // Best-effort follower mirror removal for post notifications
      await deleteDoc(followerMirrorRef).catch(() => {});
      return false;
    }
    await setDoc(ref, {
      targetUserId,
      createdAt: serverTimestamp(),
    });
    // Best-effort follower mirror write for post notifications
    await setDoc(followerMirrorRef, {
      followerId: userId,
      createdAt: serverTimestamp(),
    }).catch(() => {});

    const actor = String(context?.actorName || 'عضو').trim();
    void notificationsService.createUserNotification(targetUserId, {
      title: '👤 متابع جديد',
      body: `${actor} بدأ بمتابعتك الآن!`,
      type: 'social',
      imageUrl: context?.actorAvatar || undefined,
      linkTo: `other_profile:${userId}`,
      dedupeKey: `follow:${userId}:${targetUserId}`,
      dedupeCooldownMs: 24 * 60 * 60 * 1000,
      metadata: { userId, kind: 'follow' },
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}/following/${targetUserId}`);
  }
}

export async function fetchAllUserFollowingIds(userId: string): Promise<Set<string>> {
  const result = new Set<string>();
  if (!userId) return result;
  try {
    const snap = await getDocs(query(collection(db, 'users', userId, 'following'), limit(100)));
    snap.docs.forEach((d) => result.add(d.id));
  } catch {
    // Graceful empty set if unavailable
  }
  return result;
}

export async function fetchFollowingCommunityPosts(
  followingIds: Set<string>,
  category?: CommunityPostCategory | 'all',
): Promise<CommunityPost[]> {
  if (!followingIds || followingIds.size === 0) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'communityPosts'), orderBy('createdAt', 'desc'), limit(60)),
    );
    return snap.docs
      .map(mapDocToPost)
      .filter((p) => followingIds.has(p.authorId))
      .filter((p) => !category || category === 'all' || p.category === category);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}

export async function fetchUserSavedPostIds(userId: string): Promise<Set<string>> {
  const saved = new Set<string>();
  if (!userId) return saved;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', userId, 'savedPosts'), orderBy('createdAt', 'desc'), limit(100)),
    );
    snap.docs.forEach((d) => saved.add(d.id));
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'users', userId, 'savedPosts'), limit(100)));
      snap.docs.forEach((d) => saved.add(d.id));
    } catch {}
  }
  return saved;
}

export async function fetchSavedCommunityPosts(
  userId: string,
  category?: CommunityPostCategory | 'all',
): Promise<CommunityPost[]> {
  if (!userId) return [];
  try {
    let savedIds: string[] = [];
    try {
      const snap = await getDocs(
        query(collection(db, 'users', userId, 'savedPosts'), orderBy('createdAt', 'desc'), limit(50)),
      );
      savedIds = snap.docs.map((d) => d.id);
    } catch {
      const snap = await getDocs(query(collection(db, 'users', userId, 'savedPosts'), limit(50)));
      savedIds = snap.docs.map((d) => d.id);
    }
    if (savedIds.length === 0) return [];
    const results: CommunityPost[] = [];
    for (let i = 0; i < savedIds.length; i += 10) {
      const chunk = savedIds.slice(i, i + 10);
      const settled = await Promise.all(chunk.map((id) => fetchCommunityPostById(id)));
      settled.forEach((p) => {
        if (p && (!category || category === 'all' || p.category === category)) {
          results.push(p);
        }
      });
    }
    return results;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/savedPosts`);
  }
}

export async function toggleSaveCommunityPost(
  userId: string,
  postId: string,
  currentlySaved: boolean,
): Promise<boolean> {
  if (!userId || !postId) return currentlySaved;
  const ref = doc(db, 'users', userId, 'savedPosts', postId);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      postId,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}/savedPosts/${postId}`);
  }
}

export async function fetchUserBlockedUsers(userId: string): Promise<BlockedCommunityUser[]> {
  if (!userId) return [];
  try {
    const snap = await getDocs(query(collection(db, 'users', userId, 'blockedUsers'), limit(100)));
    return snap.docs.map((d) => {
      const data: any = d.data() || {};
      return {
        id: d.id,
        displayName: data.displayName ? String(data.displayName) : undefined,
        createdAtMs: data.createdAt ? toTimestampMs(data.createdAt) : undefined,
      };
    });
  } catch {
    return [];
  }
}

export async function blockCommunityUser(
  userId: string,
  targetUserId: string,
  displayName?: string,
): Promise<void> {
  if (!userId || !targetUserId || userId === targetUserId) return;
  const ref = doc(db, 'users', userId, 'blockedUsers', targetUserId);
  const payload: Record<string, any> = {
    targetUserId,
    createdAt: serverTimestamp(),
  };
  const cleanName = String(displayName || '').trim().slice(0, 100);
  if (cleanName) payload.displayName = cleanName;
  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${userId}/blockedUsers/${targetUserId}`);
  }
}

export async function unblockCommunityUser(userId: string, targetUserId: string): Promise<void> {
  if (!userId || !targetUserId) return;
  try {
    await deleteDoc(doc(db, 'users', userId, 'blockedUsers', targetUserId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/blockedUsers/${targetUserId}`);
  }
}

export async function reportCommunityPost(
  postId: string,
  reporterId: string,
  reason: string,
): Promise<void> {
  try {
    await addDoc(collection(db, 'reports'), {
      targetType: 'communityPost',
      contentId: postId,
      reportedBy: reporterId,
      reason: reason.trim().slice(0, 400) || 'محتوى مخالف',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reports');
  }
}

export async function reportCommunityComment(
  postId: string,
  commentId: string,
  reporterId: string,
  reason: string,
): Promise<void> {
  try {
    await addDoc(collection(db, 'reports'), {
      targetType: 'communityComment',
      contentId: commentId,
      postId,
      reportedBy: reporterId,
      reason: reason.trim().slice(0, 400) || 'تعليق مخالف',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reports');
  }
}
