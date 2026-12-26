import { db, auth } from '../firebase';
import { doc, getDoc, setDoc, deleteDoc, collection, query, getDocs, getCountFromServer, serverTimestamp, addDoc, updateDoc, orderBy } from 'firebase/firestore';
import { OperationType, handleFirestoreError } from '../firebaseUtils';
import {
  DEFAULT_PRODUCTION_API_URL,
  normalizeRemoteApiUrl,
  syncGlobalPermanentApiUrlFromConfig,
} from '../utils/apiUrl';
import {
  normalizeSourcesRegistry,
  setRuntimeSourcesRegistry,
  type SourcesRegistryConfig,
} from '../sources/registry';

export type RoleLevel = 'owner' | 'admin' | 'moderator' | 'user';

export const ADMIN_EMAILS = [
  '342.mod@gmail.com',
  '342.mog@gmail.com',
  'mod.mg.342@gmail.com'
];

export const OWNER_UIDS = [
  'IYLv7bRb89W4rifLQFDAfYlf2fN2',
  'IoHKK83ujDVJrsVFFloWzNbtVKp2'
];

export const isStaffEmail = (email?: string | null): boolean => {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.some(adminEmail => adminEmail.toLowerCase() === clean);
};

export const isPermanentOwnerIdentity = (
  uid?: string | null,
  email?: string | null,
  emailVerified?: boolean | null
): boolean => {
  if (uid && OWNER_UIDS.includes(uid)) return true;
  return isStaffEmail(email) && emailVerified === true;
};

export interface GlobalRole {
  id: string;
  uid: string;
  role: RoleLevel;
  assignedBy?: string;
  assignedAt?: any;
}

export interface ModPermissions {
  canBan: boolean;
  canNotify: boolean;
  canManageSettings: boolean;
  canViewRoles: boolean;
}

export interface AuditLogEntry {
  id?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  actionType: string;
  targetLabel: string;
  details: string;
  createdAt?: any;
}

export interface PromoCodeEntry {
  id: string;
  code: string;
  rewardCoins: number;
  rewardXp: number;
  maxUses: number;
  usedCount: number;
  redeemedBy: string[];
  active: boolean;
  createdBy: string;
  createdAt?: any;
}

export type SensitiveModerationAction =
  | 'access_dashboard'
  | 'delete_content'
  | 'edit_comment'
  | 'resolve_report'
  | 'manage_recommendations'
  | 'manage_suggestions'
  | 'edit_member_stats'
  | 'restrict_member'
  | 'ban_user'
  | 'unban_user'
  | 'assign_role'
  | 'manage_mod_permissions'
  | 'manage_promos'
  | 'mass_grant'
  | 'send_broadcast'
  | 'manage_settings'
  | 'manage_cache_queue'
  | 'reset_all_accounts'
  | 'factory_wipe';

export interface ServerVerifiedSession {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: RoleLevel;
  permissions: ModPermissions;
  verifiedVia: string;
  verifiedAt: string;
}

export async function getAdminAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يجب تسجيل الدخول أولاً للتحقق من صلاحيات الإدارة عبر الخادم.');
  }
  const idToken = await currentUser.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && value.constructor === Object) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

async function ensureSettingsWriteAuthorized(targetId: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('يجب تسجيل الدخول بحساب الإدارة أولاً لحفظ التعديلات.');
  }

  let serverVerified = false;
  try {
    let headers = await getAdminAuthHeaders(false);
    const callAuth = async (hdrs: Record<string, string>) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        return await fetch('/api/admin/authorize-action', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({
            action: 'manage_settings',
            targetId,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let res = await callAuth(headers);
    if (res.status === 401) {
      headers = await getAdminAuthHeaders(true);
      res = await callAuth(headers);
    }

    if (res.ok) {
      const body = await res.json().catch(() => null);
      if (body?.success && body?.authorized) {
        serverVerified = true;
      } else if (body?.authorized === false) {
        throw new Error(
          body?.message || 'رفض الخادم تنفيذ التعديل لعدم كفاية صلاحيات الإدارة.',
        );
      }
    } else if (res.status === 403 || res.status === 401) {
      const errBody = await res.json().catch(() => null);
      throw new Error(
        errBody?.message || 'رفض الخادم تنفيذ التعديل لعدم كفاية صلاحيات الإدارة.',
      );
    }
  } catch (authErr: any) {
    const msg = String(authErr?.message || '');
    if (msg.includes('رفض الخادم') || msg.includes('صلاحيات الإدارة')) {
      throw authErr;
    }
  }

  if (!serverVerified) {
    const role = await moderationService.getCurrentUserRole(auth.currentUser);
    if (
      role !== 'owner' &&
      role !== 'admin' &&
      !isPermanentOwnerIdentity(auth.currentUser.uid, auth.currentUser.email, auth.currentUser.emailVerified)
    ) {
      const perms = await moderationService.getModPermissions();
      if (!perms.canManageSettings) {
        throw new Error('لا تملك صلاحيات تعديل إعدادات المنصة.');
      }
    }
  }
}

export const moderationService = {
  /**
   * Verifies the current user's session and role on the backend using Firebase Admin SDK.
   */
  verifyServerAdminSession: async (): Promise<ServerVerifiedSession | null> => {
    if (!auth.currentUser) return null;
    try {
      let headers = await getAdminAuthHeaders(false);
      let res = await fetch('/api/admin/verify-session', {
        method: 'GET',
        headers,
      });
      if (res.status === 401) {
        headers = await getAdminAuthHeaders(true);
        res = await fetch('/api/admin/verify-session', {
          method: 'GET',
          headers,
        });
      }
      if (!res.ok) {
        return null;
      }
      const data = await res.json();
      if (data?.success && data?.session) {
        return data.session as ServerVerifiedSession;
      }
      return null;
    } catch (error) {
      console.warn('[moderationService] Server session verification warning:', error);
      return null;
    }
  },

  /**
   * Enforces a server-side permission check using Firebase Admin SDK before executing any sensitive moderation action.
   * Throws an error if the user is not authorized on the server.
   */
  authorizeServerModerationAction: async (
    action: SensitiveModerationAction,
    targetId?: string,
    metadata?: Record<string, any>
  ): Promise<void> => {
    let headers = await getAdminAuthHeaders(false);
    let res = await fetch('/api/admin/authorize-action', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action,
        targetId,
        metadata,
      }),
    });

    if (res.status === 401) {
      headers = await getAdminAuthHeaders(true);
      res = await fetch('/api/admin/authorize-action', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          targetId,
          metadata,
        }),
      });
    }

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.authorized) {
      const errMsg =
        data?.message ||
        'رفض الخادم (Firebase Admin SDK) تنفيذ هذا الإجراء الحساس لعدم كفاية الصلاحيات.';
      throw new Error(errMsg);
    }
  },

  getModPermissions: async (): Promise<ModPermissions> => {
    try {
      const snap = await getDoc(doc(db, 'globalSettings', 'modPermissions'));
      if (snap.exists()) {
        return snap.data() as ModPermissions;
      }
    } catch(error: any) {
      console.warn("[moderationService] Offline/notice for modPermissions:", error?.message || error);
    }
    // Default permissions
    return {
      canBan: false,
      canNotify: false,
      canManageSettings: false,
      canViewRoles: false
    };
  },
  
  updateModPermissions: async (perms: ModPermissions): Promise<void> => {
    if (!auth.currentUser) {
      throw new Error('يجب تسجيل الدخول بحساب الإدارة أولاً لحفظ الصلاحيات.');
    }
    await moderationService.authorizeServerModerationAction('manage_mod_permissions', 'modPermissions', perms);
    try {
      await setDoc(doc(db, 'globalSettings', 'modPermissions'), stripUndefinedDeep(perms));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'globalSettings');
    }
  },

  getGlobalSettings: async (id: string): Promise<any> => {
    try {
      const snap = await getDoc(doc(db, 'globalSettings', id));
      if (snap.exists()) {
        return snap.data();
      }
    } catch(error: any) {
      console.warn(`[moderationService] Offline/notice loading settings '${id}':`, error?.message || error);
    }
    return null;
  },

  updateGlobalSettings: async (id: string, data: any): Promise<void> => {
    await ensureSettingsWriteAuthorized(id);
    const cleanedData = stripUndefinedDeep(data || {});
    try {
      await setDoc(doc(db, 'globalSettings', id), cleanedData, { merge: true });
    } catch (error: any) {
      if (error?.code === 'permission-denied') {
        throw new Error(`تم رفض حفظ (${id}) من قواعد Firestore. تأكد من تسجيل الدخول بحساب المالك أو المدير.`);
      }
      handleFirestoreError(error, OperationType.WRITE, `globalSettings/${id}`);
      throw error;
    }
  },

  /**
   * Updates the global permanent backend API URL in Firestore (`globalSettings/apiConfig`)
   * and syncs the local runtime immediately.
   * Deliberately resilient: if the previously configured backend host is down or unreachable,
   * Firestore Security Rules (`isModeratorAuth()`) and verified client role checks guard the write
   * so the administrator is never locked out from recovering or migrating the permanent API URL.
   */
  updateGlobalApiConfig: async (params: {
    permanentApiUrl: string;
    previousApiUrl?: string;
    resetToDefault?: boolean;
  }): Promise<{ permanentApiUrl: string; updatedAtMs: number }> => {
    if (!auth.currentUser) {
      throw new Error('يجب تسجيل الدخول بحساب الإدارة لتحديث الرابط الدائم.');
    }

    const cleanUrl = params.resetToDefault
      ? DEFAULT_PRODUCTION_API_URL.replace(/\/+$/, '')
      : normalizeRemoteApiUrl(params.permanentApiUrl);

    if (!cleanUrl) {
      throw new Error('الرابط الدائم غير صالح. يجب أن يبدأ بـ https:// أو http:// ولا يكون نطاق معاينة مؤقت.');
    }

    // Best-effort server authorization check (only abort if server explicitly returns 401/403 denial)
    try {
      const headers = await getAdminAuthHeaders(false);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch('/api/admin/authorize-action', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'manage_settings',
            targetId: 'apiConfig',
            metadata: { permanentApiUrl: cleanUrl },
          }),
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          const errBody = await res.json().catch(() => null);
          throw new Error(
            errBody?.message || 'رفض الخادم تنفيذ التعديل لعدم كفاية صلاحيات الإدارة.',
          );
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (authErr: any) {
      const msg = String(authErr?.message || '');
      if (msg.includes('رفض الخادم') || msg.includes('صلاحيات الإدارة')) {
        throw authErr;
      }
      // Old backend host unreachable/5xx/timeout: fall through to role check + Firestore rules
      const role = await moderationService.getCurrentUserRole(auth.currentUser);
      if (role !== 'owner' && role !== 'admin' && !isPermanentOwnerIdentity(auth.currentUser.uid, auth.currentUser.email, auth.currentUser.emailVerified)) {
        const perms = await moderationService.getModPermissions();
        if (!perms.canManageSettings) {
          throw new Error('لا تملك صلاحيات تعديل الرابط الدائم للمنصة.');
        }
      }
    }

    const updatedAtMs = Date.now();
    try {
      await setDoc(
        doc(db, 'globalSettings', 'apiConfig'),
        {
          permanentApiUrl: cleanUrl,
          previousApiUrl: params.previousApiUrl || '',
          updatedAtMs,
          updatedAt: serverTimestamp(),
          updatedAtIso: new Date(updatedAtMs).toISOString(),
          updatedByUid: auth.currentUser.uid,
          updatedByEmail: (auth.currentUser.email || '').trim().toLowerCase(),
        },
        { merge: true },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'globalSettings');
    }

    syncGlobalPermanentApiUrlFromConfig(cleanUrl, updatedAtMs);
    return { permanentApiUrl: cleanUrl, updatedAtMs };
  },

  updateGlobalSourcesRegistry: async (
    registryInput: Partial<SourcesRegistryConfig> & { sources: any[] },
  ): Promise<SourcesRegistryConfig> => {
    if (!auth.currentUser) {
      throw new Error('يجب تسجيل الدخول بحساب الإدارة لحفظ وتعميم سجل المصادر.');
    }

    const updatedAtMs = Date.now();
    const updatedAtIso = new Date(updatedAtMs).toISOString();
    const updatedByEmail = (auth.currentUser.email || '').trim().toLowerCase();

    const normalized = normalizeSourcesRegistry({
      ...registryInput,
      updatedAtMs,
      updatedAtIso,
      updatedByEmail,
    });

    try {
      const headers = await getAdminAuthHeaders(false);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch('/api/admin/authorize-action', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'manage_settings',
            targetId: 'sourcesRegistry',
            metadata: { count: normalized.sources.length },
          }),
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          const errBody = await res.json().catch(() => null);
          throw new Error(
            errBody?.message || 'رفض الخادم تعديل المصادر لعدم كفاية صلاحيات الإدارة.',
          );
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (authErr: any) {
      const msg = String(authErr?.message || '');
      if (msg.includes('رفض الخادم') || msg.includes('صلاحيات الإدارة')) {
        throw authErr;
      }
      const role = await moderationService.getCurrentUserRole(auth.currentUser);
      if (
        role !== 'owner' &&
        role !== 'admin' &&
        !isPermanentOwnerIdentity(auth.currentUser.uid, auth.currentUser.email, auth.currentUser.emailVerified)
      ) {
        const perms = await moderationService.getModPermissions();
        if (!perms.canManageSettings) {
          throw new Error('لا تملك صلاحيات تعديل إعدادات المصادر.');
        }
      }
    }

    try {
      await setDoc(doc(db, 'globalSettings', 'sourcesRegistry'), {
        version: normalized.version,
        updatedAtMs: normalized.updatedAtMs,
        updatedAtIso,
        updatedByEmail,
        updatedByUid: auth.currentUser.uid,
        sources: normalized.sources,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'globalSettings');
    }

    return setRuntimeSourcesRegistry(normalized, true);
  },

  getAppStats: async (): Promise<any> => {
    try {
      const [usersCount, rolesCount, bansCount, reportsCount, commentsCount] = await Promise.all([
        getCountFromServer(collection(db, 'users')),
        getCountFromServer(collection(db, 'globalRoles')),
        getCountFromServer(collection(db, 'bannedUsers')),
        getCountFromServer(collection(db, 'reports')),
        getCountFromServer(collection(db, 'comments')),
      ]);

      return {
        totalUsers: usersCount.data().count,
        totalRoles: rolesCount.data().count,
        totalBans: bansCount.data().count,
        totalReports: reportsCount.data().count,
        totalComments: commentsCount.data().count,
      };
    } catch (error: any) {
       console.warn("[moderationService] Could not aggregate real-time app stats (offline fallback active):", error?.message || error);
       return {
         totalUsers: 0,
         totalRoles: 0,
         totalBans: 0,
         totalReports: 0,
         totalComments: 0
       };
    }
  },

  // Check role
  getCurrentUserRole: async (providedUser?: any): Promise<RoleLevel> => {
    const targetUser = providedUser || auth.currentUser;
    if (!targetUser) return 'user';
    
    const email = targetUser.email;
    const uid = targetUser.uid || targetUser.id;
    const isVerifiedOwner =
      OWNER_UIDS.includes(uid) ||
      (isStaffEmail(email) && targetUser.emailVerified === true);

    if (isVerifiedOwner) {
      if (uid) {
        setDoc(doc(db, 'globalRoles', uid), {
          role: 'owner',
          email: (email || '').trim().toLowerCase(),
          assignedAt: serverTimestamp(),
          assignedBy: 'system_bootstrap'
        }, { merge: true }).catch(() => {});
      }
      return 'owner';
    }
    
    try {
      const uid = targetUser.uid || targetUser.id;
      if (uid) {
        const snap = await getDoc(doc(db, 'globalRoles', uid));
        if (snap.exists()) {
          return snap.data().role as RoleLevel;
        }
      }
    } catch(error: any) {
      console.warn("[moderationService] Offline/notice for globalRoles:", error?.message || error);
    }
    return 'user';
  },

  getAllRoles: async (): Promise<GlobalRole[]> => {
    try {
      const q = query(collection(db, 'globalRoles'));
      const snap = await getDocs(q);
      const roles: GlobalRole[] = [];
      snap.forEach(doc => {
        roles.push({ ...doc.data(), id: doc.id, uid: doc.id } as GlobalRole);
      });
      return roles;
    } catch(error) {
       handleFirestoreError(error, OperationType.GET, 'globalRoles');
       return [];
    }
  },

  reportContent: async (
    contentId: string,
    contentType: 'comment' | 'recommendation' | 'arena_post' | 'leak',
    reason: string,
    extra?: {
      contentText?: string;
      authorId?: string;
      authorName?: string;
      animeId?: string;
      animeTitle?: string;
    }
  ): Promise<void> => {
    if (!auth.currentUser) return;
    try {
      await addDoc(collection(db, 'reports'), {
        contentId,
        contentType,
        reason,
        reporterId: auth.currentUser.uid,
        contentText: extra?.contentText || '',
        authorId: extra?.authorId || '',
        authorName: extra?.authorName || '',
        animeId: extra?.animeId || '',
        animeTitle: extra?.animeTitle || '',
        createdAt: serverTimestamp(),
        status: 'pending'
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'reports');
    }
  },

  getReports: async (): Promise<any[]> => {
    try {
      const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const items: any[] = [];
      snap.forEach(d => {
        items.push({ id: d.id, ...d.data() });
      });
      return items;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'reports');
      return [];
    }
  },

  resolveReport: async (
    reportId: string,
    resolution: 'deleted_content' | 'dismissed',
    contentType?: 'comment' | 'recommendation' | 'arena_post' | 'leak',
    contentId?: string
  ): Promise<void> => {
    await moderationService.authorizeServerModerationAction('resolve_report', reportId, {
      resolution,
      contentType,
      contentId,
    });
    try {
      await updateDoc(doc(db, 'reports', reportId), {
        status: 'resolved',
        resolution,
        resolvedAt: serverTimestamp(),
        resolvedBy: auth.currentUser?.uid
      });

      if (resolution === 'deleted_content' && contentType && contentId) {
        if (contentType === 'comment') {
          await deleteDoc(doc(db, 'comments', contentId));
        } else if (contentType === 'recommendation') {
          await deleteDoc(doc(db, 'recommendations', contentId));
        } else if (contentType === 'arena_post') {
          await deleteDoc(doc(db, 'arenaFeed', contentId));
        } else if (contentType === 'leak') {
          await deleteDoc(doc(db, 'otakuLeaks', contentId));
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'reports');
    }
  },
  
  assignRole: async (id: string, role: RoleLevel): Promise<void> => {
    if (!auth.currentUser) throw new Error('Not auth');
    if (OWNER_UIDS.includes(id) && role !== 'owner') {
      throw new Error('لا يمكن تخفيض رتبة حساب مالك المنصة الدائم.');
    }
    await moderationService.authorizeServerModerationAction('assign_role', id, { targetRole: role });
    try {
      if (role === 'user') {
         await deleteDoc(doc(db, 'globalRoles', id));
      } else {
         await setDoc(doc(db, 'globalRoles', id), {
           role,
           assignedBy: auth.currentUser.uid,
           assignedAt: serverTimestamp()
         });
      }
    } catch(error) {
      handleFirestoreError(error, OperationType.WRITE, 'globalRoles');
    }
  },

  banUser: async (id: string, reason: string): Promise<void> => {
    if (!auth.currentUser) return;
    if (OWNER_UIDS.includes(id)) {
      throw new Error('لا يمكن حظر حساب مالك المنصة الدائم.');
    }
    await moderationService.authorizeServerModerationAction('ban_user', id, { reason });
    try {
      await setDoc(doc(db, 'bannedUsers', id), {
        reason,
        bannedBy: auth.currentUser.uid,
        bannedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'bannedUsers');
    }
  },
  
  unbanUser: async (id: string): Promise<void> => {
    await moderationService.authorizeServerModerationAction('unban_user', id);
    try {
      await deleteDoc(doc(db, 'bannedUsers', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'bannedUsers');
    }
  },

  getBannedUsers: async (): Promise<any[]> => {
    try {
      const q = query(collection(db, 'bannedUsers'));
      const snap = await getDocs(q);
      const bans: any[] = [];
      snap.forEach(doc => {
        bans.push({ ...doc.data(), id: doc.id, uid: doc.id });
      });
      return bans;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'bannedUsers');
      return [];
    }
  },

  getAllUsers: async (): Promise<any[]> => {
    try {
      const snap = await getDocs(collection(db, 'users'));
      const items: any[] = [];
      snap.forEach(doc => {
        items.push({ ...doc.data(), id: doc.id, uid: doc.id });
      });
      return items;
    } catch (error) {
       console.error("Failed to fetch all users", error);
       return [];
    }
  },

  updateUserCoinsAndXP: async (id: string, coins: number, xp: number, level: number): Promise<void> => {
    await moderationService.authorizeServerModerationAction('edit_member_stats', id, { coins, xp, level });
    try {
      await updateDoc(doc(db, 'users', id), {
        coins: Number(coins),
        xp: Number(xp),
        level: Number(level)
      });
    } catch (error) {
      console.error("Failed to update user stats", error);
      throw error;
    }
  },

  restrictMember: async (id: string, restrictions: { isMuted: boolean; isGamesRestricted?: boolean; isCoinsRestricted?: boolean }): Promise<void> => {
    await moderationService.authorizeServerModerationAction('restrict_member', id, restrictions);
    try {
      const patch: Record<string, boolean> = {
        isMuted: Boolean(restrictions.isMuted),
      };
      if (restrictions.isGamesRestricted !== undefined) {
        patch.isGamesRestricted = Boolean(restrictions.isGamesRestricted);
      }
      if (restrictions.isCoinsRestricted !== undefined) {
        patch.isCoinsRestricted = Boolean(restrictions.isCoinsRestricted);
      }
      await updateDoc(doc(db, 'users', id), patch);
    } catch (error) {
      console.error("Failed to restrict member in Firestore", error);
      throw error;
    }
  },

  deleteComment: async (commentId: string): Promise<void> => {
    await moderationService.authorizeServerModerationAction('delete_content', commentId);
    try {
      await deleteDoc(doc(db, 'comments', commentId));
    } catch(error) {
      handleFirestoreError(error, OperationType.DELETE, 'comments');
    }
  },

  deleteRecommendation: async (recId: string): Promise<void> => {
    await moderationService.authorizeServerModerationAction('manage_recommendations', recId);
    try {
      await deleteDoc(doc(db, 'recommendations', recId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'recommendations');
    }
  },

  resetAllAccounts: async (): Promise<void> => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    await moderationService.authorizeServerModerationAction('reset_all_accounts');
    
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      
      const promises = usersSnap.docs.map(async (userDoc) => {
        const id = userDoc.id;
        
        const entriesSnap = await getDocs(collection(db, 'users', id, 'animeEntries'));
        const deletePromises = entriesSnap.docs.map(d => 
          deleteDoc(doc(db, 'users', id, 'animeEntries', d.id))
        );
        await Promise.all(deletePromises);
        
        await updateDoc(doc(db, 'users', id), {
          xp: 0,
          level: 1,
          coins: 0,
          completedAnimeCount: 0,
          totalEpisodesWatched: 0,
          purchasedItems: [],
          listCount: 0,
          unlockedRewards: [],
          hasClaimedCorrectionBadge: false
        });
      });
      
      await Promise.all(promises);
    } catch (error) {
       console.error("Error resetting all accounts:", error);
       throw error;
    }
  },

  purgeAllCloudCaches: async (): Promise<{ deletedDocs: number; collectionsCleared: number; permissionLimited: boolean }> => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    await moderationService.authorizeServerModerationAction('manage_cache_queue');

    let deletedDocs = 0;
    let collectionsCleared = 0;
    let permissionLimited = false;

    const deleteInChunks = async (refs: any[]) => {
      for (let i = 0; i < refs.length; i += 25) {
        const chunk = refs.slice(i, i + 25);
        await Promise.all(
          chunk.map(async (ref) => {
            await deleteDoc(ref).catch(() => {});
            deletedDocs++;
          })
        );
      }
    };

    // 1. catalog_anime + nested segments subcollection
    try {
      const animeSnap = await getDocs(collection(db, 'catalog_anime'));
      for (let i = 0; i < animeSnap.docs.length; i += 10) {
        const batchDocs = animeSnap.docs.slice(i, i + 10);
        await Promise.all(
          batchDocs.map(async (d) => {
            try {
              const segSnap = await getDocs(collection(db, 'catalog_anime', d.id, 'segments'));
              if (!segSnap.empty) {
                await deleteInChunks(segSnap.docs.map((sd) => doc(db, 'catalog_anime', d.id, 'segments', sd.id)));
              }
            } catch {}
            await deleteDoc(doc(db, 'catalog_anime', d.id)).catch(() => {});
            deletedDocs++;
          })
        );
      }
      collectionsCleared++;
    } catch (err: any) {
      if (String(err?.code || err?.message || '').includes('permission')) {
        permissionLimited = true;
      } else {
        console.warn('[purgeAllCloudCaches] catalog_anime warning:', err);
      }
    }

    // 2. Top-level cloud catalog & intelligence cache collections
    const cacheCollections = [
      'catalog_bundles',
      'catalog_manga',
      'catalog_chapter_pages',
      'server_intelligence',
      'server_cache',
    ];

    for (const colName of cacheCollections) {
      try {
        const snap = await getDocs(collection(db, colName));
        if (!snap.empty) {
          await deleteInChunks(snap.docs.map((d) => doc(db, colName, d.id)));
        }
        collectionsCleared++;
      } catch (err: any) {
        if (String(err?.code || err?.message || '').includes('permission')) {
          permissionLimited = true;
        } else {
          console.warn(`[purgeAllCloudCaches] ${colName} warning:`, err);
        }
      }
    }

    return { deletedDocs, collectionsCleared, permissionLimited };
  },

  factoryWipeForLaunch: async (): Promise<{ deletedDocs: number; deletedUsers: number }> => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    await moderationService.authorizeServerModerationAction('factory_wipe');
    let deletedDocs = 0;
    let deletedUsers = 0;

    // 1. Delete all users and their nested subcollections (animeEntries, customLists, tierList, notifications)
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      for (const userDoc of usersSnap.docs) {
        const uid = userDoc.id;
        const subCols = ['animeEntries', 'customLists', 'tierList', 'notifications'];
        for (const sub of subCols) {
          try {
            const subSnap = await getDocs(collection(db, 'users', uid, sub));
            if (!subSnap.empty) {
              await Promise.all(
                subSnap.docs.map(async (d) => {
                  await deleteDoc(doc(db, 'users', uid, sub, d.id)).catch(() => {});
                  deletedDocs++;
                })
              );
            }
          } catch {}
        }
        await deleteDoc(doc(db, 'users', uid)).catch(() => {});
        deletedUsers++;
        deletedDocs++;
      }
    } catch (err) {
      console.warn('[factoryWipeForLaunch] Users cleanup warning:', err);
    }

    // 2. Delete all top-level collections (accounts, content, caches, settings, roles, logs, etc.)
    const topCollections = [
      'usernames',
      'globalRoles',
      'bannedUsers',
      'reports',
      'comments',
      'recommendations',
      'ratings',
      'suggestions',
      'globalNotifications',
      'otakuLeaks',
      'arenaFeed',
      'battleRooms',
      'arenaBelt',
      'gameQuestions',
      'animeTrivia',
      'promoCodes',
      'server_cache',
      'catalog_bundles',
      'catalog_manga',
      'catalog_chapter_pages',
      'server_intelligence',
      'globalSettings',
      'auditLogs'
    ];

    // Clean catalog_anime and any nested segments first
    try {
      const animeSnap = await getDocs(collection(db, 'catalog_anime'));
      if (!animeSnap.empty) {
        await Promise.all(
          animeSnap.docs.map(async (d) => {
            try {
              const segSnap = await getDocs(collection(db, 'catalog_anime', d.id, 'segments'));
              for (const segDoc of segSnap.docs) {
                await deleteDoc(doc(db, 'catalog_anime', d.id, 'segments', segDoc.id)).catch(() => {});
                deletedDocs++;
              }
            } catch {}
            await deleteDoc(doc(db, 'catalog_anime', d.id)).catch(() => {});
            deletedDocs++;
          })
        );
      }
    } catch (err) {
      console.warn('[factoryWipeForLaunch] catalog_anime cleanup warning:', err);
    }

    for (const colName of topCollections) {
      try {
        const snap = await getDocs(collection(db, colName));
        if (!snap.empty) {
          await Promise.all(
            snap.docs.map(async (d) => {
              await deleteDoc(doc(db, colName, d.id)).catch(() => {});
              deletedDocs++;
            })
          );
        }
      } catch (err) {
        console.warn(`[factoryWipeForLaunch] Collection ${colName} cleanup warning:`, err);
      }
    }

    // 3. Re-register current staff owner role so the admin doesn't lose access
    if (auth.currentUser && isPermanentOwnerIdentity(auth.currentUser.uid, auth.currentUser.email, auth.currentUser.emailVerified)) {
      try {
        await setDoc(doc(db, 'globalRoles', auth.currentUser.uid), {
          role: 'owner',
          email: (auth.currentUser.email || '').trim().toLowerCase(),
          assignedAt: serverTimestamp(),
          assignedBy: 'launch_clean_slate'
        });
      } catch {}
    }

    return { deletedDocs, deletedUsers };
  },

  logAuditAction: async (params: {
    actionType: string;
    targetLabel: string;
    details: string;
    actorName?: string;
    actorRole?: string;
  }): Promise<void> => {
    if (!auth.currentUser) return;
    try {
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: auth.currentUser.uid,
        actorName: params.actorName || auth.currentUser.displayName || auth.currentUser.email || 'مشرف',
        actorRole: params.actorRole || 'staff',
        actionType: params.actionType,
        targetLabel: params.targetLabel,
        details: params.details,
        createdAt: serverTimestamp()
      });
    } catch (error) {
      console.warn('[moderationService] Failed to write audit log:', error);
    }
  },

  createPromoCode: async (params: {
    code: string;
    rewardCoins: number;
    rewardXp: number;
    maxUses: number;
  }): Promise<void> => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    const cleanCode = params.code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) throw new Error('Invalid code');
    await moderationService.authorizeServerModerationAction('manage_promos', cleanCode, params);
    await setDoc(doc(db, 'promoCodes', cleanCode), {
      code: cleanCode,
      rewardCoins: Math.max(0, Number(params.rewardCoins) || 0),
      rewardXp: Math.max(0, Number(params.rewardXp) || 0),
      maxUses: Math.max(1, Number(params.maxUses) || 50),
      usedCount: 0,
      redeemedBy: [],
      active: true,
      createdBy: auth.currentUser.uid,
      createdAt: serverTimestamp()
    });
  },

  togglePromoCode: async (codeId: string, active: boolean): Promise<void> => {
    await moderationService.authorizeServerModerationAction('manage_promos', codeId, { active });
    await updateDoc(doc(db, 'promoCodes', codeId), { active });
  },

  deletePromoCode: async (codeId: string): Promise<void> => {
    await moderationService.authorizeServerModerationAction('manage_promos', codeId);
    await deleteDoc(doc(db, 'promoCodes', codeId));
  },

  redeemPromoCode: async (
    userId: string,
    code: string
  ): Promise<{ rewardCoins: number; rewardXp: number }> => {
    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) throw new Error('يرجى إدخال كود صحيح');

    const promoRef = doc(db, 'promoCodes', cleanCode);
    const promoSnap = await getDoc(promoRef);
    if (!promoSnap.exists()) {
      throw new Error('الكود غير موجود أو غير صالح.');
    }

    const promoData = promoSnap.data() as PromoCodeEntry;
    if (!promoData.active) {
      throw new Error('تم إيقاف هذا الكود الترويجي من قبل الإدارة.');
    }

    const usedCount = Number(promoData.usedCount || 0);
    const maxUses = Number(promoData.maxUses || 1);
    if (usedCount >= maxUses) {
      throw new Error('انتهت جميع مرات استخدام هذا الكود.');
    }

    const redeemedBy = Array.isArray(promoData.redeemedBy) ? promoData.redeemedBy : [];
    if (redeemedBy.includes(userId)) {
      throw new Error('لقد قمت باسترداد هذا الكود مسبقاً!');
    }

    const rewardCoins = Math.max(0, Number(promoData.rewardCoins || 0));
    const rewardXp = Math.max(0, Number(promoData.rewardXp || 0));

    await updateDoc(promoRef, {
      usedCount: usedCount + 1,
      redeemedBy: [...redeemedBy, userId]
    });

    const userRef = doc(db, 'users', userId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const uData = userSnap.data();
      await updateDoc(userRef, {
        coins: Number(uData.coins || 0) + rewardCoins,
        xp: Number(uData.xp || 0) + rewardXp
      });
    }

    return { rewardCoins, rewardXp };
  },

  massGrantReward: async (params: {
    coins: number;
    xp: number;
    segment: 'all' | 'active_30' | 'elite';
  }): Promise<number> => {
    if (!auth.currentUser) throw new Error('Not authenticated');
    await moderationService.authorizeServerModerationAction('mass_grant', params.segment, params);
    const usersSnap = await getDocs(collection(db, 'users'));
    let count = 0;
    const addCoins = Math.max(0, Number(params.coins) || 0);
    const addXp = Math.max(0, Number(params.xp) || 0);
    if (addCoins === 0 && addXp === 0) return 0;

    const tasks = usersSnap.docs.map(async uDoc => {
      const d = uDoc.data();
      if (params.segment === 'elite' && Number(d.level || 1) < 15) return;
      if (params.segment === 'active_30' && Number(d.level || 1) < 3) return;
      const curCoins = Number(d.coins || 0);
      const curXp = Number(d.xp || 0);
      await updateDoc(doc(db, 'users', uDoc.id), {
        coins: curCoins + addCoins,
        xp: curXp + addXp
      });
      count++;
    });

    await Promise.all(tasks);
    return count;
  }
};

