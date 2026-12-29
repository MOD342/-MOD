import React from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../firebase';

export interface MentionUserCandidate {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  role?: string | null;
}

export interface ActiveMentionToken {
  query: string;
  startIndex: number;
  endIndex: number;
}

const USERS_CACHE_TTL_MS = 2 * 60 * 1000;
let cachedUsers: MentionUserCandidate[] = [];
let cachedUsersAt = 0;
let inflightLoad: Promise<MentionUserCandidate[]> | null = null;

// Extra candidates learned from visible posts/comments for instant zero-read suggestions
const knownCandidatesById = new Map<string, MentionUserCandidate>();

export function buildMentionHandle(displayName?: string, username?: string, uid?: string): string {
  const cleanUsername = String(username || '').trim().replace(/^@+/, '').replace(/\s+/g, '_');
  if (cleanUsername) return cleanUsername;
  const cleanName = String(displayName || '').trim().replace(/^@+/, '').replace(/\s+/g, '_');
  if (cleanName) return cleanName.slice(0, 36);
  return uid ? uid.slice(0, 8) : 'user';
}

function normalizeKey(value: string): string {
  return String(value || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function registerMentionCandidates(
  entries: Array<{
    uid?: string;
    displayName?: string;
    username?: string;
    photoURL?: string;
    role?: string | null;
  }>,
): void {
  for (const e of entries) {
    const uid = String(e.uid || '').trim();
    const displayName = String(e.displayName || '').trim();
    if (!uid || !displayName) continue;
    const handle = buildMentionHandle(displayName, e.username, uid);
    knownCandidatesById.set(uid, {
      uid,
      displayName,
      handle,
      photoURL: String(e.photoURL || ''),
      role: e.role || null,
    });
  }
}

async function ensureUsersLoaded(): Promise<MentionUserCandidate[]> {
  const now = Date.now();
  if (cachedUsers.length > 0 && now - cachedUsersAt < USERS_CACHE_TTL_MS) {
    return cachedUsers;
  }
  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(80)));
      const list: MentionUserCandidate[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        const displayName = String(d?.displayName || d?.name || '').trim();
        if (!displayName) return;
        const candidate: MentionUserCandidate = {
          uid: docSnap.id,
          displayName,
          handle: buildMentionHandle(displayName, d?.username, docSnap.id),
          photoURL: String(d?.photoURL || d?.photoUrl || ''),
          role: d?.role || null,
        };
        list.push(candidate);
        knownCandidatesById.set(candidate.uid, candidate);
      });
      cachedUsers = list;
      cachedUsersAt = Date.now();
      return list;
    } catch {
      return cachedUsers;
    } finally {
      inflightLoad = null;
    }
  })();

  return inflightLoad;
}

export async function searchMentionUsers(
  rawQuery: string,
  options?: { excludeUid?: string; maxResults?: number },
): Promise<MentionUserCandidate[]> {
  const maxResults = options?.maxResults || 6;
  const q = normalizeKey(rawQuery);
  await ensureUsersLoaded();

  const merged = new Map<string, MentionUserCandidate>();
  for (const item of knownCandidatesById.values()) {
    merged.set(item.uid, item);
  }
  for (const item of cachedUsers) {
    if (!merged.has(item.uid)) merged.set(item.uid, item);
  }

  const all = Array.from(merged.values()).filter(
    (u) => !options?.excludeUid || u.uid !== options.excludeUid,
  );

  if (!q) return all.slice(0, maxResults);

  const exactOrPrefix: MentionUserCandidate[] = [];
  const contains: MentionUserCandidate[] = [];

  for (const u of all) {
    const h = normalizeKey(u.handle);
    const n = normalizeKey(u.displayName);
    if (h.startsWith(q) || n.startsWith(q)) exactOrPrefix.push(u);
    else if (h.includes(q) || n.includes(q)) contains.push(u);
  }

  return [...exactOrPrefix, ...contains].slice(0, maxResults);
}

/**
 * Detects an active `@query` right before the caret position in an input/textarea.
 */
export function detectActiveMention(
  text: string,
  cursorPosition: number | null | undefined,
): ActiveMentionToken | null {
  if (!text) return null;
  const pos =
    typeof cursorPosition === 'number' && cursorPosition >= 0
      ? Math.min(cursorPosition, text.length)
      : text.length;
  const before = text.slice(0, pos);
  const match = before.match(/(?:^|[\s\n(«"'])(@([^\s@.,،!?;:()\[\]{}"'«»]{0,32}))$/);
  if (!match) return null;
  const token = match[1];
  const queryText = match[2] || '';
  return {
    query: queryText,
    startIndex: pos - token.length,
    endIndex: pos,
  };
}

export function applyMentionSelection(
  text: string,
  token: ActiveMentionToken,
  candidate: MentionUserCandidate,
): { nextText: string; nextCursor: number } {
  const replacement = `@${candidate.handle} `;
  const nextText = text.slice(0, token.startIndex) + replacement + text.slice(token.endIndex);
  return {
    nextText,
    nextCursor: token.startIndex + replacement.length,
  };
}

export function extractMentionHandles(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/@([^\s@.,،!?;:()\[\]{}"'«»]+)/g);
  if (!matches) return [];
  const unique = new Set<string>();
  for (const m of matches) {
    const h = m.slice(1).trim();
    if (h.length >= 2) unique.add(h);
    if (unique.size >= 8) break;
  }
  return Array.from(unique);
}

export async function resolveMentionedUserIds(
  text: string,
  options?: { excludeUid?: string; explicitMentions?: Record<string, string> },
): Promise<string[]> {
  const handles = extractMentionHandles(text);
  if (handles.length === 0) return [];

  const resolved = new Set<string>();
  const unresolved: string[] = [];

  for (const handle of handles) {
    const key = normalizeKey(handle);
    const explicitUid = options?.explicitMentions?.[key];
    if (explicitUid) {
      if (explicitUid !== options?.excludeUid) resolved.add(explicitUid);
      continue;
    }
    unresolved.push(handle);
  }

  if (unresolved.length > 0) {
    await ensureUsersLoaded();
    const lookup = new Map<string, string>();
    const addToLookup = (u: MentionUserCandidate) => {
      lookup.set(normalizeKey(u.handle), u.uid);
      lookup.set(normalizeKey(u.displayName), u.uid);
      lookup.set(normalizeKey(u.displayName.replace(/\s+/g, '_')), u.uid);
    };
    for (const u of cachedUsers) addToLookup(u);
    for (const u of knownCandidatesById.values()) addToLookup(u);

    for (const handle of unresolved) {
      const key = normalizeKey(handle);
      let uid = lookup.get(key);
      if (!uid) {
        try {
          const rawName = handle.replace(/_/g, ' ').trim();
          const snap = await getDocs(
            query(collection(db, 'users'), where('displayName', '==', rawName), limit(1)),
          );
          if (!snap.empty) {
            uid = snap.docs[0].id;
          }
        } catch {}
      }
      if (uid && uid !== options?.excludeUid) resolved.add(uid);
    }
  }

  return Array.from(resolved).slice(0, 6);
}

export async function resolveUserIdByMentionHandle(handle: string): Promise<string | null> {
  const ids = await resolveMentionedUserIds(`@${handle.replace(/^@+/, '')}`);
  return ids[0] || null;
}

export function renderTextWithMentions(
  text: string,
  onMentionClick?: (handle: string) => void,
  accentClassName = 'text-purple-400 hover:text-purple-300 bg-purple-600/10',
): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(@[^\s@.,،!?;:()\[\]{}"'«»]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('@') && part.length > 1) {
      const handle = part.slice(1);
      return React.createElement(
        'button',
        {
          key: `m-${idx}-${handle}`,
          type: 'button',
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            onMentionClick?.(handle);
          },
          className: `inline font-black px-1 py-0.5 rounded-md mx-0.5 transition cursor-pointer ${accentClassName}`,
          dir: 'auto',
        },
        part,
      );
    }
    return React.createElement(React.Fragment, { key: `t-${idx}` }, part);
  });
}
