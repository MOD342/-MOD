import firebaseConfig from '../firebase-applet-config.json';
import {
  getPrivacyPolicyHtml,
  getTermsOfServiceHtml,
  getAccountDeletionHtml,
  getAboutAppHtml,
} from './api/helpers/legalPages';
import { runDeepSourcesDiagnostics } from './sources/deepDiagnostics';
import { APP_RELEASE_DATE, APP_SIGNATURE, APP_VERSION } from './utils/appInfo';
import { type AntiCheatMediaType } from './utils/antiCheatEngine';
import {
  type EdgeKvLike,
  getOrCreateEdgeAntiCheatBank,
  verifyEdgeAntiCheatAnswer,
  getEdgeAntiCheatHint,
  listEdgeAntiCheatBanks,
  deleteEdgeAntiCheatBank,
  getEdgeQuotesBank,
  maybeRunQuarterlyQuotesRotation,
} from './utils/edgeBanksEngine';
import { LEGENDARY_ANIME_QUOTES } from './data/animeQuotesBank';

import {
  EDGE_CORS_HEADERS,
  handleEdgeAnimeDetails,
  handleEdgeTranslateSynopsis,
  handleEdgeAnimePoster,
  handleEdgeAnimePictures,
  handleEdgeAnimeServers,
  handleEdgeResolveDownload,
  handleEdgeResolvePlay,
  handleEdgeDownloadStream,
  handleEdgePlayStream,
  handleEdgeStreamProxy,
  handleEdgeDirectDownloadGet,
  handleEdgeExtractPost,
  handleEdgeDashboard,
  handleEdgeAnimeRecent,
  handleEdgeAnimeSearch,
  handleEdgeAnimeGenres,
  handleEdgeAnimeSeason,
  handleEdgeAnimeCollection,
  handleEdgeAnimeSchedule,
  handleEdgeMangaGenres,
  handleEdgeMangaHub,
  handleEdgeMangaRecentChapters,
  handleEdgeMangaSearch,
  handleEdgeMangaDetails,
  handleEdgeMangaChapters,
  handleEdgeMangaPages,
  handleEdgeMangaImageProxy,
  getEdgeCacheStats,
  setEdgeCacheMode,
  clearEdgeCache,
} from './utils/edgeAnimeEngine';

import {
  buildAdminCustomEmailTemplate,
  buildSecurityAlertEmailTemplate,
  buildWelcomeEmailTemplate,
  sanitizeHeaderText,
} from './services/emailTemplates';

import {
  getCircuitSnapshot,
  getDiscoveredRedirectsSnapshot,
  getSourcesRegistry,
  isAllowedSourceProxyHost,
  recordResolvedOriginRedirect,
  resetCircuitBreaker,
  syncSourcesRegistryFromFirestoreRest,
  type DiscoveredRedirectEntry,
  type MediaCategory,
} from './sources/registry';
import { probeSourcesRegistryHealth } from './sources/probe';
import {
  FCM_TOPICS,
  computeTrackedMediaTopic,
  deleteStaleFirestoreDoc,
  fetchUserFcmTokensFromFirestore,
  getGoogleServiceAccessToken,
  isFcmConfigured,
  runEdgePushCron,
  sendFcmV1Message,
  updateFcmTopicSubscription,
  type EdgeFcmEnv,
} from './utils/edgeFcmEngine';

export interface WorkerEnv extends EdgeFcmEnv {
  ASSETS: { fetch(input: Request | URL | string, init?: RequestInit): Promise<Response> };
  BACKEND_API_URL?: string;
  GEMINI_API_KEY?: string;
  PUBLIC_APP_URL?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  FCM_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  EDGE_TOKEN_SECRET?: string;
  MAL_CLIENT_ID?: string;
  TMDB_READ_TOKEN?: string;
  GMAIL_USER?: string;
  GMAIL_SENDER_NAME?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_SECRET?: string;
  ANDROID_APP_SHA256?: string;
  OTAKU_KV?: EdgeKvLike;
  OTAKU_R2?: {
    put(
      key: string,
      value: ArrayBuffer | Uint8Array | ReadableStream | string,
      options?: {
        httpMetadata?: {
          contentType?: string;
          cacheControl?: string;
        };
        customMetadata?: Record<string, string>;
      },
    ): Promise<any>;
    get(key: string): Promise<{
      body: ReadableStream;
      httpEtag?: string;
      size?: number;
      httpMetadata?: { contentType?: string; cacheControl?: string };
    } | null>;
    delete(keys: string | string[]): Promise<void>;
    list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
      objects: Array<{ key: string; size: number; uploaded: Date }>;
      truncated: boolean;
      cursor?: string;
    }>;
  };
}

type RoleLevel = 'owner' | 'admin' | 'moderator' | 'user';

interface ModPermissions {
  canBan: boolean;
  canNotify: boolean;
  canManageSettings: boolean;
  canViewRoles: boolean;
}

interface VerifiedEdgeAdminContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: RoleLevel;
  permissions: ModPermissions;
  verifiedVia: 'cloudflare_edge_jwks';
}

const ADMIN_EMAILS = [
  '342.mod@gmail.com',
  '342.mog@gmail.com',
  'mod.mg.342@gmail.com',
];

const OWNER_UIDS = [
  'IYLv7bRb89W4rifLQFDAfYlf2fN2',
  'IoHKK83ujDVJrsVFFloWzNbtVKp2',
];

const ROLE_WEIGHT: Record<RoleLevel, number> = {
  user: 0,
  moderator: 1,
  admin: 2,
  owner: 3,
};

const isStaffEmail = (email?: string | null): boolean => {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((e) => e.toLowerCase() === clean);
};

const CORS_HEADERS: Record<string, string> = {
  ...EDGE_CORS_HEADERS,
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
};

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
    },
  });
}

function decodeBase64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart(segment: string): any {
  const bytes = decodeBase64UrlToBytes(segment);
  const jsonStr = new TextDecoder().decode(bytes);
  return JSON.parse(jsonStr);
}

let cachedGoogleJwks: { keys: any[]; expiresAt: number } | null = null;

async function fetchGoogleSecureTokenJwks(forceRefresh = false): Promise<any[]> {
  if (!forceRefresh && cachedGoogleJwks && cachedGoogleJwks.expiresAt > Date.now()) {
    return cachedGoogleJwks.keys;
  }
  const res = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Google Firebase JWKS: HTTP ${res.status}`);
  }
  const json: any = await res.json();
  const keys = Array.isArray(json?.keys) ? json.keys : [];
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000) : 3600_000;
  cachedGoogleJwks = { keys, expiresAt: Date.now() + ttlMs };
  return keys;
}

async function verifyEdgeFirebaseToken(
  idToken: string,
  env: WorkerEnv
): Promise<{ uid: string; email: string; emailVerified: boolean }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJwtPart(headerB64);
  const payload = decodeJwtPart(payloadB64);

  if (header?.alg !== 'RS256' || !header?.kid) {
    throw new Error('Unsupported Firebase token algorithm or missing key ID');
  }

  let keys = await fetchGoogleSecureTokenJwks(false);
  let jwk = keys.find((k) => k?.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleSecureTokenJwks(true);
    jwk = keys.find((k) => k?.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Matching Google public JWK not found for Firebase token');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signedBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = decodeBase64UrlToBytes(signatureB64);
  const isValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signedBytes
  );
  if (!isValid) {
    throw new Error('Invalid Firebase ID token RSA signature');
  }

  const projectId = (env.FIREBASE_PROJECT_ID || firebaseConfig.projectId || '').trim();
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== projectId) {
    throw new Error('Invalid Firebase token audience');
  }
  if (payload?.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Invalid Firebase token issuer');
  }
  if (typeof payload?.sub !== 'string' || !payload.sub) {
    throw new Error('Missing Firebase token subject (uid)');
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired');
  }
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued in the future');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || '').trim().toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

async function fetchEdgeFirestoreDoc(
  collectionPath: string,
  docId: string,
  idToken: string,
  env: WorkerEnv
): Promise<Record<string, any> | null> {
  const projectId = (env.FIREBASE_PROJECT_ID || firebaseConfig.projectId || '').trim();
  const dbId = (env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || '(default)').trim();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(
    collectionPath
  )}/${encodeURIComponent(docId)}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    if (!json?.fields) return null;

    const parsed: Record<string, any> = {};
    for (const [k, v] of Object.entries<any>(json.fields)) {
      if ('stringValue' in v) parsed[k] = v.stringValue;
      else if ('booleanValue' in v) parsed[k] = Boolean(v.booleanValue);
      else if ('integerValue' in v) parsed[k] = Number(v.integerValue);
      else if ('doubleValue' in v) parsed[k] = Number(v.doubleValue);
      else if ('timestampValue' in v) parsed[k] = v.timestampValue;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function resolveEdgeAdminContext(
  request: Request,
  env: WorkerEnv
): Promise<{ ctx?: VerifiedEdgeAdminContext; idToken?: string; errorResponse?: Response }> {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match ? match[1].trim() : '';

  if (!idToken) {
    return {
      errorResponse: jsonResponse(
        {
          success: false,
          code: 'MISSING_AUTH_TOKEN',
          message: 'مطلوب رمز مصادقة Firebase Admin صالح للوصول إلى وظائف الإدارة.',
        },
        401
      ),
    };
  }

  let decoded: { uid: string; email: string; emailVerified: boolean };
  try {
    decoded = await verifyEdgeFirebaseToken(idToken, env);
  } catch (err: any) {
    return {
      errorResponse: jsonResponse(
        {
          success: false,
          code: 'INVALID_AUTH_TOKEN',
          message: err?.message || 'فشل التحقق من جلسة المشرف. يرجى إعادة تسجيل الدخول.',
        },
        401
      ),
    };
  }

  const { uid, email, emailVerified } = decoded;

  if (isStaffEmail(email) && !emailVerified && !OWNER_UIDS.includes(uid)) {
    return {
      errorResponse: jsonResponse(
        {
          success: false,
          code: 'OWNER_EMAIL_UNVERIFIED',
          message: 'يرجى تأكيد ملكية البريد الإلكتروني (أو تسجيل الدخول عبر Google) لتفعيل صلاحيات المالك الدائم.',
        },
        403
      ),
    };
  }

  if (OWNER_UIDS.includes(uid) || (emailVerified && isStaffEmail(email))) {
    return {
      idToken,
      ctx: {
        uid,
        email,
        emailVerified,
        role: 'owner',
        permissions: {
          canBan: true,
          canNotify: true,
          canManageSettings: true,
          canViewRoles: true,
        },
        verifiedVia: 'cloudflare_edge_jwks',
      },
    };
  }

  const banDoc = await fetchEdgeFirestoreDoc('bannedUsers', uid, idToken, env);
  if (banDoc) {
    return {
      idToken,
      ctx: {
        uid,
        email,
        emailVerified,
        role: 'user',
        permissions: { canBan: false, canNotify: false, canManageSettings: false, canViewRoles: false },
        verifiedVia: 'cloudflare_edge_jwks',
      },
    };
  }

  const roleDoc = await fetchEdgeFirestoreDoc('globalRoles', uid, idToken, env);
  const rawRole = roleDoc?.role as string | undefined;
  const validRole: RoleLevel =
    rawRole === 'owner' || rawRole === 'admin' || rawRole === 'moderator' ? rawRole : 'user';

  let permissions: ModPermissions = {
    canBan: false,
    canNotify: false,
    canManageSettings: false,
    canViewRoles: false,
  };

  if (validRole === 'owner' || validRole === 'admin') {
    permissions = { canBan: true, canNotify: true, canManageSettings: true, canViewRoles: true };
  } else if (validRole === 'moderator') {
    const globalPermsDoc = await fetchEdgeFirestoreDoc('globalSettings', 'modPermissions', idToken, env);
    permissions = {
      canBan: Boolean(roleDoc?.canBan ?? globalPermsDoc?.canBan ?? false),
      canNotify: Boolean(roleDoc?.canNotify ?? globalPermsDoc?.canNotify ?? false),
      canManageSettings: Boolean(roleDoc?.canManageSettings ?? globalPermsDoc?.canManageSettings ?? false),
      canViewRoles: Boolean(roleDoc?.canViewRoles ?? globalPermsDoc?.canViewRoles ?? false),
    };
  }

  return {
    idToken,
    ctx: {
      uid,
      email,
      emailVerified,
      role: validRole,
      permissions,
      verifiedVia: 'cloudflare_edge_jwks',
    },
  };
}

function checkEdgeActionAuthorization(
  ctx: VerifiedEdgeAdminContext,
  action: string,
  payload?: Record<string, any>
): { allowed: boolean; reason?: string; requiredRole?: RoleLevel } {
  if (ctx.role === 'user') {
    return {
      allowed: false,
      reason: 'غير مصرح لك بالوصول إلى وظائف الإشراف والإدارة (Requires Staff Role).',
      requiredRole: 'moderator',
    };
  }
  if (ctx.role === 'owner') {
    return { allowed: true };
  }

  switch (action) {
    case 'access_dashboard':
    case 'delete_content':
    case 'edit_comment':
    case 'resolve_report':
    case 'manage_recommendations':
    case 'manage_suggestions':
    case 'restrict_member':
      return { allowed: ROLE_WEIGHT[ctx.role] >= ROLE_WEIGHT.moderator };

    case 'ban_user':
    case 'unban_user':
      return ctx.role === 'admin' || ctx.permissions.canBan
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'صلاحية حظر وفك حظر الحسابات تتطلب رتبة مدير (Admin) أو تفويض حظر خاص.',
            requiredRole: 'admin',
          };

    case 'send_broadcast':
      return ctx.role === 'admin' || ctx.permissions.canNotify
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'صلاحية إرسال الإشعارات العامة تتطلب رتبة مدير أو تفويض بث.',
            requiredRole: 'admin',
          };

    case 'manage_settings':
    case 'manage_cache_queue':
      return ctx.role === 'admin' || ctx.permissions.canManageSettings
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'تعديل إعدادات المنصة والخوادم يتطلب رتبة مدير أو صلاحية إدارة الإعدادات.',
            requiredRole: 'admin',
          };

    case 'edit_member_stats':
    case 'manage_promos':
    case 'mass_grant':
      return ROLE_WEIGHT[ctx.role] >= ROLE_WEIGHT.admin
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'تعديل أرصدة الأعضاء وإصدار الأكواد والمنح الجماعية مخصص للمديرين (Admin/Owner) فقط.',
            requiredRole: 'admin',
          };

    case 'assign_role':
    case 'manage_mod_permissions': {
      if (ROLE_WEIGHT[ctx.role] < ROLE_WEIGHT.admin) {
        return {
          allowed: false,
          reason: 'إدارة الرتب وصلاحيات المشرفين تتطلب رتبة مدير (Admin) أو المالك (Owner).',
          requiredRole: 'admin',
        };
      }
      if (payload?.targetRole === 'owner') {
        return {
          allowed: false,
          reason: 'تعيين رتبة المالك (Owner) حصري لمالك المنصة الأساسي فقط.',
          requiredRole: 'owner',
        };
      }
      return { allowed: true };
    }

    case 'reset_all_accounts':
    case 'factory_wipe':
      return {
        allowed: false,
        reason: 'العمليات التدميرية الشاملة (تصفير الحسابات أو التنظيف الشامل للإطلاق) حصرية لمالك المنصة (Owner) فقط.',
        requiredRole: 'owner',
      };

    default:
      return { allowed: ROLE_WEIGHT[ctx.role] >= ROLE_WEIGHT.moderator };
  }
}

const HEALED_REDIRECTS_KV_KEY = 'healed_origin_redirects_v1';

async function loadMergedHealedRedirectsFromKv(
  env: WorkerEnv,
): Promise<DiscoveredRedirectEntry[]> {
  if (env.OTAKU_KV) {
    try {
      const raw = await env.OTAKU_KV.get(HEALED_REDIRECTS_KV_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            if (
              entry &&
              typeof entry.sourceId === 'string' &&
              typeof entry.fromOrigin === 'string' &&
              typeof entry.toOrigin === 'string'
            ) {
              recordResolvedOriginRedirect(entry.sourceId, entry.fromOrigin, entry.toOrigin);
            }
          }
        }
      }
    } catch {}
  }
  return getDiscoveredRedirectsSnapshot();
}

async function persistHealedRedirectsToKv(env: WorkerEnv): Promise<void> {
  if (!env.OTAKU_KV) return;
  try {
    const merged = await loadMergedHealedRedirectsFromKv(env);
    if (merged.length > 0) {
      await env.OTAKU_KV.put(HEALED_REDIRECTS_KV_KEY, JSON.stringify(merged), {
        expirationTtl: 86400,
      });
    }
  } catch {}
}

async function handleEdgeAdminRoutes(
  request: Request,
  pathname: string,
  env: WorkerEnv
): Promise<Response | null> {
  const isAdminRoute =
    pathname.startsWith('/api/admin/') ||
    pathname === '/api/queue/status' ||
    pathname === '/api/queue/add' ||
    pathname === '/api/queue/clear' ||
    pathname === '/api/queue/preload' ||
    pathname === '/api/cache/stats' ||
    pathname === '/api/cache/mode' ||
    pathname === '/api/cache/clear' ||
    pathname === '/api/scheduler/status' ||
    pathname === '/api/system/factory-reset' ||
    pathname === '/api/system/sources-health' ||
    pathname === '/api/system/sources-deep-test' ||
    pathname === '/api/system/sources-circuit/reset';
  if (!isAdminRoute) return null;

  const { ctx, idToken, errorResponse } = await resolveEdgeAdminContext(request, env);
  if (errorResponse || !ctx || !idToken) {
    return errorResponse!;
  }

  if (ROLE_WEIGHT[ctx.role] < ROLE_WEIGHT.moderator) {
    return jsonResponse(
      {
        success: false,
        code: 'INSUFFICIENT_ROLE',
        message: `غير مصرح: هذه العملية تتطلب رتبة (moderator) على الأقل، بينما رتبتك الحالية هي (${ctx.role}).`,
        currentRole: ctx.role,
        requiredRole: 'moderator',
      },
      403
    );
  }

  if (pathname === '/api/admin/verify-session' && request.method === 'GET') {
    return jsonResponse({
      success: true,
      verified: true,
      session: {
        uid: ctx.uid,
        email: ctx.email,
        emailVerified: ctx.emailVerified,
        role: ctx.role,
        permissions: ctx.permissions,
        verifiedVia: ctx.verifiedVia,
        verifiedAt: new Date().toISOString(),
      },
    });
  }

  if (pathname === '/api/admin/authorize-action' && request.method === 'POST') {
    const body: any = await request.json().catch(() => ({}));
    const { action, targetId, metadata } = body || {};

    if (!action || typeof action !== 'string') {
      return jsonResponse(
        {
          success: false,
          message: 'نوع العملية الإشرافية (action) مطلوب للتحقق الأمني.',
        },
        400
      );
    }

    const check = checkEdgeActionAuthorization(ctx, action, metadata || body);
    if (!check.allowed) {
      return jsonResponse(
        {
          success: false,
          authorized: false,
          code: 'PERMISSION_DENIED_BY_ADMIN_SDK',
          message: check.reason || 'رفض الخادم تنفيذ هذه العملية لعدم كفاية الصلاحيات.',
          role: ctx.role,
          requiredRole: check.requiredRole,
        },
        403
      );
    }

    if (
      targetId &&
      (action === 'ban_user' || action === 'restrict_member' || action === 'assign_role')
    ) {
      const targetStr = String(targetId).trim();
      const targetRoleRequested = metadata?.targetRole || body?.targetRole;
      const isDemotion = action === 'assign_role' && targetRoleRequested !== 'owner';
      if (action === 'ban_user' || action === 'restrict_member' || isDemotion) {
        let targetIsOwner = OWNER_UIDS.includes(targetStr);
        if (!targetIsOwner) {
          const [tRoleDoc, tUserDoc] = await Promise.all([
            fetchEdgeFirestoreDoc('globalRoles', targetStr, idToken, env),
            fetchEdgeFirestoreDoc('users', targetStr, idToken, env),
          ]);
          if (tRoleDoc?.role === 'owner' || isStaffEmail(tUserDoc?.email)) {
            targetIsOwner = true;
          }
        }
        if (targetIsOwner) {
          return jsonResponse(
            {
              success: false,
              authorized: false,
              code: 'PROTECTED_PERMANENT_OWNER',
              message: 'لا يمكن حظر أو تقييد أو تخفيض رتبة حساب مالك المنصة الدائم.',
            },
            403
          );
        }
      }
    }

    return jsonResponse({
      success: true,
      authorized: true,
      action,
      targetId: targetId || null,
      actor: {
        uid: ctx.uid,
        email: ctx.email,
        role: ctx.role,
      },
      verifiedAt: new Date().toISOString(),
    });
  }

  if (pathname === '/api/admin/system/overview' && request.method === 'GET') {
    return jsonResponse({
      success: true,
      adminAuth: ctx,
      cacheStats: getEdgeCacheStats(),
      r2Storage: lastScheduledJobStatus.r2Storage,
      schedulerJobs: [],
    });
  }

  if (pathname === '/api/admin/r2-status' && request.method === 'GET') {
    if (ROLE_WEIGHT[ctx.role] < ROLE_WEIGHT.admin) {
      return jsonResponse({ success: false, code: 'INSUFFICIENT_ROLE', message: 'متاح للمدير أو المالك فقط.' }, 403);
    }
    const refresh = new URL(request.url).searchParams.get('refresh') === '1';
    if (!refresh && env.OTAKU_KV) {
      const raw = await env.OTAKU_KV.get('r2_storage_status').catch(() => null);
      if (raw) {
        try {
          return jsonResponse({ success: true, cached: true, status: JSON.parse(raw) });
        } catch {
          // fall through to live audit
        }
      }
    }
    const status = await enforceR2StorageCap(env, { dryRun: true });
    return jsonResponse({ success: true, cached: false, status });
  }

  if (pathname === '/api/admin/r2-cleanup' && request.method === 'POST') {
    if (ROLE_WEIGHT[ctx.role] < ROLE_WEIGHT.admin) {
      return jsonResponse({ success: false, code: 'INSUFFICIENT_ROLE', message: 'متاح للمدير أو المالك فقط.' }, 403);
    }
    const status = await enforceR2StorageCap(env, { dryRun: false });
    return jsonResponse({ success: true, status });
  }

  if (pathname === '/api/admin/secrets-status' && request.method === 'GET') {
    if (ROLE_WEIGHT[ctx.role] < ROLE_WEIGHT.admin) {
      return jsonResponse(
        {
          success: false,
          code: 'INSUFFICIENT_ROLE',
          message: 'عرض حالة الأسرار متاح لرتبة المدير أو المالك فقط.',
          requiredRole: 'admin',
        },
        403
      );
    }

    const hasVal = (v?: string | null): boolean => Boolean(typeof v === 'string' && v.trim().length > 0);
    const hasEmailWebhook = Boolean(parseSafeHttpUrl(env.EMAIL_WEBHOOK_URL));
    const hasFcmServiceJson =
      hasVal(env.FIREBASE_SERVICE_ACCOUNT_JSON) || hasVal(env.FIREBASE_SERVICE_ACCOUNT);
    const hasFcmPair = hasVal(env.FIREBASE_CLIENT_EMAIL) && hasVal(env.FIREBASE_PRIVATE_KEY);
    const fcmEffectiveConfigured = isFcmConfigured(env);

    const secrets = [
      // Email
      {
        key: 'EMAIL_WEBHOOK_URL',
        group: 'email',
        importance: 'required',
        configured: hasEmailWebhook,
        purpose: 'رابط Google Apps Script / Webhook لإرسال رسائل البريد عبر HTTPS من Cloudflare Workers.',
      },
      {
        key: 'EMAIL_WEBHOOK_SECRET',
        group: 'email',
        importance: 'recommended',
        configured: hasVal(env.EMAIL_WEBHOOK_SECRET),
        purpose: 'مفتاح سري مشترك بين الـ Worker و Apps Script لمنع إرسال رسائل غير مصرح بها.',
      },
      {
        key: 'GMAIL_USER',
        group: 'email',
        importance: 'optional',
        configured: hasVal(env.GMAIL_USER),
        purpose: 'بريد Gmail المرسل (يُعرض مقنّعاً فقط للتوافق والمعلومات).',
      },
      {
        key: 'GMAIL_SENDER_NAME',
        group: 'email',
        importance: 'optional',
        configured: hasVal(env.GMAIL_SENDER_NAME),
        purpose: 'الاسم الظاهر للمستلم في خانة المرسل (الافتراضي: اوتاكو MOD).',
      },
      // AI & Metadata
      {
        key: 'GEMINI_API_KEY',
        group: 'ai_metadata',
        importance: 'required',
        configured: hasVal(env.GEMINI_API_KEY),
        purpose: 'مفتاح Gemini API لتفعيل المساعد الذكي والترجمة والألعاب.',
      },
      {
        key: 'MAL_CLIENT_ID',
        group: 'ai_metadata',
        importance: 'recommended',
        configured: hasVal(env.MAL_CLIENT_ID),
        purpose: 'معرّف MyAnimeList API v2 لتحسين علاقات المواسم والتوصيات والترتيب.',
      },
      {
        key: 'TMDB_READ_TOKEN',
        group: 'ai_metadata',
        importance: 'recommended',
        configured: hasVal(env.TMDB_READ_TOKEN),
        purpose: 'توكن TMDB Read Access لجلب الوصف العربي الأصلي والخلفيات عالية الدقة.',
      },
      // Firebase Admin & FCM Push
      {
        key: 'FIREBASE_SERVICE_ACCOUNT_JSON',
        group: 'firebase_fcm',
        importance: 'required',
        configured: hasVal(env.FIREBASE_SERVICE_ACCOUNT_JSON),
        purpose: 'محتوى ملف JSON لحساب خدمة Firebase لإرسال إشعارات Push (FCM HTTP v1) تلقائياً.',
      },
      {
        key: 'FIREBASE_SERVICE_ACCOUNT',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FIREBASE_SERVICE_ACCOUNT),
        purpose: 'اسم بديل لـ FIREBASE_SERVICE_ACCOUNT_JSON (يكفي ضبط واحد منهما).',
      },
      {
        key: 'FIREBASE_CLIENT_EMAIL',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FIREBASE_CLIENT_EMAIL),
        purpose: 'بريد حساب الخدمة (بديل إذا لم تضف JSON الكامل، يُضبط مع FIREBASE_PRIVATE_KEY).',
      },
      {
        key: 'FIREBASE_PRIVATE_KEY',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FIREBASE_PRIVATE_KEY),
        purpose: 'المفتاح الخاص لحساب الخدمة (بديل مع FIREBASE_CLIENT_EMAIL).',
      },
      {
        key: 'FIREBASE_PROJECT_ID',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FIREBASE_PROJECT_ID),
        purpose: 'معرّف مشروع Firebase (إن لم يُضبط يُستخدم الملف الافتراضي firebase-applet-config.json).',
      },
      {
        key: 'FIREBASE_DATABASE_ID',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FIREBASE_DATABASE_ID),
        purpose: 'معرّف قاعدة Firestore (إن لم يُضبط يُستخدم الملف الافتراضي).',
      },
      {
        key: 'FCM_PROJECT_ID',
        group: 'firebase_fcm',
        importance: 'optional',
        configured: hasVal(env.FCM_PROJECT_ID),
        purpose: 'معرّف مشروع FCM فقط إذا اختلف عن مشروع Firebase.',
      },
      // Security & Edge Infrastructure
      {
        key: 'EDGE_TOKEN_SECRET',
        group: 'security_edge',
        importance: 'recommended',
        configured: hasVal(env.EDGE_TOKEN_SECRET),
        purpose: 'سر توقيع روابط البث والتحميل المباشرة المؤقتة على Cloudflare Edge.',
      },
      {
        key: 'PUBLIC_APP_URL',
        group: 'security_edge',
        importance: 'recommended',
        configured: hasVal(env.PUBLIC_APP_URL),
        purpose: 'الرابط الرسمي للتطبيق المستخدم داخل الإيميلات وروابط الإشعارات.',
      },
      {
        key: 'BACKEND_API_URL',
        group: 'security_edge',
        importance: 'optional',
        configured: hasVal(env.BACKEND_API_URL),
        purpose: 'رابط خادم Node خارجي اختياري لتمرير طلبات البث أو البريد أو السكرابر.',
      },
      {
        key: 'OTAKU_KV',
        group: 'security_edge',
        importance: 'optional',
        configured: Boolean(env.OTAKU_KV),
        purpose: 'ربط Cloudflare KV (Binding في wrangler.jsonc) لحفظ حالة مهام الإشعارات المجدولة.',
      },
      {
        key: 'OTAKU_R2',
        group: 'security_edge',
        importance: 'optional',
        configured: Boolean(env.OTAKU_R2),
        purpose: 'ربط Cloudflare R2 (Binding في wrangler.jsonc) لرفع وعرض صور منشورات المجتمع المضغوطة.',
      },
    ];

    const configuredCount = secrets.filter((s) => s.configured).length;
    const requiredMissing = secrets
      .filter((s) => {
        if (s.key === 'FIREBASE_SERVICE_ACCOUNT_JSON') {
          return !(hasFcmServiceJson || hasFcmPair || fcmEffectiveConfigured);
        }
        return s.importance === 'required' && !s.configured;
      })
      .map((s) => s.key);

    return jsonResponse({
      success: true,
      runtime: 'cloudflare-worker',
      checkedAt: new Date().toISOString(),
      summary: {
        configuredCount,
        totalCount: secrets.length,
        requiredMissing,
        emailEffectiveConfigured: hasEmailWebhook,
        fcmEffectiveConfigured,
        aiEffectiveConfigured: hasVal(env.GEMINI_API_KEY),
        hasBackendProxy: hasVal(env.BACKEND_API_URL),
      },
      secrets,
    });
  }

  if (pathname === '/api/cache/stats' && request.method === 'GET') {
    const stats = getEdgeCacheStats();
    return jsonResponse({
      success: true,
      data: {
        stats,
        activeKeysCount: stats.keysCount,
        sampleKeys: [],
      },
    });
  }

  if (pathname === '/api/cache/mode' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_cache_queue');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const body: any = await request.json().catch(() => ({}));
    const targetMode =
      body?.mode === 'zero_live' || body?.mode === 'zero_cache_direct'
        ? 'zero_live'
        : '10k_smart_ram';
    const currentStats = setEdgeCacheMode(targetMode);
    return jsonResponse({
      success: true,
      mode: targetMode,
      stats: currentStats,
      data: {
        mode: targetMode,
        stats: currentStats,
      },
      message:
        targetMode === '10k_smart_ram'
          ? 'تم تفعيل محرك الـ 10,000 مستخدم (دمج الطلبات + ذاكرة RAM اللحظية)'
          : 'تم تفعيل وضع البث المباشر النقي (0 ثانية)',
    });
  }

  if (pathname === '/api/scheduler/status' && request.method === 'GET') {
    return jsonResponse({
      success: true,
      data: {
        totalJobs: 0,
        jobs: [],
      },
    });
  }

  if (pathname === '/api/queue/status' && request.method === 'GET') {
    return jsonResponse({
      success: true,
      queueMode: 'cloudflare-edge',
      stats: { pending: 0, active: 0, completed: 0, failed: 0, total: 0 },
      jobs: [],
    });
  }

  if (pathname === '/api/queue/add' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_cache_queue');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const body: any = await request.json().catch(() => ({}));
    const jobName = String(body?.name || '').trim();
    if (!jobName) {
      return jsonResponse({ success: false, message: 'اسم المهمة مطلوب' }, 400);
    }
    await clearEdgeCache();
    return jsonResponse({
      success: true,
      queueMode: 'cloudflare-edge',
      jobId: `edge_${Date.now()}`,
      message: `تم تحديث كاش الحافة لمهمة (${jobName}) — طابور الخلفية الكامل يتوفر عند تشغيل خادم Node.`,
    });
  }

  if (pathname === '/api/queue/clear' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_cache_queue');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    return jsonResponse({
      success: true,
      queueMode: 'cloudflare-edge',
      message: 'تم تصفية سجل مهام حافة Cloudflare.',
    });
  }

  if (pathname === '/api/system/factory-reset' && request.method === 'POST') {
    if (ctx.role !== 'owner') {
      return jsonResponse({ success: false, message: 'هذا الإجراء حصري للمالك فقط.' }, 403);
    }
    await clearEdgeCache();
    resetCircuitBreaker();
    return jsonResponse({
      success: true,
      message: 'تم تفريغ كاش حافة Cloudflare وتصفير قواطع الدائرة بنجاح.',
      timestamp: Date.now(),
    });
  }

  if (
    (pathname === '/api/queue/preload' || pathname === '/api/cache/clear') &&
    request.method === 'POST'
  ) {
    const check = checkEdgeActionAuthorization(ctx, 'manage_cache_queue');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    if (pathname === '/api/cache/clear') {
      await clearEdgeCache();
    }
    return jsonResponse({
      success: true,
      message: 'تم تنفيذ إجراء التخزين المؤقت على حافة Cloudflare بنجاح.',
    });
  }

  if (pathname === '/api/system/sources-health' && request.method === 'GET') {
    const reqUrl = new URL(request.url);
    const catParam = String(reqUrl.searchParams.get('category') || 'all').toLowerCase();
    const category: MediaCategory | 'all' =
      catParam === 'anime' || catParam === 'manga' ? catParam : 'all';
    const resetBeforeProbe = reqUrl.searchParams.get('reset') === '1';

    await syncSourcesRegistryFromFirestoreRest(
      env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
      { forceRefresh: reqUrl.searchParams.get('refresh') === '1', timeoutMs: 2500 },
    ).catch(() => null);

    const results = await probeSourcesRegistryHealth({
      category,
      includeDisabled: true,
      timeoutMs: 3500,
      resetBeforeProbe,
    });
    await persistHealedRedirectsToKv(env);

    return jsonResponse({
      success: true,
      runtime: 'cloudflare-workers',
      registry: getSourcesRegistry(),
      circuits: getCircuitSnapshot(),
      redirects: getDiscoveredRedirectsSnapshot(),
      scheduledJob: {
        ...lastScheduledJobStatus,
        inFlight: scheduledRefreshInFlight,
      },
      results,
      timestamp: Date.now(),
    });
  }

  if (pathname === '/api/system/sources-deep-test' && request.method === 'POST') {
    const body: any = await request.json().catch(() => ({}));
    const catParam = String(body?.category || 'all').toLowerCase();
    const category: MediaCategory | 'all' =
      catParam === 'anime' || catParam === 'manga' ? catParam : 'all';
    const sourceId =
      typeof body?.sourceId === 'string' && body.sourceId.trim()
        ? body.sourceId.trim().toLowerCase()
        : undefined;

    await syncSourcesRegistryFromFirestoreRest(
      env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
      { forceRefresh: body?.refresh === true, timeoutMs: 2500 },
    ).catch(() => null);

    const results = await runDeepSourcesDiagnostics({
      sourceId,
      category,
      includeDisabled: true,
      timeoutMs: 6500,
    });
    await persistHealedRedirectsToKv(env);

    return jsonResponse({
      success: true,
      runtime: 'cloudflare-workers',
      redirects: getDiscoveredRedirectsSnapshot(),
      results,
      timestamp: Date.now(),
    });
  }

  if (pathname === '/api/system/sources-circuit/reset' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_settings');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const body: any = await request.json().catch(() => ({}));
    const target = typeof body?.sourceId === 'string' && body.sourceId.trim() ? body.sourceId.trim() : undefined;
    resetCircuitBreaker(target);
    await syncSourcesRegistryFromFirestoreRest(
      env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
      { forceRefresh: true, timeoutMs: 2500 },
    ).catch(() => null);
    return jsonResponse({
      success: true,
      circuits: getCircuitSnapshot(),
      message: target ? `تم تصفير قاطع الدائرة للمصدر (${target}).` : 'تم تصفير كافة قواطع الدائرة بنجاح.',
    });
  }

  if (pathname === '/api/admin/quotes/status' && request.method === 'GET') {
    const bank = await getEdgeQuotesBank(env.OTAKU_KV);
    return jsonResponse({
      success: true,
      baseCount: LEGENDARY_ANIME_QUOTES.length,
      dynamicCount: bank.quotes.length,
      totalCount: LEGENDARY_ANIME_QUOTES.length + bank.quotes.length,
      version: bank.version,
      lastGeneratedAt: bank.lastGeneratedAt,
      nextGenerationAt: bank.nextGenerationAt,
      totalAddedLastRun: bank.totalAddedLastRun,
      kvConfigured: Boolean(env.OTAKU_KV),
      aiConfigured: Boolean((env.GEMINI_API_KEY || '').trim()),
    });
  }

  if (pathname === '/api/admin/quotes/generate' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_settings');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const result = await maybeRunQuarterlyQuotesRotation({
      kv: env.OTAKU_KV,
      apiKey: env.GEMINI_API_KEY,
      force: true,
    });
    if (!result.ran) {
      return jsonResponse(
        {
          success: false,
          reason: result.skippedReason,
          message:
            result.skippedReason === 'missing_gemini_api_key'
              ? 'مفتاح GEMINI_API_KEY غير مضاف في إعدادات Cloudflare Workers.'
              : 'تعذّر توليد دفعة الاقتباسات حالياً من الذكاء الاصطناعي.',
        },
        result.skippedReason === 'missing_gemini_api_key' ? 503 : 502,
      );
    }
    return jsonResponse({
      success: true,
      addedCount: result.addedCount,
      baseCount: LEGENDARY_ANIME_QUOTES.length,
      dynamicCount: result.bank.quotes.length,
      totalCount: LEGENDARY_ANIME_QUOTES.length + result.bank.quotes.length,
      bank: result.bank,
      message: `تم توليد وإضافة ${result.addedCount} اقتباساً جديداً وحفظها بنجاح!`,
    });
  }

  if (pathname === '/api/admin/anti-cheat/banks' && request.method === 'GET') {
    const listed = await listEdgeAntiCheatBanks(env.OTAKU_KV);
    return jsonResponse({
      success: true,
      kvConfigured: Boolean(env.OTAKU_KV),
      ...listed,
    });
  }

  if (pathname === '/api/admin/anti-cheat/reset' && request.method === 'POST') {
    const check = checkEdgeActionAuthorization(ctx, 'manage_settings');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const body: any = await request.json().catch(() => ({}));
    const bankKey = typeof body?.bankKey === 'string' ? body.bankKey.trim() : '';
    const res = await deleteEdgeAntiCheatBank(env.OTAKU_KV, bankKey);
    return jsonResponse({
      success: true,
      deleted: res.deleted,
      message: res.deleted > 0 ? 'تم حذف بنك الأسئلة المحدد وسيُعاد توليده عند الطلب القادم.' : 'لم يتم العثور على بنك مطابق.',
    });
  }

  return null;
}

function isDisallowedPrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || !h.includes('.')) return true;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost')
  ) {
    return true;
  }
  if (
    h.startsWith('0.') ||
    h.startsWith('10.') ||
    h.startsWith('127.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('fe80:') ||
    h.startsWith('::ffff:')
  ) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const match100 = h.match(/^100\.(\d+)\./);
  if (match100) {
    const second = Number(match100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  return false;
}

function parseSafeHttpUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (isDisallowedPrivateHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

type EdgeRateTier = 'strict' | 'heavy' | 'general';

const EDGE_RATE_LIMITS: Record<EdgeRateTier, { maxReqs: number; windowMs: number }> = {
  strict: { maxReqs: 20, windowMs: 60_000 },
  heavy: { maxReqs: 60, windowMs: 60_000 },
  general: { maxReqs: 240, windowMs: 60_000 },
};

const edgeRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIpKey(request: Request): string {
  const ipRaw =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0] ||
    'unknown';
  return ipRaw.trim().slice(0, 80) || 'unknown';
}

function classifyEdgeRateTier(pathname: string, method: string): EdgeRateTier | null {
  if (pathname === '/api/system/health' || pathname === '/api/health') return null;
  if (
    pathname === '/api/ai/chat' ||
    pathname.startsWith('/api/email/') ||
    pathname === '/api/push/register-device' ||
    pathname === '/api/push/notify-user'
  ) {
    return 'strict';
  }
  if (
    (method === 'POST' &&
      (pathname === '/api/anime/servers' ||
        pathname === '/api/anime/extract' ||
        pathname === '/api/anime/resolve-download' ||
        pathname === '/api/anime/resolve-play' ||
        pathname === '/api/anime/translate-synopsis')) ||
    pathname === '/api/anime/search' ||
    pathname === '/api/manga/search' ||
    pathname === '/api/ai/anti-cheat' ||
    pathname === '/api/ai/anti-cheat/verify' ||
    pathname === '/api/ai/anti-cheat/hint'
  ) {
    return 'heavy';
  }
  return 'general';
}

function checkEdgeRateLimit(
  request: Request,
  tier: EdgeRateTier,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cfg = EDGE_RATE_LIMITS[tier];
  const bucketKey = `${tier}:${getClientIpKey(request)}`;

  if (edgeRateBuckets.size > 1500) {
    for (const [k, v] of edgeRateBuckets.entries()) {
      if (v.resetAt <= now) edgeRateBuckets.delete(k);
    }
  }

  const entry = edgeRateBuckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    edgeRateBuckets.set(bucketKey, { count: 1, resetAt: now + cfg.windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= cfg.maxReqs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function buildCanonicalCacheKey(url: URL): string {
  const sorted = new URLSearchParams();
  const entries = Array.from(url.searchParams.entries()).sort(([ka, va], [kb, vb]) =>
    ka === kb ? va.localeCompare(vb) : ka.localeCompare(kb),
  );
  for (const [k, v] of entries) {
    sorted.append(k, v);
  }
  const qs = sorted.toString();
  return `${url.origin}${url.pathname}${qs ? `?${qs}` : ''}`;
}

function getEdgeCatalogCacheTtl(pathname: string, method: string, url: URL): number {
  if (method !== 'GET') return 0;
  if (
    url.searchParams.get('fresh') === '1' ||
    url.searchParams.get('refresh') === '1' ||
    url.searchParams.get('bypass') === 'true' ||
    url.searchParams.has('_t')
  ) {
    return 0;
  }
  if (
    pathname === '/api/anime/genres' ||
    pathname === '/api/manga/genres' ||
    pathname.startsWith('/api/anime/pictures/')
  ) {
    return 3600;
  }
  if (
    pathname.startsWith('/api/anime/details/') ||
    pathname.startsWith('/api/manga/details/') ||
    pathname === '/api/manga/chapters'
  ) {
    return 900;
  }
  if (
    pathname === '/api/anime/top' ||
    pathname === '/api/anime/movies' ||
    pathname === '/api/anime/dubbed' ||
    pathname === '/api/anime/season' ||
    pathname === '/api/anime/schedule' ||
    pathname === '/api/anime/jikan-schedule' ||
    pathname === '/api/manga/hub' ||
    pathname === '/api/manga/trending' ||
    pathname === '/api/manga/latest'
  ) {
    return 600;
  }
  if (
    pathname === '/api/dashboard' ||
    pathname === '/api/anime/search' ||
    pathname === '/api/manga/search'
  ) {
    return 300;
  }
  if (
    pathname === '/api/anime/recent' ||
    pathname === '/api/manga/recent-chapters'
  ) {
    return 180;
  }
  return 0;
}

async function handleEdgeAntiCheat(url: URL, env: WorkerEnv): Promise<Response> {
  const title = String(url.searchParams.get('title') || '').trim().slice(0, 180);
  if (!title) {
    return jsonResponse({ success: false, message: 'Missing title.' }, 400, { 'X-Skip-Edge-Cache': '1' });
  }
  const englishTitle = String(url.searchParams.get('englishTitle') || '').trim().slice(0, 180) || undefined;
  const mediaType: AntiCheatMediaType =
    String(url.searchParams.get('mediaType') || '').toLowerCase() === 'manga' ? 'manga' : 'anime';
  const season = Math.max(1, parseInt(url.searchParams.get('season') || '1', 10) || 1);
  const totalCount =
    parseInt(
      String(
        (mediaType === 'manga'
          ? url.searchParams.get('chaptersCount')
          : url.searchParams.get('episodesCount')) ||
          url.searchParams.get('episodesCount') ||
          url.searchParams.get('chaptersCount') ||
          (mediaType === 'manga' ? '20' : '12'),
      ),
      10,
    ) || (mediaType === 'manga' ? 20 : 12);
  const synopsis = String(url.searchParams.get('synopsis') || '').trim().slice(0, 650) || undefined;
  const characters = String(url.searchParams.get('characters') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const genres = String(url.searchParams.get('genres') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);

  const noCacheHeaders = { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' };
  const bankResp = await getOrCreateEdgeAntiCheatBank({
    title,
    englishTitle,
    mediaType,
    season,
    totalCount,
    synopsis,
    characters,
    genres,
    kv: env.OTAKU_KV,
    apiKey: env.GEMINI_API_KEY,
  });

  return jsonResponse(
    {
      success: true,
      source: `edge-${bankResp.source}`,
      cached: bankResp.cached,
      bankKey: bankResp.bankKey,
      verifyOnServer: true,
      data: bankResp.questions[0] || null,
      questions: bankResp.questions,
    },
    200,
    noCacheHeaders,
  );
}

async function handleEdgeAntiCheatVerify(request: Request, env: WorkerEnv): Promise<Response> {
  const noCacheHeaders = { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' };
  const body: any = await request.json().catch(() => ({}));
  const bankKey = String(body?.bankKey || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const questionId = String(body?.questionId || '').trim().slice(0, 160);
  const selectedOption = String(body?.selectedOption || '').trim().slice(0, 400);

  if (!bankKey || !questionId || !selectedOption) {
    return jsonResponse({ success: false, message: 'Missing verification fields.' }, 400, noCacheHeaders);
  }
  const result = await verifyEdgeAntiCheatAnswer({
    kv: env.OTAKU_KV,
    bankKey,
    questionId,
    selectedOption,
  });
  return jsonResponse({ success: true, ...result }, 200, noCacheHeaders);
}

async function handleEdgeAntiCheatHint(request: Request, env: WorkerEnv): Promise<Response> {
  const noCacheHeaders = { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' };
  const body: any = await request.json().catch(() => ({}));
  const bankKey = String(body?.bankKey || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const questionId = String(body?.questionId || '').trim().slice(0, 160);
  const currentOptions = Array.isArray(body?.options)
    ? body.options.slice(0, 4).map((o: any) => String(o || '').trim())
    : [];
  if (!bankKey || !questionId || currentOptions.length < 2) {
    return jsonResponse({ success: false, message: 'Missing hint fields.' }, 400, noCacheHeaders);
  }
  const result = await getEdgeAntiCheatHint({
    kv: env.OTAKU_KV,
    bankKey,
    questionId,
    currentOptions,
  });
  return jsonResponse({ success: true, ...result }, 200, noCacheHeaders);
}

async function handleEdgeQuotesBank(env: WorkerEnv): Promise<Response> {
  const bank = await getEdgeQuotesBank(env.OTAKU_KV);
  return jsonResponse(
    {
      success: true,
      baseCount: LEGENDARY_ANIME_QUOTES.length,
      totalDynamic: bank.quotes.length,
      version: bank.version,
      lastGeneratedAt: bank.lastGeneratedAt,
      nextGenerationAt: bank.nextGenerationAt,
      totalAddedLastRun: bank.totalAddedLastRun,
      quotes: bank.quotes,
    },
    200,
    {
      'Cache-Control': 'public, max-age=1800, s-maxage=3600',
    },
  );
}

async function handleEdgeAiChat(request: Request, env: WorkerEnv): Promise<Response> {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        success: false,
        aiMissingKey: true,
        message: 'مفتاح GEMINI_API_KEY غير مضاف بعد في إعدادات Cloudflare Workers.',
      },
      503
    );
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ success: false, message: 'Invalid JSON request body.' }, 400);
  }

  const messages = Array.isArray(body?.messages) ? body.messages : [];
  if (messages.length === 0) {
    return jsonResponse({ success: false, message: 'Invalid messages array.' }, 400);
  }

  const cleanUserName = String(body?.userName || '').trim().slice(0, 60);
  const recentTurns = messages
    .slice(-12)
    .map((m: any) => ({
      role: m?.sender === 'user' ? 'user' : 'model',
      parts: [{ text: String(m?.text || '').slice(0, 1400).trim() }],
    }))
    .filter((m: any) => m.parts[0].text.length > 0);

  if (recentTurns.length === 0) {
    return jsonResponse({ success: false, message: 'Message text is required.' }, 400);
  }

  const systemText = [
    'أنت "مود" (MOD)، المساعد الصديق الشغوف بالأنمي والمانجا والمانهوا داخل تطبيق «اوتاكو MOD».',
    cleanUserName ? `اسم المستخدم المعروض: "${cleanUserName}".` : '',
    'أجب بالعربية بأسلوب ودود ومباشر ومفيد، واقترح أعمال أنمي أو مانجا مناسبة عند الطلب.',
  ]
    .filter(Boolean)
    .join('\n');

  const EDGE_GEMINI_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-helium',
  ];

  const attemptErrors: string[] = [];
  for (const model of EDGE_GEMINI_MODELS) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gemRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: recentTurns,
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: 1024,
          },
        }),
      });

      const gemData: any = await gemRes.json().catch(() => null);
      if (!gemRes.ok) {
        const msg = gemData?.error?.message || `HTTP ${gemRes.status}`;
        attemptErrors.push(`${model}: ${msg}`);
        if (gemRes.status === 401 || gemRes.status === 403) {
          return jsonResponse({ success: false, message: msg }, gemRes.status);
        }
        continue;
      }

      const replyText =
        gemData?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim() || 'أهلاً بك! كيف أساعدك اليوم في عالم الأنمي والمانجا؟';

      return jsonResponse({
        success: true,
        engine: model,
        text: replyText,
        animes: [],
      });
    } catch (err: any) {
      attemptErrors.push(`${model}: ${err?.message || String(err)}`);
    }
  }

  return jsonResponse(
    {
      success: false,
      message: attemptErrors[0] || 'تعذر الحصول على رد من خدمة Gemini حالياً.',
    },
    503
  );
}

async function handleEdgeAnalyzeDiagnostics(request: Request, env: WorkerEnv): Promise<Response> {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        success: false,
        aiMissingKey: true,
        message: 'مفتاح GEMINI_API_KEY غير مضاف بعد في إعدادات Cloudflare Workers.',
      },
      503
    );
  }

  const startedAt = Date.now();
  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ success: false, message: 'Invalid JSON request body.' }, 400);
  }

  const { environment, tests, telemetryErrors } = body || {};
  if (!environment && !Array.isArray(tests) && !Array.isArray(telemetryErrors)) {
    return jsonResponse(
      { success: false, message: 'يرجى إرسال نتائج الاختبارات وسجل الأخطاء لتحليلها.' },
      400
    );
  }

  const sanitizedTests = Array.isArray(tests)
    ? tests.slice(0, 20).map((t: any) => ({
        name: String(t?.name || '').slice(0, 120),
        category: String(t?.category || '').slice(0, 40),
        status: String(t?.status || 'idle'),
        latencyMs: typeof t?.latency === 'number' ? t.latency : null,
        details: String(t?.details || '').slice(0, 500),
      }))
    : [];

  const sanitizedErrors = Array.isArray(telemetryErrors)
    ? telemetryErrors.slice(0, 25).map((e: any) => ({
        source: String(e?.source || ''),
        severity: String(e?.severity || ''),
        title: String(e?.title || '').slice(0, 150),
        message: String(e?.message || '').slice(0, 300),
        url: String(e?.url || '').slice(0, 200),
        statusCode: e?.statusCode ?? null,
        count: e?.count || 1,
      }))
    : [];

  const prompt = `أنت مهندس برمجيات وتشخيص أعطال خبير (Full-Stack + Cloudflare Workers + Capacitor + Firebase + Scraping).
حلل بيانات التشخيص التالية لتطبيق "اوتاكو MOD" واكتشف أين يكمن الشذوذ تحديداً بناءً على المعطيات الفعلية فقط (لا تخترع أعطالاً غير موجودة في البيانات).

[بيئة التشغيل]:
${JSON.stringify(environment || {})}

[نتائج الاختبارات]:
${JSON.stringify(sanitizedTests)}

[الأخطاء المسجلة]:
${JSON.stringify(sanitizedErrors)}

أعد النتيجة بصيغة JSON مطابقة للمخطط المطلوب وباللغة العربية بشكل موجز ودقيق.`;

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      overallStatus: { type: 'STRING', enum: ['healthy', 'degraded', 'critical'] },
      healthScore: { type: 'INTEGER' },
      summary: { type: 'STRING' },
      vercelDiagnosis: { type: 'STRING' },
      priorityAction: { type: 'STRING' },
      anomalies: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            severity: { type: 'STRING', enum: ['critical', 'warning', 'info'] },
            affectedArea: { type: 'STRING' },
            rootCause: { type: 'STRING' },
            fixSteps: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['title', 'severity', 'affectedArea', 'rootCause', 'fixSteps'],
        },
      },
      recommendedActions: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: [
      'overallStatus',
      'healthScore',
      'summary',
      'vercelDiagnosis',
      'priorityAction',
      'anomalies',
      'recommendedActions',
    ],
  };

  const diagModels = [
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-helium',
  ];

  const attemptErrors: string[] = [];
  for (const model of diagModels) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gemRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'أنت خبير تشخيص أعطال تطبيقات React/Cloudflare Workers/Firebase. التزم بالدقة والوضوح والإيجاز العملي باللغة العربية.',
              },
            ],
          },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 2048,
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      });

      const gemData: any = await gemRes.json().catch(() => null);
      if (!gemRes.ok) {
        const msg = gemData?.error?.message || `Gemini HTTP ${gemRes.status}`;
        attemptErrors.push(`${model}: ${msg}`);
        if (gemRes.status === 401 || gemRes.status === 403) {
          return jsonResponse(
            { success: false, durationMs: Date.now() - startedAt, message: msg },
            gemRes.status
          );
        }
        continue;
      }

      const rawText =
        gemData?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim() || '';

      if (!rawText) {
        attemptErrors.push(`${model}: empty response`);
        continue;
      }

      const parsed = JSON.parse(rawText);
      return jsonResponse({
        success: true,
        engine: model,
        durationMs: Date.now() - startedAt,
        data: parsed,
      });
    } catch (err: any) {
      attemptErrors.push(`${model}: ${err?.message || String(err)}`);
    }
  }

  return jsonResponse(
    {
      success: false,
      durationMs: Date.now() - startedAt,
      message: `تعذر إتمام التحليل عبر نماذج Gemini (${attemptErrors.join(' | ').slice(0, 400)})`,
    },
    503
  );
}

async function handleEdgeAnimeRoutes(
  request: Request,
  url: URL,
  env: WorkerEnv
): Promise<Response | null> {
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  const metaCreds = {
    malClientId: env.MAL_CLIENT_ID,
    tmdbReadToken: env.TMDB_READ_TOKEN,
  };

  if (pathname === '/api/dashboard' && method === 'GET') {
    return handleEdgeDashboard(url, metaCreds);
  }
  if (pathname === '/api/anime/recent' && method === 'GET') {
    return handleEdgeAnimeRecent(url);
  }
  if (pathname === '/api/anime/search' && method === 'GET') {
    return handleEdgeAnimeSearch(url, metaCreds);
  }
  if (pathname === '/api/anime/genres' && method === 'GET') {
    return handleEdgeAnimeGenres();
  }
  if (pathname === '/api/anime/season' && method === 'GET') {
    return handleEdgeAnimeSeason(url, metaCreds);
  }
  if (pathname === '/api/anime/top' && method === 'GET') {
    return handleEdgeAnimeCollection('top', url, metaCreds);
  }
  if (pathname === '/api/anime/movies' && method === 'GET') {
    return handleEdgeAnimeCollection('movies', url, metaCreds);
  }
  if (pathname === '/api/anime/dubbed' && method === 'GET') {
    return handleEdgeAnimeCollection('dubbed', url, metaCreds);
  }
  if ((pathname === '/api/anime/schedule' || pathname === '/api/anime/jikan-schedule') && method === 'GET') {
    return handleEdgeAnimeSchedule(url);
  }
  if (pathname.startsWith('/api/anime/details/') && method === 'GET') {
    const rawId = pathname.slice('/api/anime/details/'.length);
    return handleEdgeAnimeDetails(rawId, url, metaCreds);
  }
  if (pathname === '/api/anime/translate-synopsis' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return handleEdgeTranslateSynopsis(String((body as any)?.text || ''), env.GEMINI_API_KEY);
  }
  if (pathname.startsWith('/api/anime/poster/') && method === 'GET') {
    const rawPosterId = pathname.slice('/api/anime/poster/'.length);
    return handleEdgeAnimePoster(rawPosterId);
  }
  if (pathname.startsWith('/api/anime/pictures/') && method === 'GET') {
    const rawPicId = pathname.slice('/api/anime/pictures/'.length);
    return handleEdgeAnimePictures(rawPicId, url);
  }
  if (pathname === '/api/manga/genres' && method === 'GET') {
    return handleEdgeMangaGenres();
  }
  if (pathname === '/api/manga/hub' && method === 'GET') {
    return handleEdgeMangaHub(url, 'hub');
  }
  if (pathname === '/api/manga/recent-chapters' && method === 'GET') {
    return handleEdgeMangaRecentChapters(url);
  }
  if (pathname === '/api/manga/trending' && method === 'GET') {
    return handleEdgeMangaHub(url, 'trending');
  }
  if (pathname === '/api/manga/latest' && method === 'GET') {
    return handleEdgeMangaHub(url, 'latest');
  }
  if (pathname === '/api/manga/search' && method === 'GET') {
    return handleEdgeMangaSearch(url);
  }
  if (pathname.startsWith('/api/manga/details/') && method === 'GET') {
    const rawId = pathname.slice('/api/manga/details/'.length);
    return handleEdgeMangaDetails(rawId);
  }
  if (pathname === '/api/manga/chapters' && method === 'GET') {
    return handleEdgeMangaChapters(url);
  }
  if (pathname === '/api/manga/pages' && method === 'GET') {
    return handleEdgeMangaPages(url);
  }
  if (pathname === '/api/manga/image-proxy' && method === 'GET') {
    return handleEdgeMangaImageProxy(url);
  }
  if (pathname === '/api/anime/servers' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return handleEdgeAnimeServers(body);
  }
  if (pathname === '/api/anime/resolve-download' && method === 'POST') {
    return handleEdgeResolveDownload(request, env);
  }
  if (pathname === '/api/anime/resolve-play' && method === 'POST') {
    return handleEdgeResolvePlay(request, env);
  }
  if (pathname === '/api/anime/extract' && method === 'POST') {
    return handleEdgeExtractPost(request);
  }
  if (pathname === '/api/anime/download-stream' && (method === 'GET' || method === 'HEAD')) {
    return handleEdgeDownloadStream(request, url, env);
  }
  if (pathname.startsWith('/api/anime/play-stream/') && (method === 'GET' || method === 'HEAD')) {
    const rest = pathname.slice('/api/anime/play-stream/'.length);
    const token = rest.split('/')[0] || '';
    return handleEdgePlayStream(request, token, env);
  }
  if (pathname === '/api/anime/stream-proxy' && (method === 'GET' || method === 'HEAD')) {
    return handleEdgeStreamProxy(request, url);
  }
  if (pathname === '/api/anime/download' && (method === 'GET' || method === 'HEAD')) {
    return handleEdgeDirectDownloadGet(request, url);
  }
  return null;
}

function isEdgeValidEmail(raw: unknown): boolean {
  const clean = String(raw ?? '').trim();
  if (!clean || clean.length > 254 || /[\r\n\x00-\x1f\x7f]/.test(clean)) return false;
  return /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(clean);
}

function isEdgeGuestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.endsWith('@animemod.app') && lower.startsWith('otaku_');
}

function isPublicEdgeEmailOrigin(rawUrl: string): boolean {
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  const lower = parsed.origin.toLowerCase();
  if (
    host === 'workers.dev' ||
    host === 'pages.dev' ||
    host === 'vercel.app' ||
    host === 'run.app' ||
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('0.0.0.0') ||
    lower.includes('[::1]') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-') ||
    lower.includes('.run.app')
  ) {
    return false;
  }
  return true;
}

function resolvePublicEdgeEmailAppUrl(env: WorkerEnv, requestOrigin: string): string {
  const configured = String(env.PUBLIC_APP_URL || '').trim();
  if (configured && isPublicEdgeEmailOrigin(configured)) {
    return configured.replace(/\/+$/, '');
  }
  if (requestOrigin && isPublicEdgeEmailOrigin(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, '');
  }
  return 'https://mod.z-mod342.workers.dev';
}

async function sendEdgeWebhookEmail(
  env: WorkerEnv,
  to: string,
  payload: { subject: string; html: string; text: string; iconUrl?: string; imageUrl?: string },
  appUrl = 'https://mod.z-mod342.workers.dev',
): Promise<{ success: boolean; configured: boolean; error?: string }> {
  const safeWebhook = parseSafeHttpUrl(env.EMAIL_WEBHOOK_URL);
  if (!safeWebhook) {
    return { success: false, configured: false };
  }
  const secret = String(env.EMAIL_WEBHOOK_SECRET || '').trim();
  const senderName = sanitizeHeaderText(env.GMAIL_SENDER_NAME || 'اوتاكو MOD', 80) || 'اوتاكو MOD';
  const iconUrl = payload.iconUrl || `${appUrl.replace(/\/+$/, '')}/app_icon.png`;
  try {
    const resp = await fetch(safeWebhook.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify({
        to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        senderName,
        iconUrl,
        ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
        ...(secret ? { secret } : {}),
      }),
    });
    if (!resp.ok) {
      return { success: false, configured: true, error: `Webhook HTTP ${resp.status}` };
    }
    return { success: true, configured: true };
  } catch (err: any) {
    return { success: false, configured: true, error: err?.message || 'Webhook send error' };
  }
}

async function handleEdgeEmailRoutes(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response | null> {
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/email/')) return null;

  const method = request.method.toUpperCase();
  const appUrl = resolvePublicEdgeEmailAppUrl(env, url.origin);
  const webhookUrl = parseSafeHttpUrl(env.EMAIL_WEBHOOK_URL);
  const configured = Boolean(webhookUrl);
  const maskedSender = env.GMAIL_USER ? String(env.GMAIL_USER).replace(/^(..).*(@.*)$/, '$1***$2') : '';

  if (pathname === '/api/email/status' && method === 'GET') {
    const auth = await resolveEdgeAdminContext(request, env);
    if (auth.errorResponse || !auth.ctx) {
      return auth.errorResponse!;
    }
    const check = checkEdgeActionAuthorization(auth.ctx, 'access_dashboard');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    return jsonResponse({
      success: true,
      data: {
        configured,
        transport: configured ? 'webhook' : 'none',
        maskedSenderEmail: maskedSender,
        senderEmail:
          auth.ctx.role === 'owner' || auth.ctx.role === 'admin'
            ? String(env.GMAIL_USER || '').trim()
            : maskedSender,
        senderName: sanitizeHeaderText(env.GMAIL_SENDER_NAME || 'اوتاكو MOD', 80),
        supportsCustomAuthLinks: false,
      },
    });
  }

  if (pathname === '/api/email/welcome' && method === 'POST') {
    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return jsonResponse({ success: false, message: 'مطلوب رمز مصادقة صالح.' }, 401);
    let decoded: { uid: string; email: string; emailVerified: boolean };
    try {
      decoded = await verifyEdgeFirebaseToken(token, env);
    } catch {
      return jsonResponse({ success: false, message: 'جلسة المصادقة غير صالحة.' }, 401);
    }
    if (!decoded.email || !isEdgeValidEmail(decoded.email) || isEdgeGuestEmail(decoded.email)) {
      return jsonResponse({ success: false, skipped: true });
    }
    if (!configured) {
      return jsonResponse({ success: false, configured: false, skipped: true });
    }
    const body: any = await request.json().catch(() => ({}));
    const payload = buildWelcomeEmailTemplate({
      displayName: sanitizeHeaderText(body?.displayName, 80),
      appUrl,
    });
    const sendRes = await sendEdgeWebhookEmail(env, decoded.email, payload, appUrl);
    return jsonResponse(sendRes);
  }

  if (pathname === '/api/email/verification' && method === 'POST') {
    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return jsonResponse({ success: false, message: 'مطلوب رمز مصادقة صالح.' }, 401);
    try {
      await verifyEdgeFirebaseToken(token, env);
    } catch {
      return jsonResponse({ success: false, message: 'جلسة المصادقة غير صالحة.' }, 401);
    }
    return jsonResponse({
      success: false,
      sentViaCustomGmail: false,
      fallbackToFirebaseClientSdk: true,
      configured,
    });
  }

  if (pathname === '/api/email/password-reset' && method === 'POST') {
    return jsonResponse({
      success: false,
      sentViaCustomGmail: false,
      fallbackToFirebaseClientSdk: true,
      configured,
    });
  }

  if (pathname === '/api/email/security-alert' && method === 'POST') {
    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return jsonResponse({ success: false, message: 'مطلوب رمز مصادقة صالح.' }, 401);
    let decoded: { uid: string; email: string; emailVerified: boolean };
    try {
      decoded = await verifyEdgeFirebaseToken(token, env);
    } catch {
      return jsonResponse({ success: false, message: 'جلسة المصادقة غير صالحة.' }, 401);
    }
    if (!configured || !decoded.email || !isEdgeValidEmail(decoded.email) || isEdgeGuestEmail(decoded.email)) {
      return jsonResponse({ success: false, configured, skipped: true });
    }
    const body: any = await request.json().catch(() => ({}));
    const payload = buildSecurityAlertEmailTemplate({
      displayName: sanitizeHeaderText(body?.displayName, 80),
      event: body?.event === 'email_changed' ? 'email_changed' : 'password_changed',
      appUrl,
    });
    const sendRes = await sendEdgeWebhookEmail(env, decoded.email, payload, appUrl);
    return jsonResponse(sendRes);
  }

  if (pathname === '/api/email/test' && method === 'POST') {
    const auth = await resolveEdgeAdminContext(request, env);
    if (auth.errorResponse || !auth.ctx) return auth.errorResponse!;
    const check = checkEdgeActionAuthorization(auth.ctx, 'manage_settings');
    if (!check.allowed) return jsonResponse({ success: false, message: check.reason }, 403);
    const body: any = await request.json().catch(() => ({}));
    const targetEmail = String(body?.to || auth.ctx.email || '').trim();
    if (!isEdgeValidEmail(targetEmail)) {
      return jsonResponse({ success: false, message: 'البريد الإلكتروني غير صالح.' }, 400);
    }
    if (!configured) {
      return jsonResponse(
        {
          success: false,
          configured: false,
          message:
            'على Cloudflare Worker يلزم ربط BACKEND_API_URL (خادم Node بمتغيرات GMAIL_USER و GMAIL_APP_PASSWORD) أو إضافة EMAIL_WEBHOOK_URL.',
        },
        400,
      );
    }
    const payload = buildAdminCustomEmailTemplate({
      subject: 'رسالة اختبار ناجحة — بريد اوتاكو MOD المخصص',
      title: 'تم ربط البريد الإلكتروني للتطبيق بنجاح!',
      body: 'هذه رسالة اختبار تؤكد أن خدمة إرسال البريد الخاصة بتطبيق اوتاكو MOD تعمل بنجاح.',
      recipientName: auth.ctx.email.split('@')[0],
      categoryLabel: 'اختبار البريد',
      appUrl,
    });
    const sendRes = await sendEdgeWebhookEmail(env, targetEmail, payload, appUrl);
    return jsonResponse(
      {
        ...sendRes,
        message: sendRes.success
          ? `تم إرسال رسالة الاختبار بنجاح إلى (${targetEmail})!`
          : sendRes.error || 'تعذر إرسال رسالة الاختبار.',
      },
      sendRes.success ? 200 : 502,
    );
  }

  if (pathname === '/api/email/admin-send' && method === 'POST') {
    const auth = await resolveEdgeAdminContext(request, env);
    if (auth.errorResponse || !auth.ctx) return auth.errorResponse!;
    const check = checkEdgeActionAuthorization(auth.ctx, 'send_broadcast');
    if (!check.allowed) return jsonResponse({ success: false, message: check.reason }, 403);
    const body: any = await request.json().catch(() => ({}));
    const to = String(body?.to || '').trim();
    const subject = sanitizeHeaderText(body?.subject, 180);
    const bodyText = String(body?.body || '').trim().slice(0, 4000);
    if (!isEdgeValidEmail(to) || !subject || !bodyText) {
      return jsonResponse({ success: false, message: 'بيانات البريد والمستلم مطلوبة وبصيغة صحيحة.' }, 400);
    }
    if (!configured) {
      return jsonResponse(
        {
          success: false,
          configured: false,
          message:
            'خدمة البريد غير مهيأة على الخادم بعد. اربط خادم Node مع GMAIL_USER و GMAIL_APP_PASSWORD أو أضف EMAIL_WEBHOOK_URL.',
        },
        400,
      );
    }
    const payload = buildAdminCustomEmailTemplate({
      subject,
      title: sanitizeHeaderText(body?.title || subject, 180),
      body: bodyText,
      recipientName: sanitizeHeaderText(body?.recipientName, 80),
      categoryLabel: sanitizeHeaderText(body?.categoryLabel || 'رسالة من الإدارة', 40),
      ctaLabel: sanitizeHeaderText(body?.ctaLabel, 60) || undefined,
      ctaUrl: String(body?.ctaUrl || '').trim().slice(0, 500) || undefined,
      imageUrl: String(body?.imageUrl || '').trim().slice(0, 1000) || undefined,
      appUrl,
    });
    const sendRes = await sendEdgeWebhookEmail(env, to, payload, appUrl);
    return jsonResponse(
      {
        ...sendRes,
        message: sendRes.success
          ? `تم إرسال الرسالة البريدية بنجاح إلى (${to}).`
          : sendRes.error || 'فشل إرسال الرسالة البريدية.',
      },
      sendRes.success ? 200 : 502,
    );
  }

  return null;
}

async function proxyToBackend(
  request: Request,
  url: URL,
  backendBaseUrl: string,
  env: WorkerEnv
): Promise<Response> {
  const safeBackend = parseSafeHttpUrl(backendBaseUrl);
  if (!safeBackend) {
    return jsonResponse({ success: false, message: 'Invalid BACKEND_API_URL configuration.' }, 500);
  }

  const targetUrl = `${safeBackend.origin}${url.pathname}${url.search}`;
  const fwdHeaders = new Headers();
  for (const key of ['accept', 'content-type', 'authorization', 'range', 'user-agent']) {
    const val = request.headers.get(key);
    if (val) fwdHeaders.set(key, val);
  }

  const edgeFallbackReq = request.method !== 'GET' && request.method !== 'HEAD' ? request.clone() : request;

  try {
    const reqClone = request.method !== 'GET' && request.method !== 'HEAD' ? request.clone() : request;
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers: fwdHeaders,
      body: request.method !== 'GET' && request.method !== 'HEAD' ? reqClone.body : undefined,
    });
    if (upstream.status >= 500 && url.pathname.startsWith('/api/admin/')) {
      const edgeAdminResp = await handleEdgeAdminRoutes(request, url.pathname, env);
      if (edgeAdminResp) return edgeAdminResp;
    }
    if (upstream.status >= 500 && url.pathname.startsWith('/api/email/')) {
      const edgeEmailResp = await handleEdgeEmailRoutes(edgeFallbackReq, url, env);
      if (edgeEmailResp) return edgeEmailResp;
    }
    if (upstream.status >= 500 || upstream.headers.get('x-hybrid-fallback') === '1') {
      const edgeAnimeResp = await handleEdgeAnimeRoutes(edgeFallbackReq, url, env);
      if (edgeAnimeResp) return edgeAnimeResp;
    }
    const respHeaders = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) {
      respHeaders.set(k, v);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch {
    const edgeAdminResp = await handleEdgeAdminRoutes(request, url.pathname, env);
    if (edgeAdminResp) return edgeAdminResp;
    const edgeEmailResp = await handleEdgeEmailRoutes(edgeFallbackReq, url, env);
    if (edgeEmailResp) return edgeEmailResp;
    const edgeAnimeResp = await handleEdgeAnimeRoutes(edgeFallbackReq, url, env);
    if (edgeAnimeResp) return edgeAnimeResp;
    return jsonResponse(
      { success: false, hybridFallback: true, message: 'Backend unreachable, engaging hybrid mode.' },
      200,
      { 'X-Hybrid-Fallback': '1' }
    );
  }
}

async function handleEdgePushRoutes(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response | null> {
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/push/')) return null;

  const method = request.method.toUpperCase();

  if (pathname === '/api/push/status' && method === 'GET') {
    return jsonResponse({
      success: true,
      configured: isFcmConfigured(env),
      runtime: 'cloudflare-workers',
      cronSchedule: '0 */3 * * *',
      topics: FCM_TOPICS,
    });
  }

  if (!isFcmConfigured(env)) {
    return jsonResponse(
      {
        success: false,
        fcmUnconfigured: true,
        message: 'خدمة FCM على Cloudflare Worker بانتظار إضافة FIREBASE_SERVICE_ACCOUNT في Secrets.',
      },
      200,
    );
  }

  if (pathname === '/api/push/register-device' && method === 'POST') {
    const body: any = await request.json().catch(() => ({}));
    const fcmToken = String(body?.fcmToken || '').trim();
    if (!fcmToken || fcmToken.length < 20 || fcmToken.length > 512) {
      return jsonResponse({ success: false, message: 'رمز الجهاز غير صالح.' }, 400);
    }

    const systemEnabled = body?.systemEnabled !== false;
    const episodesScope =
      body?.episodesScope === 'tracked' || body?.episodesScope === 'off' ? body.episodesScope : 'all';
    const mangaScope =
      body?.mangaScope === 'tracked' || body?.mangaScope === 'off' ? body.mangaScope : 'all';
    const systemBroadcasts = body?.systemBroadcasts !== false;

    try {
      const authCtx = await getGoogleServiceAccessToken(env);
      const namedJobs: Array<{ topic: string; core: boolean; promise: Promise<boolean> }> = [
        {
          topic: FCM_TOPICS.ALL_DEVICES,
          core: systemEnabled,
          promise: updateFcmTopicSubscription(
            authCtx.accessToken,
            fcmToken,
            FCM_TOPICS.ALL_DEVICES,
            systemEnabled,
          ),
        },
        {
          topic: FCM_TOPICS.EPISODES_ALL,
          core: systemEnabled && episodesScope === 'all',
          promise: updateFcmTopicSubscription(
            authCtx.accessToken,
            fcmToken,
            FCM_TOPICS.EPISODES_ALL,
            systemEnabled && episodesScope === 'all',
          ),
        },
        {
          topic: FCM_TOPICS.MANGA_ALL,
          core: systemEnabled && mangaScope === 'all',
          promise: updateFcmTopicSubscription(
            authCtx.accessToken,
            fcmToken,
            FCM_TOPICS.MANGA_ALL,
            systemEnabled && mangaScope === 'all',
          ),
        },
        {
          topic: FCM_TOPICS.SYSTEM_BROADCASTS,
          core: systemEnabled && systemBroadcasts,
          promise: updateFcmTopicSubscription(
            authCtx.accessToken,
            fcmToken,
            FCM_TOPICS.SYSTEM_BROADCASTS,
            systemEnabled && systemBroadcasts,
          ),
        },
      ];

      const trackedTitlesRaw: unknown[] = [
        ...(systemEnabled && episodesScope === 'tracked' && Array.isArray(body?.trackedAnimeTitles)
          ? body.trackedAnimeTitles.slice(0, 10)
          : []),
        ...(systemEnabled && mangaScope === 'tracked' && Array.isArray(body?.trackedMangaTitles)
          ? body.trackedMangaTitles.slice(0, 10)
          : []),
      ];
      const trackedTopics = Array.from(
        new Set(
          trackedTitlesRaw
            .map((t) => computeTrackedMediaTopic(String(t || '')))
            .filter((t): t is string => Boolean(t)),
        ),
      ).slice(0, 15);
      const trackedTopicSet = new Set(trackedTopics);
      for (const topic of trackedTopics) {
        namedJobs.push({
          topic,
          core: false,
          promise: updateFcmTopicSubscription(authCtx.accessToken, fcmToken, topic, true),
        });
      }

      if (Array.isArray(body?.untrackedTopics)) {
        const toUnsubscribe: string[] = Array.from(
          new Set(
            (body.untrackedTopics as unknown[])
              .slice(0, 25)
              .map((oldTopic) => String(oldTopic || '').trim())
              .filter((t) => t.startsWith('otaku_trk_') && !trackedTopicSet.has(t)),
          ),
        );
        for (const t of toUnsubscribe) {
          namedJobs.push({
            topic: t,
            core: false,
            promise: updateFcmTopicSubscription(authCtx.accessToken, fcmToken, t, false),
          });
        }
      }

      const settled = await Promise.all(
        namedJobs.map(async (j) => ({ topic: j.topic, core: j.core, ok: await j.promise })),
      );
      const failedTopics = settled.filter((r) => !r.ok).map((r) => r.topic);
      const coreRequired = settled.filter((r) => r.core);
      const coreOk = coreRequired.length === 0 || coreRequired.every((r) => r.ok);

      return jsonResponse(
        {
          success: coreOk,
          topicsVerified: coreOk,
          subscribedTrackedTopics: trackedTopics.filter((t) => !failedTopics.includes(t)),
          ...(failedTopics.length > 0 ? { failedTopics } : {}),
        },
        coreOk ? 200 : 502,
      );
    } catch (err: any) {
      return jsonResponse(
        { success: false, topicsVerified: false, message: err?.message || 'فشل تسجيل موضوعات الإشعارات.' },
        502,
      );
    }
  }

  if (pathname === '/api/push/broadcast' && method === 'POST') {
    const admin = await resolveEdgeAdminContext(request, env);
    if (admin.errorResponse || !admin.ctx) return admin.errorResponse!;
    const check = checkEdgeActionAuthorization(admin.ctx, 'send_broadcast');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const title = String(body?.title || '').trim().slice(0, 180);
    const msgBody = String(body?.body || '').trim().slice(0, 800);
    if (!title || !msgBody) {
      return jsonResponse({ success: false, message: 'عنوان الإشعار ونصه مطلوبان.' }, 400);
    }

    try {
      const targetTopic = body?.urgent ? FCM_TOPICS.ALL_DEVICES : FCM_TOPICS.SYSTEM_BROADCASTS;
      const sendRes = await sendFcmV1Message(env, {
        topic: targetTopic,
        title,
        body: msgBody,
        imageUrl: typeof body?.imageUrl === 'string' ? body.imageUrl : undefined,
        channelId: 'animemod_system',
        linkTo: String(body?.linkTo || 'notifications'),
        notifId: body?.notifId ? String(body.notifId) : undefined,
        metadata: body?.metadata && typeof body.metadata === 'object' ? body.metadata : undefined,
      });
      return jsonResponse(
        {
          success: sendRes.ok,
          topic: targetTopic,
          ...(sendRes.name ? { messageId: sendRes.name } : {}),
          ...(sendRes.error ? { message: sendRes.error } : {}),
        },
        sendRes.ok ? 200 : 502,
      );
    } catch (err: any) {
      return jsonResponse({ success: false, message: err?.message || 'فشل بث الإشعار.' }, 502);
    }
  }

  if (pathname === '/api/push/notify-user' && method === 'POST') {
    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ success: false, message: 'مطلوب رمز مصادقة صالح.' }, 401);
    }

    let caller: { uid: string; email: string; emailVerified: boolean };
    try {
      caller = await verifyEdgeFirebaseToken(token, env);
    } catch {
      return jsonResponse({ success: false, message: 'جلسة المصادقة غير صالحة.' }, 401);
    }

    const banDoc = await fetchEdgeFirestoreDoc('bannedUsers', caller.uid, token, env);
    if (banDoc) {
      return jsonResponse({ success: false, message: 'الحساب مقيد.' }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const recipientId = String(body?.recipientId || '').trim();
    const title = String(body?.title || '').trim().slice(0, 180);
    const msgBody = String(body?.body || '').trim().slice(0, 800);
    if (!recipientId || recipientId.length > 128 || !title || !msgBody) {
      return jsonResponse({ success: false, message: 'بيانات الإشعار غير مكتملة.' }, 400);
    }
    if (recipientId === caller.uid) {
      return jsonResponse({ success: true, skipped: 'self_notification' });
    }

    try {
      const authCtx = await getGoogleServiceAccessToken(env);
      const tokens = await fetchUserFcmTokensFromFirestore(env, recipientId, authCtx);
      if (tokens.length === 0) {
        return jsonResponse({ success: true, delivered: 0, reason: 'no_registered_devices' });
      }

      const typeStr = String(body?.type || 'social').toLowerCase();
      const channelId =
        typeStr === 'system' || typeStr === 'tournament' || typeStr === 'reward'
          ? 'animemod_system'
          : typeStr === 'episode' || typeStr === 'anime' || typeStr === 'manga'
          ? 'animemod_episodes'
          : 'animemod_social';

      const deliveryResults = await Promise.allSettled(
        tokens.slice(0, 5).map(async (entry) => {
          const sendRes = await sendFcmV1Message(
            env,
            {
              token: entry.token,
              title,
              body: msgBody,
              imageUrl: typeof body?.imageUrl === 'string' ? body.imageUrl : undefined,
              channelId,
              linkTo: String(body?.linkTo || 'notifications'),
              notifId: body?.notifId ? String(body.notifId) : undefined,
              soundAndVibrate: entry.soundAndVibrate,
              metadata: body?.metadata && typeof body.metadata === 'object' ? body.metadata : undefined,
            },
            authCtx,
          );
          if (!sendRes.ok && sendRes.unregistered && entry.docPath) {
            await deleteStaleFirestoreDoc(entry.docPath, authCtx.accessToken);
          }
          return sendRes.ok;
        }),
      );
      const delivered = deliveryResults.filter(
        (r) => r.status === 'fulfilled' && r.value,
      ).length;

      return jsonResponse({ success: true, delivered, totalDevices: tokens.length });
    } catch (err: any) {
      return jsonResponse(
        { success: false, message: err?.message || 'تعذر إرسال إشعار FCM.' },
        502,
      );
    }
  }

  if (pathname === '/api/push/cron-run' && method === 'POST') {
    const admin = await resolveEdgeAdminContext(request, env);
    if (admin.errorResponse || !admin.ctx) return admin.errorResponse!;
    const check = checkEdgeActionAuthorization(admin.ctx, 'manage_settings');
    if (!check.allowed) {
      return jsonResponse({ success: false, message: check.reason }, 403);
    }
    const result = await runEdgePushCron(env);
    return jsonResponse({ success: true, ...result });
  }

  return null;
}

type EdgeScheduledJobStatus = {
  trigger: 'cron' | 'none';
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number;
  ok: boolean;
  inFlight: boolean;
  skippedOverlap: boolean;
  pushCron: { ok: boolean; error: string | null; summary?: Record<string, unknown> };
  cacheWarm: {
    ok: boolean;
    recentCount: number;
    recentSource: string;
    activeSources: string[];
    scheduleOk: boolean;
    dashboardOk: boolean;
    error: string | null;
  };
  sourcesProbe: {
    ok: boolean;
    total: number;
    up: number;
    down: number;
    degraded: number;
    error: string | null;
  };
  r2Storage: {
    ok: boolean;
    totalBytes: number;
    limitBytes: number;
    objectCount: number;
    deletedCount: number;
    deletedBytes: number;
    error: string | null;
  };
  error: string | null;
};

let scheduledRefreshInFlight = false;
let lastScheduledJobStatus: EdgeScheduledJobStatus = {
  trigger: 'none',
  startedAt: null,
  finishedAt: null,
  durationMs: 0,
  ok: false,
  inFlight: false,
  skippedOverlap: false,
  pushCron: { ok: false, error: null },
  cacheWarm: {
    ok: false,
    recentCount: 0,
    recentSource: 'none',
    activeSources: [],
    scheduleOk: false,
    dashboardOk: false,
    error: null,
  },
  sourcesProbe: {
    ok: false,
    total: 0,
    up: 0,
    down: numberOrZero(0),
    degraded: 0,
    error: null,
  },
  r2Storage: {
    ok: false,
    totalBytes: 0,
    limitBytes: 6 * 1024 * 1024 * 1024,
    objectCount: 0,
    deletedCount: 0,
    deletedBytes: 0,
    error: null,
  },
  error: null,
};

function numberOrZero(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

async function putCanonicalEdgeCacheIfCacheable(
  cfCache: any,
  url: URL,
  resp: Response,
  ttlSec: number,
): Promise<void> {
  if (!cfCache || !resp.ok || ttlSec <= 0) return;
  if (resp.headers.get('X-Skip-Edge-Cache') === '1' || resp.headers.get('X-Hybrid-Fallback') === '1') {
    return;
  }
  const cacheControl = resp.headers.get('Cache-Control') || '';
  if (/no-store/i.test(cacheControl)) return;
  try {
    const cacheHeaders = new Headers(resp.headers);
    cacheHeaders.set('Cache-Control', `public, max-age=${ttlSec}, s-maxage=${ttlSec}`);
    cacheHeaders.set('X-Edge-Cache', 'WARMED');
    const toStore = new Response(await resp.clone().arrayBuffer(), {
      status: resp.status,
      statusText: resp.statusText,
      headers: cacheHeaders,
    });
    await cfCache.put(new Request(buildCanonicalCacheKey(url), { method: 'GET' }), toStore);
  } catch {}
}

async function runEdgeScheduledMaintenance(env: WorkerEnv): Promise<void> {
  if (scheduledRefreshInFlight) {
    lastScheduledJobStatus = {
      ...lastScheduledJobStatus,
      inFlight: true,
      skippedOverlap: true,
    };
    console.warn('[ScheduledMaintenance] skipped overlapping run');
    return;
  }

  scheduledRefreshInFlight = true;
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const baseOrigin = (env.PUBLIC_APP_URL || 'https://mod.z-mod342.workers.dev').replace(/\/+$/, '');
  const metaCreds = {
    malClientId: env.MAL_CLIENT_ID,
    tmdbReadToken: env.TMDB_READ_TOKEN,
  };

  const pushCronStatus: EdgeScheduledJobStatus['pushCron'] = { ok: false, error: null };
  const cacheWarmStatus: EdgeScheduledJobStatus['cacheWarm'] = {
    ok: false,
    recentCount: 0,
    recentSource: 'none',
    activeSources: [],
    scheduleOk: false,
    dashboardOk: false,
    error: null,
  };
  const sourcesProbeStatus: EdgeScheduledJobStatus['sourcesProbe'] = {
    ok: false,
    total: 0,
    up: 0,
    down: 0,
    degraded: 0,
    error: null,
  };
  const r2StorageStatus: EdgeScheduledJobStatus['r2Storage'] = {
    ok: false,
    totalBytes: 0,
    limitBytes: R2_MAX_STORAGE_BYTES,
    objectCount: 0,
    deletedCount: 0,
    deletedBytes: 0,
    error: null,
  };
  let topError: string | null = null;

  try {
    await syncSourcesRegistryFromFirestoreRest(
      env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
      { forceRefresh: true, timeoutMs: 2800 },
    ).catch(() => null);

    const cfCache = typeof caches !== 'undefined' ? (caches as any).default : null;

    // 1. Push notifications cron (isolated)
    const pushTask = runEdgePushCron(env)
      .then((res) => {
        pushCronStatus.ok = true;
        pushCronStatus.summary = res && typeof res === 'object' ? (res as Record<string, unknown>) : undefined;
      })
      .catch((err) => {
        pushCronStatus.error = err?.message || String(err);
        console.warn('[EdgePushCron] scheduled run warning:', err);
      });

    // 2. Cache pre-warm for recent verified Arabic episodes, schedule, and dashboard
    const warmTask = (async () => {
      try {
        const recentUrl = new URL(`${baseOrigin}/api/anime/recent?page=1`);
        const scheduleUrl = new URL(`${baseOrigin}/api/anime/schedule`);
        const dashUrl = new URL(`${baseOrigin}/api/dashboard`);

        const [recentResp, scheduleResp, dashResp] = await Promise.all([
          handleEdgeAnimeRecent(recentUrl).catch(() => null),
          handleEdgeAnimeSchedule(scheduleUrl).catch(() => null),
          handleEdgeDashboard(dashUrl, metaCreds).catch(() => null),
        ]);

        if (recentResp) {
          const json: any = await recentResp.clone().json().catch(() => null);
          cacheWarmStatus.recentCount = Array.isArray(json?.data) ? json.data.length : 0;
          cacheWarmStatus.recentSource = String(json?.source || 'unknown');
          cacheWarmStatus.activeSources = Array.isArray(json?.activeSources) ? json.activeSources : [];
          await putCanonicalEdgeCacheIfCacheable(
            cfCache,
            recentUrl,
            recentResp,
            getEdgeCatalogCacheTtl('/api/anime/recent', 'GET', recentUrl),
          );
        }
        if (scheduleResp && scheduleResp.ok) {
          cacheWarmStatus.scheduleOk = true;
          await putCanonicalEdgeCacheIfCacheable(
            cfCache,
            scheduleUrl,
            scheduleResp,
            getEdgeCatalogCacheTtl('/api/anime/schedule', 'GET', scheduleUrl),
          );
        }
        if (dashResp && dashResp.ok) {
          cacheWarmStatus.dashboardOk = true;
          await putCanonicalEdgeCacheIfCacheable(
            cfCache,
            dashUrl,
            dashResp,
            getEdgeCatalogCacheTtl('/api/dashboard', 'GET', dashUrl),
          );
        }
        cacheWarmStatus.ok =
          cacheWarmStatus.recentCount > 0 || cacheWarmStatus.scheduleOk || cacheWarmStatus.dashboardOk;
      } catch (err: any) {
        cacheWarmStatus.error = err?.message || String(err);
      }
    })();

    // 3. Full active source health probe + automatic redirect healing persisted to OTAKU_KV
    const probeTask = (async () => {
      try {
        await syncSourcesRegistryFromFirestoreRest(
          env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
          env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
          { forceRefresh: true, timeoutMs: 2500 },
        ).catch(() => null);
        const results = await probeSourcesRegistryHealth({
          category: 'all',
          includeDisabled: false,
          timeoutMs: 3500,
        });
        await persistHealedRedirectsToKv(env);
        sourcesProbeStatus.total = results.length;
        for (const r of results) {
          if (r.ok && (r.latencyMs || 0) < 3000) sourcesProbeStatus.up += 1;
          else if (r.ok) sourcesProbeStatus.degraded += 1;
          else sourcesProbeStatus.down += 1;
        }
        sourcesProbeStatus.ok = results.length > 0;
      } catch (err: any) {
        sourcesProbeStatus.error = err?.message || String(err);
      }
    })();

    // 4. Periodic R2 storage cap monitoring & oldest-file pruning (6 GB ceiling)
    const r2Task = (async () => {
      try {
        const res = await enforceR2StorageCap(env, { dryRun: false });
        r2StorageStatus.ok = res.ok;
        r2StorageStatus.totalBytes = res.remainingBytes;
        r2StorageStatus.limitBytes = res.limitBytes;
        r2StorageStatus.objectCount = res.remainingObjects;
        r2StorageStatus.deletedCount = res.deletedCount;
        r2StorageStatus.deletedBytes = res.deletedBytes;
        r2StorageStatus.error = res.error;
      } catch (err: any) {
        r2StorageStatus.error = err?.message || String(err);
      }
    })();

    const quotesRotationTask = (async () => {
      try {
        const res = await maybeRunQuarterlyQuotesRotation({
          kv: env.OTAKU_KV,
          apiKey: env.GEMINI_API_KEY,
          force: false,
        });
        if (res.ran) {
          console.log('[ScheduledMaintenance] quarterly quotes rotated:', res.addedCount, 'total:', res.bank.quotes.length);
        }
      } catch (err: any) {
        console.warn('[ScheduledMaintenance] quotes rotation error:', err?.message || err);
      }
    })();

    await Promise.all([pushTask, warmTask, probeTask, r2Task, quotesRotationTask]);
  } catch (err: any) {
    topError = err?.message || String(err);
    console.warn('[ScheduledMaintenance] unexpected error:', err);
  } finally {
    scheduledRefreshInFlight = false;
    const finishedMs = Date.now();
    lastScheduledJobStatus = {
      trigger: 'cron',
      startedAt,
      finishedAt: new Date(finishedMs).toISOString(),
      durationMs: Math.max(0, finishedMs - startedMs),
      ok: !topError && (cacheWarmStatus.ok || sourcesProbeStatus.ok || pushCronStatus.ok || r2StorageStatus.ok),
      inFlight: false,
      skippedOverlap: false,
      pushCron: pushCronStatus,
      cacheWarm: cacheWarmStatus,
      sourcesProbe: sourcesProbeStatus,
      r2Storage: r2StorageStatus,
      error: topError,
    };
    console.log(
      '[ScheduledMaintenance] done',
      JSON.stringify({
        ok: lastScheduledJobStatus.ok,
        durationMs: lastScheduledJobStatus.durationMs,
        recentCount: cacheWarmStatus.recentCount,
        recentSource: cacheWarmStatus.recentSource,
        activeSources: cacheWarmStatus.activeSources,
        scheduleOk: cacheWarmStatus.scheduleOk,
        dashboardOk: cacheWarmStatus.dashboardOk,
        sourcesUp: sourcesProbeStatus.up,
        sourcesDown: sourcesProbeStatus.down,
        pushOk: pushCronStatus.ok,
        r2UsedMB: Math.round(r2StorageStatus.totalBytes / (1024 * 1024)),
        r2Deleted: r2StorageStatus.deletedCount,
      }),
    );
  }
}

export default {
  async scheduled(_controller: any, env: WorkerEnv, ctx: { waitUntil(promise: Promise<any>): void }): Promise<void> {
    ctx.waitUntil(runEdgeScheduledMaintenance(env));
  },

  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx?: { waitUntil(promise: Promise<any>): void },
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    // 1. CORS Preflight for API
    if (method === 'OPTIONS' && pathname.startsWith('/api')) {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 2. Legal & Store Compliance HTML Pages
    if (pathname === '/privacy-policy' || pathname === '/privacy') {
      return htmlResponse(getPrivacyPolicyHtml());
    }
    if (pathname === '/terms' || pathname === '/terms-of-use') {
      return htmlResponse(getTermsOfServiceHtml());
    }
    if (pathname === '/account-deletion') {
      return htmlResponse(getAccountDeletionHtml());
    }
    if (pathname === '/about') {
      return htmlResponse(getAboutAppHtml());
    }

    // 2.1 Android App Links verification (Digital Asset Links)
    if (pathname === '/.well-known/assetlinks.json' && (method === 'GET' || method === 'HEAD')) {
      const rawFingerprints = String(env.ANDROID_APP_SHA256 || '')
        .split(/[\s,;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
      if (rawFingerprints.length > 0) {
        return new Response(
          JSON.stringify(
            [
              {
                relation: ['delegate_permission/common.handle_all_urls'],
                target: {
                  namespace: 'android_app',
                  package_name: 'com.otakuhub.app',
                  sha256_cert_fingerprints: rawFingerprints,
                },
              },
            ],
            null,
            2,
          ),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=300',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        );
      }
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return jsonResponse([], 200);
    }

    // 2.2 Shared Deep-Link HTML routes (/anime/:id, /manga/:id, /user/:uid, etc.) with <base href="/"> & OG tags
    if (
      (method === 'GET' || method === 'HEAD') &&
      env.ASSETS &&
      /^\/(?:anime|manga|read|watch|user|profile|room)(?:\/|$)|^\/(?:recent|schedule|community|games|rewards)\/?$/.test(
        pathname,
      )
    ) {
      try {
        const assetResp = await env.ASSETS.fetch(new Request(new URL('/', url.origin).toString(), { method: 'GET' }));
        if (assetResp.ok) {
          let html = await assetResp.text();
          const escapeHtmlAttr = (val: string): string =>
            val
              .replace(/&/g, '&amp;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');

          const parts = pathname.split('/').filter(Boolean);
          const safeDecode = (s: string) => {
            try {
              return decodeURIComponent(s).trim();
            } catch {
              return s.trim();
            }
          };

          let ogTitle = 'اوتاكو MOD — متابعة الأنمي والمانجا والمانهوا';
          let ogDesc = 'شاهد أحدث حلقات الأنمي واقرأ فصول المانجا والمانهوا بالعربية مباشرة على تطبيق اوتاكو MOD.';
          let ogImage = `${url.origin}/app_icon.png`;
          const ogUrl = `${url.origin}${pathname}${url.search}`;

          const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
            Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]).catch(() => null);

          if ((parts[0] === 'anime' || parts[0] === 'watch') && parts[1]) {
            const id = safeDecode(parts[1]);
            const ep = parts[0] === 'watch' ? parts[2] || url.searchParams.get('ep') : url.searchParams.get('ep');
            const metaUrl = new URL(`${url.origin}/api/anime/details/${encodeURIComponent(id)}?mode=meta`);
            const detailResp = await withTimeout(
              handleEdgeAnimeDetails(id, metaUrl, {
                malClientId: env.MAL_CLIENT_ID,
                tmdbReadToken: env.TMDB_READ_TOKEN,
              }),
              2800,
            );
            if (detailResp && detailResp.status === 200) {
              const json: any = await detailResp.json().catch(() => null);
              const d = json?.data || json;
              if (d?.title || d?.titleAr) {
                const title = String(d.titleAr || d.title).trim();
                ogTitle = ep ? `${title} — الحلقة ${ep} | اوتاكو MOD` : `${title} | اوتاكو MOD`;
                const rawDesc = String(d.descriptionAr || d.description || d.synopsis || '').replace(/\s+/g, ' ').trim();
                if (rawDesc) ogDesc = rawDesc.slice(0, 180);
                const img = String(d.posterUrl || d.bannerUrl || d.image || '').trim();
                if (/^https:\/\//i.test(img)) ogImage = img;
              }
            }
          } else if ((parts[0] === 'manga' || parts[0] === 'read') && parts[1]) {
            const id = safeDecode(parts[1]);
            const detailResp = await withTimeout(handleEdgeMangaDetails(id), 2800);
            if (detailResp && detailResp.status === 200) {
              const json: any = await detailResp.json().catch(() => null);
              const d = json?.data || json;
              if (d?.title || d?.titleAr) {
                const title = String(d.titleAr || d.title).trim();
                ogTitle = `${title} | اوتاكو MOD`;
                const rawDesc = String(d.descriptionAr || d.description || d.synopsis || '').replace(/\s+/g, ' ').trim();
                if (rawDesc) ogDesc = rawDesc.slice(0, 180);
                const img = String(d.posterUrl || d.coverUrl || d.image || '').trim();
                if (/^https:\/\//i.test(img)) ogImage = img;
              }
            }
          } else if ((parts[0] === 'post' || parts[0] === 'community') && parts[1]) {
            const postId = safeDecode(parts[1]);
            const projectId = env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
            const databaseId = env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || '(default)';
            if (projectId && postId) {
              const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/communityPosts/${encodeURIComponent(postId)}`;
              const postResp = await withTimeout(
                fetch(docUrl, { headers: { Accept: 'application/json' } }),
                2500,
              );
              if (postResp && postResp.status === 200) {
                const postJson: any = await postResp.json().catch(() => null);
                const fields = postJson?.fields || {};
                const authorName = String(fields.authorName?.stringValue || 'عضو المجتمع').trim();
                const content = String(fields.content?.stringValue || '').replace(/\s+/g, ' ').trim();
                const isSpoiler = Boolean(fields.isSpoiler?.booleanValue);
                const linkedTitle = String(fields.linkedWork?.mapValue?.fields?.title?.stringValue || '').trim();
                const linkedPoster = String(fields.linkedWork?.mapValue?.fields?.posterUrl?.stringValue || '').trim();
                const authorAvatar = String(fields.authorAvatar?.stringValue || '').trim();
                const firstImgKey = String(
                  fields.images?.arrayValue?.values?.[0]?.mapValue?.fields?.key?.stringValue || '',
                )
                  .replace(/^\/+/, '')
                  .trim();
                const firstImgUrl = String(
                  fields.images?.arrayValue?.values?.[0]?.mapValue?.fields?.url?.stringValue || '',
                ).trim();

                ogTitle = `منشور من ${authorName} | اوتاكو MOD`;
                if (isSpoiler) {
                  ogDesc = `يحتوي هذا المنشور على حرق — افتح تطبيق اوتاكو MOD لمشاهدته بأمان.`;
                } else if (content) {
                  ogDesc = content.slice(0, 180);
                } else if (linkedTitle) {
                  ogDesc = `يناقش "${linkedTitle}" في مجتمع اوتاكو MOD — اضغط للمشاركة والتعليق.`;
                } else {
                  ogDesc = `شاهد منشور ${authorName} وتفاعل معه مباشرة داخل مجتمع اوتاكو MOD.`;
                }

                if (!isSpoiler && firstImgKey) {
                  ogImage = `${url.origin}/api/media/${firstImgKey}`;
                } else if (!isSpoiler && /^https:\/\//i.test(firstImgUrl)) {
                  ogImage = firstImgUrl;
                } else if (!isSpoiler && /^https:\/\//i.test(linkedPoster)) {
                  ogImage = linkedPoster;
                } else if (/^https:\/\//i.test(authorAvatar)) {
                  ogImage = authorAvatar;
                }
              } else {
                ogTitle = 'منشور في المجتمع | اوتاكو MOD';
                ogDesc = 'افتح المنشور وتفاعل مع مجتمع اوتاكو MOD مباشرة داخل التطبيق.';
              }
            }
          } else if ((parts[0] === 'user' || parts[0] === 'profile') && parts[1]) {
            const uid = safeDecode(parts[1]);
            ogTitle = 'ملف عضو | اوتاكو MOD';
            ogDesc = 'تصفح حساب وقوائم الأنمي والمانجا الخاصة بالعضو على اوتاكو MOD.';
            const projectId = env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
            const databaseId = env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || '(default)';
            if (projectId && uid) {
              const userDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(uid)}`;
              const userResp = await withTimeout(
                fetch(userDocUrl, { headers: { Accept: 'application/json' } }),
                2200,
              );
              if (userResp && userResp.status === 200) {
                const userJson: any = await userResp.json().catch(() => null);
                const uFields = userJson?.fields || {};
                const displayName = String(uFields.displayName?.stringValue || '').trim();
                const bio = String(uFields.bio?.stringValue || '').replace(/\s+/g, ' ').trim();
                const photoUrl = String(uFields.photoURL?.stringValue || '').trim();
                if (displayName) {
                  ogTitle = `${displayName} | اوتاكو MOD`;
                  ogDesc = bio
                    ? bio.slice(0, 180)
                    : `تصفح حساب "${displayName}" وقوائم الأنمي والمانجا الخاصة به على اوتاكو MOD.`;
                }
                if (/^https:\/\//i.test(photoUrl)) {
                  ogImage = photoUrl;
                }
              }
            }
          } else if (parts[0] === 'room' && parts[1]) {
            ogTitle = `دعوة لغرفة لعب (${safeDecode(parts[1]).toUpperCase()}) | اوتاكو MOD`;
            ogDesc = 'انضم الآن لمنافسة الأنمي مباشرة على تطبيق اوتاكو MOD!';
          }

          const eTitle = escapeHtmlAttr(ogTitle);
          const eDesc = escapeHtmlAttr(ogDesc);
          const eImage = escapeHtmlAttr(ogImage);
          const eUrl = escapeHtmlAttr(ogUrl);

          if (!/<base\s/i.test(html)) {
            html = html.replace(/<head[^>]*>/i, (m) => `${m}\n    <base href="/" />`);
          }
          html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${eTitle}</title>`);
          html = html.replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="description" content="${eDesc}" />`,
          );
          html = html.replace(
            /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:title" content="${eTitle}" />`,
          );
          html = html.replace(
            /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:description" content="${eDesc}" />`,
          );
          html = html.replace(
            /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:image" content="${eImage}" />\n    <meta property="og:url" content="${eUrl}" />`,
          );
          html = html.replace(
            /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:title" content="${eTitle}" />`,
          );
          html = html.replace(
            /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:description" content="${eDesc}" />`,
          );
          html = html.replace(
            /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:image" content="${eImage}" />`,
          );

          return new Response(method === 'HEAD' ? null : html, {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'public, max-age=120, s-maxage=300',
              'X-Content-Type-Options': 'nosniff',
              'Referrer-Policy': 'strict-origin-when-cross-origin',
            },
          });
        }
      } catch {}
    }

    // 3. API Routes on Cloudflare Workers Edge
    if (pathname.startsWith('/api')) {
      if (pathname === '/api/system/health' || pathname === '/api/health') {
        let updateConfig: Record<string, any> | null = null;
        try {
          const gKey = '__otaku_app_update_cfg_cache_v1';
          const gAny = globalThis as any;
          const now = Date.now();
          let cached = gAny[gKey] as { ts: number; data: Record<string, any> | null } | undefined;
          if (!cached || now - cached.ts > 300_000) {
            const fsUrl =
              'https://firestore.googleapis.com/v1/projects/gen-lang-client-0027450047/databases/ai-studio-e7753a6d-40ab-46a7-8917-2d049b0d59b5/documents/globalSettings/appUpdate';
            const fsRes = await fetch(fsUrl, { headers: { Accept: 'application/json' } });
            if (fsRes.ok) {
              const fsJson: any = await fsRes.json();
              const f = fsJson?.fields || {};
              const arr = Array.isArray(f?.changelog?.arrayValue?.values)
                ? f.changelog.arrayValue.values
                    .map((v: any) => String(v?.stringValue || '').trim())
                    .filter(Boolean)
                    .slice(0, 20)
                : [];
              cached = {
                ts: now,
                data: {
                  enabled: f?.enabled?.booleanValue !== false,
                  latestVersion: String(f?.latestVersion?.stringValue || APP_VERSION).trim(),
                  minSupportedVersion: String(f?.minSupportedVersion?.stringValue || '').trim(),
                  downloadUrl: String(f?.downloadUrl?.stringValue || '').trim(),
                  releaseDate: String(f?.releaseDate?.stringValue || APP_RELEASE_DATE).trim(),
                  title: String(f?.title?.stringValue || '').trim(),
                  changelog: arr,
                  forceUpdate: Boolean(f?.forceUpdate?.booleanValue),
                },
              };
              gAny[gKey] = cached;
            } else {
              cached = { ts: now, data: null };
              gAny[gKey] = cached;
            }
          }
          updateConfig = cached?.data || null;
        } catch {
          updateConfig = null;
        }
        return jsonResponse({
          ok: true,
          status: 'healthy',
          runtime: 'cloudflare-workers',
          appVersion: APP_VERSION,
          releaseDate: APP_RELEASE_DATE,
          signature: APP_SIGNATURE,
          publicUrl: env.PUBLIC_APP_URL || url.origin || 'https://mod.z-mod342.workers.dev',
          hasBackendProxy: Boolean((env.BACKEND_API_URL || '').trim()),
          timestamp: new Date().toISOString(),
          data: {
            status: 'ok',
            appVersion: APP_VERSION,
            releaseDate: APP_RELEASE_DATE,
            signature: APP_SIGNATURE,
            runtime: 'cloudflare-workers',
            ...(updateConfig ? { updateConfig } : {}),
          },
        });
      }

      if (pathname === '/api/sources/redirects' && method === 'GET') {
        const redirects = await loadMergedHealedRedirectsFromKv(env);
        return jsonResponse(
          {
            success: true,
            redirects,
            updatedAt: Date.now(),
          },
          200,
          { 'Cache-Control': 'public, max-age=300' },
        );
      }

      // Cross-origin embeddable remote ad slot frame (serves admin-controlled snippets from globalSettings/monetization)
      if (pathname === '/api/ads/slot' && method === 'GET') {
        const slotNameRaw = String(url.searchParams.get('name') || 'banner320').toLowerCase();
        const slotName =
          slotNameRaw === 'native' || slotNameRaw === 'banner300' ? slotNameRaw : 'banner320';

        const defaultSnippets: Record<'native' | 'banner320' | 'banner300', string> = {
          native:
            '<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/0dc4aa484c384b056a1152b12172f75e"></script><div id="container-0dc4aa484c384b056a1152b12172f75e"></div>',
          banner320:
            "<script>atOptions={'key':'abc24aff78484555e902dfbcabeb0a3b','format':'iframe','height':50,'width':320,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/abc24aff78484555e902dfbcabeb0a3b\"></script>",
          banner300:
            "<script>atOptions={'key':'6367cf20d83d890bf13984dc5bb0e6db','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/6367cf20d83d890bf13984dc5bb0e6db\"></script>",
        };

        let snippet = defaultSnippets[slotName];
        let enabled = true;
        try {
          const gKey = '__otaku_remote_ads_slot_cache_v1';
          const gAny = globalThis as any;
          const now = Date.now();
          let cached = gAny[gKey] as { ts: number; data: any } | undefined;
          if (!cached || now - cached.ts > 60_000) {
            const fsUrl =
              'https://firestore.googleapis.com/v1/projects/gen-lang-client-0027450047/databases/ai-studio-e7753a6d-40ab-46a7-8917-2d049b0d59b5/documents/globalSettings/monetization';
            const fsRes = await fetch(fsUrl, { headers: { Accept: 'application/json' } });
            if (fsRes.ok) {
              const fsJson: any = await fsRes.json();
              const fields = fsJson?.fields?.remoteAds?.mapValue?.fields || null;
              cached = { ts: now, data: fields };
              gAny[gKey] = cached;
            }
          }
          const rf = cached?.data;
          if (rf) {
            const prov = String(rf.provider?.stringValue || 'adsterra').toLowerCase();
            if (rf.enabled?.booleanValue === false || prov === 'off' || prov === 'startio') {
              enabled = false;
            }
            const fieldName =
              slotName === 'native'
                ? 'nativeBannerCode'
                : slotName === 'banner300'
                ? 'banner300Code'
                : 'banner320Code';
            const remoteVal = rf[fieldName]?.stringValue;
            if (typeof remoteVal === 'string') {
              snippet = remoteVal;
            }
          }
        } catch {
          // Keep default verified Adsterra snippet if Firestore lookup transiently fails
        }

        const themeParam =
          String(url.searchParams.get('theme') || 'dark').toLowerCase() === 'light'
            ? 'light'
            : 'dark';
        const textColor = themeParam === 'light' ? '#0f172a' : '#f4f4f5';
        const isNative = slotName === 'native';
        const stageStyle = isNative
          ? 'width:100%;display:block;min-height:1px;background:transparent'
          : 'display:flex;align-items:center;justify-content:center;width:100%;min-height:1px;background:transparent';

        const html = `<!doctype html>
<html lang="ar" dir="rtl" style="color-scheme:${themeParam};background:transparent">
<head>
<meta charset="UTF-8" />
<meta name="color-scheme" content="${themeParam}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<base target="_blank" />
<style>
:root{color-scheme:${themeParam}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent !important;color:${textColor};font-family:system-ui,-apple-system,sans-serif;font-size:12px;width:100%;min-height:100%;overflow:hidden;color-scheme:${themeParam}}
body{display:flex;flex-direction:column;align-items:center;justify-content:center}
#otaku-ad-stage{${stageStyle}}
#otaku-ad-stage iframe{color-scheme:${themeParam};background:transparent;border:0;max-width:100%}
#otaku-ad-stage > div{max-width:100%}
a{color:${textColor}}
</style>
</head>
<body><div id="otaku-ad-stage" dir="ltr">${enabled ? snippet : ''}</div>
<script>
(function(){
  var slot=${JSON.stringify(slotName)};
  var scheme=${JSON.stringify(themeParam)};
  var stage=document.getElementById('otaku-ad-stage');
  var sentEmpty=false;
  var lastKey='';
  function syncFrames(){
    if(!stage)return;
    var frames=stage.querySelectorAll('iframe');
    for(var i=0;i<frames.length;i++){
      try{
        frames[i].style.colorScheme=scheme;
        if(!frames[i].getAttribute('allowtransparency'))frames[i].setAttribute('allowtransparency','true');
      }catch(e){}
    }
  }
  function measure(){
    if(!stage)return {hasContent:false,height:0};
    syncFrames();
    var hasEl=false;
    var media=stage.querySelectorAll('iframe,img,video,canvas,svg,a');
    for(var i=0;i<media.length;i++){
      var el=media[i];
      var r=el.getBoundingClientRect();
      if(r.width>8 && r.height>8){hasEl=true;break;}
      if(el.tagName==='IFRAME'){
        var src=(el.getAttribute('src')||'').trim();
        if(src && src!=='about:blank'){hasEl=true;break;}
      }
    }
    var txt=(stage.innerText||'').replace(/\\s+/g,' ').trim();
    if(txt.length>2)hasEl=true;
    var h=Math.ceil(stage.scrollHeight||document.body.scrollHeight||0);
    return {hasContent:hasEl && h>8,height:h};
  }
  function post(timedOut){
    var m=measure();
    var key=(m.hasContent?'1':'0')+':'+m.height+':'+(timedOut?'t':'');
    if(key===lastKey && !timedOut)return;
    lastKey=key;
    try{
      if(window.parent && window.parent!==window){
        window.parent.postMessage({source:'otaku-ad-slot',slot:slot,hasContent:m.hasContent,height:m.height,timedOut:Boolean(timedOut)},'*');
      }
    }catch(e){}
  }
  if(window.MutationObserver && stage){
    try{
      var obs=new MutationObserver(function(){post(false);});
      obs.observe(stage,{childList:true,subtree:true,attributes:true});
    }catch(e){}
  }
  window.addEventListener('load',function(){post(false);});
  setTimeout(function(){post(false);},1200);
  setTimeout(function(){post(false);},3200);
  setTimeout(function(){
    var m=measure();
    if(!m.hasContent && !sentEmpty){sentEmpty=true;post(true);}
    else{post(false);}
  },7500);
})();
</script>
</body>
</html>`;

        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'origin',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }

      // Edge VAST 3.0 video resolver (used by Daily App Open, Batch Download, and Support modals)
      if (pathname === '/api/ads/resolve-vast' && method === 'GET') {
        const rawVastUrl = String(url.searchParams.get('url') || '').trim();
        const isSafeVastUrl = (candidate: string): boolean => {
          try {
            const p = new URL(candidate);
            if (p.protocol !== 'https:' && p.protocol !== 'http:') return false;
            return !isDisallowedPrivateHost(p.hostname);
          } catch {
            return false;
          }
        };
        if (!rawVastUrl || !isSafeVastUrl(rawVastUrl)) {
          return jsonResponse({ success: false, message: 'رابط VAST غير صالح.' }, 400);
        }

        const decodeXmlText = (raw: string): string =>
          raw
            .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .trim();

        const parseSec = (raw: string, total = 0): number | null => {
          const clean = raw.trim();
          if (!clean) return null;
          if (clean.endsWith('%') && total > 0) {
            const pct = parseFloat(clean.slice(0, -1));
            if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
              return Math.round((total * pct) / 100);
            }
          }
          const m = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})/);
          if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          return null;
        };

        const resolveEdgeVast = async (target: string, depth = 0): Promise<any> => {
          if (depth > 2 || !isSafeVastUrl(target)) {
            throw new Error('Invalid or nested VAST URL');
          }
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 7000);
          try {
            const resp = await fetch(target, {
              method: 'GET',
              redirect: 'follow',
              headers: {
                'User-Agent':
                  request.headers.get('User-Agent') ||
                  'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36',
                Accept: 'application/xml, text/xml, */*',
                Referer: `${env.PUBLIC_APP_URL || url.origin || 'https://mod.z-mod342.workers.dev'}/`,
              },
              signal: ctrl.signal,
            });
            if (!resp.ok) throw new Error(`VAST HTTP ${resp.status}`);
            const xml = (await resp.text()).slice(0, 250_000);

            const impressions = Array.from(
              xml.matchAll(/<Impression\b[^>]*>([\s\S]*?)<\/Impression>/gi),
            )
              .map((m) => decodeXmlText(m[1] || ''))
              .filter((u) => isSafeVastUrl(u));

            const wrapperMatch = xml.match(/<VASTAdTagURI\b[^>]*>([\s\S]*?)<\/VASTAdTagURI>/i);
            if (wrapperMatch) {
              const nextUrl = decodeXmlText(wrapperMatch[1] || '');
              if (nextUrl && isSafeVastUrl(nextUrl)) {
                const wrapped = await resolveEdgeVast(nextUrl, depth + 1);
                return {
                  ...wrapped,
                  impressions: [...impressions, ...(wrapped.impressions || [])],
                };
              }
            }

            const mediaFiles = Array.from(
              xml.matchAll(/<MediaFile\b([^>]*)>([\s\S]*?)<\/MediaFile>/gi),
            )
              .map((m) => {
                const attrs = m[1] || '';
                const mediaUrl = decodeXmlText(m[2] || '');
                const typeM = attrs.match(/\btype="([^"]*)"/i);
                const delivM = attrs.match(/\bdelivery="([^"]*)"/i);
                const widthM = attrs.match(/\bwidth="(\d+)"/i);
                return {
                  url: mediaUrl,
                  type: (typeM?.[1] || '').toLowerCase(),
                  delivery: (delivM?.[1] || '').toLowerCase(),
                  width: Number(widthM?.[1] || 0),
                };
              })
              .filter((f) => isSafeVastUrl(f.url));

            const mp4Prog = mediaFiles.filter(
              (f) => f.type.includes('mp4') && f.delivery === 'progressive',
            );
            const chosen =
              mp4Prog.find((f) => f.width >= 480 && f.width <= 960) ||
              mp4Prog[0] ||
              mediaFiles.find((f) => f.type.includes('mp4')) ||
              mediaFiles.find((f) => f.type.includes('webm')) ||
              mediaFiles[0];

            const durMatch = xml.match(/<Duration\b[^>]*>([\s\S]*?)<\/Duration>/i);
            const durationSeconds = Math.max(
              8,
              Math.min(90, parseSec(decodeXmlText(durMatch?.[1] || '')) || 20),
            );

            const skipMatch = xml.match(/<Linear\b[^>]*\bskipoffset="([^"]*)"/i);
            const parsedSkip = parseSec(skipMatch?.[1] || '', durationSeconds);
            const skipOffsetSeconds =
              parsedSkip !== null && parsedSkip >= 0
                ? Math.min(parsedSkip, durationSeconds)
                : Math.min(5, durationSeconds);

            const clickMatch = xml.match(/<ClickThrough\b[^>]*>([\s\S]*?)<\/ClickThrough>/i);
            const clickThroughUrl = decodeXmlText(clickMatch?.[1] || '');
            const titleMatch = xml.match(/<AdTitle\b[^>]*>([\s\S]*?)<\/AdTitle>/i);

            const startTracking: string[] = [];
            const completeTracking: string[] = [];
            for (const tm of xml.matchAll(/<Tracking\b([^>]*)>([\s\S]*?)<\/Tracking>/gi)) {
              const evM = (tm[1] || '').match(/\bevent="([^"]*)"/i);
              const ev = (evM?.[1] || '').toLowerCase();
              const tUrl = decodeXmlText(tm[2] || '');
              if (!isSafeVastUrl(tUrl)) continue;
              if (ev === 'start') startTracking.push(tUrl);
              else if (ev === 'complete') completeTracking.push(tUrl);
            }

            return {
              videoUrl: chosen?.url || '',
              clickThroughUrl: isSafeVastUrl(clickThroughUrl) ? clickThroughUrl : '',
              durationSeconds,
              skipOffsetSeconds,
              title: decodeXmlText(titleMatch?.[1] || ''),
              impressions,
              startTracking,
              completeTracking,
            };
          } finally {
            clearTimeout(timer);
          }
        };

        try {
          const data = await resolveEdgeVast(rawVastUrl, 0);
          if (!data.videoUrl) {
            return jsonResponse(
              { success: false, message: 'لم يتم العثور على ملف فيديو داخل استجابة VAST.' },
              404,
            );
          }
          return jsonResponse(
            { success: true, data },
            200,
            { 'Cache-Control': 'no-store' },
          );
        } catch (err: any) {
          return jsonResponse(
            { success: false, message: err?.message || 'تعذر جلب إعلان الفيديو.' },
            502,
          );
        }
      }

      // Strictly allowlisted Edge source fetch proxy for Android APK Cloudflare JS-challenge bypass
      if (pathname === '/api/sources/proxy' && method === 'GET') {
        const targetRaw = String(url.searchParams.get('url') || '').trim();
        let targetParsed: URL;
        try {
          targetParsed = new URL(targetRaw);
        } catch {
          return jsonResponse({ ok: false, status: 400, text: '', error: 'Invalid URL' }, 400);
        }
        if (
          targetParsed.protocol !== 'https:' ||
          isDisallowedPrivateHost(targetParsed.hostname) ||
          !isAllowedSourceProxyHost(targetParsed.hostname)
        ) {
          return jsonResponse(
            { ok: false, status: 403, text: '', error: 'Host not allowed' },
            403,
          );
        }
        const rateCheck = checkEdgeRateLimit(request, 'heavy');
        if (!rateCheck.allowed) {
          return jsonResponse({ ok: false, status: 429, text: '' }, 429);
        }
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 9000);
          try {
            const upstream = await fetch(targetParsed.toString(), {
              method: 'GET',
              redirect: 'follow',
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                Accept: 'application/json,text/html,application/xhtml+xml,*/*;q=0.8',
                'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
                Referer: `${targetParsed.origin}/`,
              },
              signal: ctrl.signal,
            });
            const finalUrl = upstream.url || targetParsed.toString();
            const text = (await upstream.text()).slice(0, 1_500_000);
            try {
              const finalOrigin = new URL(finalUrl).origin;
              if (finalOrigin && finalOrigin !== targetParsed.origin) {
                const matched = getSourcesRegistry().sources.find((s) =>
                  (s.origins || []).some((o) => {
                    try {
                      return new URL(o).hostname.replace(/^www\./, '') === targetParsed.hostname.replace(/^www\./, '');
                    } catch {
                      return false;
                    }
                  }),
                );
                if (matched) {
                  recordResolvedOriginRedirect(matched.id, targetParsed.origin, finalOrigin);
                }
              }
            } catch {}
            return jsonResponse(
              {
                ok: upstream.ok,
                status: upstream.status,
                url: finalUrl,
                text,
              },
              200,
              {
                'Cache-Control': 'public, max-age=120',
                'X-Source-Proxy': 'edge-worker',
              },
            );
          } finally {
            clearTimeout(timer);
          }
        } catch {
          return jsonResponse({ ok: false, status: 502, url: targetParsed.toString(), text: '' }, 502);
        }
      }

      // Edge Per-IP Sliding-Window Rate Limiter (protects Worker quotas, Gemini & Firestore)
      const rateTier = classifyEdgeRateTier(pathname, method);
      if (rateTier) {
        const rateCheck = checkEdgeRateLimit(request, rateTier);
        if (!rateCheck.allowed) {
          return jsonResponse(
            {
              success: false,
              rateLimited: true,
              message: 'تم تجاوز حد الطلبات المؤقت لحماية الخادم. يرجى المحاولة بعد قليل.',
            },
            429,
            { 'Retry-After': String(rateCheck.retryAfterSec) },
          );
        }
      }

      // Cloudflare CDN Edge Cache lookup for public GET catalog/details endpoints
      const edgeCacheTtl = getEdgeCatalogCacheTtl(pathname, method, url);
      const cfCache =
        edgeCacheTtl > 0 && typeof caches !== 'undefined' ? (caches as any).default : null;
      const cacheKeyReq =
        cfCache !== null ? new Request(buildCanonicalCacheKey(url), { method: 'GET' }) : null;
      if (cfCache && cacheKeyReq) {
        try {
          const cachedResp = await cfCache.match(cacheKeyReq);
          if (cachedResp) {
            const hitHeaders = new Headers(cachedResp.headers);
            hitHeaders.set('X-Edge-Cache', 'HIT');
            return new Response(cachedResp.body, {
              status: cachedResp.status,
              statusText: cachedResp.statusText,
              headers: hitHeaders,
            });
          }
        } catch {}
      }

      // Keep isolate sources registry hydrated from Firestore without blocking cold API requests.
      // Admin endpoints explicitly await fresh sync before mutating/reading config.
      const sourcesSyncPromise = syncSourcesRegistryFromFirestoreRest(
        env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
        env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
        { ttlMs: 5 * 60 * 1000, timeoutMs: 1600 },
      ).catch(() => null);
      if (ctx?.waitUntil) ctx.waitUntil(sourcesSyncPromise);
      else void sourcesSyncPromise;

      // Admin authentication & moderation action authorization run natively on Edge
      // even when BACKEND_API_URL is unset or cold-sleeping.
      if (
        pathname.startsWith('/api/admin/') ||
        pathname === '/api/queue/status' ||
        pathname === '/api/queue/add' ||
        pathname === '/api/queue/clear' ||
        pathname === '/api/queue/preload' ||
        pathname === '/api/cache/stats' ||
        pathname === '/api/cache/mode' ||
        pathname === '/api/cache/clear' ||
        pathname === '/api/scheduler/status' ||
        pathname === '/api/system/factory-reset' ||
        pathname === '/api/system/sources-health' ||
        pathname === '/api/system/sources-deep-test' ||
        pathname === '/api/system/sources-circuit/reset'
      ) {
        const edgeAdminResp = await handleEdgeAdminRoutes(request, pathname, env);
        if (edgeAdminResp) return edgeAdminResp;
      }

      if (pathname.startsWith('/api/push/')) {
        const edgePushResp = await handleEdgePushRoutes(request, url, env);
        if (edgePushResp) return edgePushResp;
      }

      const backendUrl = (env.BACKEND_API_URL || '').trim().replace(/\/+$/, '');
      if (backendUrl) {
        return proxyToBackend(request, url, backendUrl, env);
      }

      if (pathname === '/api/ai/diagnostics/health' && method === 'GET') {
        return jsonResponse({
          success: true,
          data: {
            aiConfigured: Boolean((env.GEMINI_API_KEY || '').trim()),
            model: 'gemini-3.5-flash-lite (with fallback)',
            runtime: 'cloudflare-workers',
            nodeVersion: 'edge',
          },
        });
      }

      if (pathname === '/api/ai/analyze-diagnostics' && method === 'POST') {
        return handleEdgeAnalyzeDiagnostics(request, env);
      }

      if (pathname === '/api/ai/anti-cheat' && method === 'GET') {
        return handleEdgeAntiCheat(url, env);
      }

      if (pathname === '/api/ai/anti-cheat/verify' && method === 'POST') {
        return handleEdgeAntiCheatVerify(request, env);
      }

      if (pathname === '/api/ai/anti-cheat/hint' && method === 'POST') {
        return handleEdgeAntiCheatHint(request, env);
      }

      if (pathname === '/api/quotes/bank' && method === 'GET') {
        return handleEdgeQuotesBank(env);
      }

      if (pathname === '/api/ai/chat' && method === 'POST') {
        return handleEdgeAiChat(request, env);
      }

      if (pathname.startsWith('/api/email/')) {
        const edgeEmailResp = await handleEdgeEmailRoutes(request, url, env);
        if (edgeEmailResp) return edgeEmailResp;
      }

      if (pathname === '/api/manga/image-proxy' && (method === 'GET' || method === 'HEAD')) {
        return handleEdgeMangaImageProxy(url);
      }

      if (pathname === '/api/media/upload' && method === 'POST') {
        return handleEdgeMediaUpload(request, env);
      }

      if (pathname === '/api/media/status' && method === 'GET') {
        return jsonResponse(
          {
            success: true,
            configured: Boolean(env.OTAKU_R2),
            maxBytes: 1_800_000,
            allowedTypes: ['image/webp', 'image/jpeg', 'image/png'],
          },
          200,
          { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' },
        );
      }

      if (pathname.startsWith('/api/media/') && (method === 'GET' || method === 'HEAD')) {
        return handleEdgeMediaGet(pathname, request, env);
      }

      const edgeAnimeResp = await handleEdgeAnimeRoutes(request, url, env);
      if (edgeAnimeResp) {
        const isHybridFallback = edgeAnimeResp.headers.get('X-Hybrid-Fallback') === '1';
        const skipEdgeCache =
          edgeAnimeResp.headers.get('X-Skip-Edge-Cache') === '1' ||
          String(edgeAnimeResp.headers.get('Cache-Control') || '').toLowerCase().includes('no-store');
        if (cfCache && cacheKeyReq && edgeCacheTtl > 0 && edgeAnimeResp.status === 200 && !isHybridFallback && !skipEdgeCache) {
          try {
            const respToServe = edgeAnimeResp;
            const cacheHeaders = new Headers(respToServe.headers);
            cacheHeaders.set(
              'Cache-Control',
              `public, max-age=${Math.min(60, edgeCacheTtl)}, s-maxage=${edgeCacheTtl}, stale-while-revalidate=${Math.min(600, edgeCacheTtl)}`,
            );
            const bodyClone = respToServe.clone();
            const cachePutPromise = cfCache.put(
              cacheKeyReq,
              new Response(bodyClone.body, {
                status: respToServe.status,
                statusText: respToServe.statusText,
                headers: cacheHeaders,
              }),
            );
            if (ctx?.waitUntil) ctx.waitUntil(cachePutPromise.catch(() => {}));
            else void cachePutPromise.catch(() => {});

            const finalHeaders = new Headers(respToServe.headers);
            finalHeaders.set('X-Edge-Cache', 'MISS');
            return new Response(respToServe.body, {
              status: respToServe.status,
              statusText: respToServe.statusText,
              headers: finalHeaders,
            });
          } catch {}
        }
        return edgeAnimeResp;
      }

      // Signal client hybrid engine cleanly (zero red error telemetry)
      return jsonResponse(
        {
          success: false,
          hybridFallback: true,
          runtime: 'cloudflare-workers',
        },
        200,
        { 'X-Hybrid-Fallback': '1' }
      );
    }

    // 4. Static SPA Assets fallback
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};

function detectSafeImageFormat(bytes: Uint8Array): { mime: 'image/webp' | 'image/jpeg' | 'image/png'; ext: 'webp' | 'jpg' | 'png' } | null {
  if (!bytes || bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

const MAX_R2_IMAGE_BYTES = 1_800_000; // 1.8MB hard ceiling after local compression
const R2_MAX_STORAGE_BYTES = 6 * 1024 * 1024 * 1024; // 6 GiB auto-prune ceiling (under 10 GB free tier)
const R2_CLEANUP_BATCH_LIMIT = 500;
const R2_LIST_MAX_PAGES = 50;

interface R2StorageAuditResult {
  ok: boolean;
  configured: boolean;
  totalBytes: number;
  remainingBytes: number;
  limitBytes: number;
  objectCount: number;
  remainingObjects: number;
  deletedCount: number;
  deletedBytes: number;
  truncatedScan: boolean;
  checkedAt: string;
  error: string | null;
}

async function enforceR2StorageCap(
  env: WorkerEnv,
  options?: { dryRun?: boolean; maxBytes?: number },
): Promise<R2StorageAuditResult> {
  const limitBytes = options?.maxBytes && options.maxBytes > 0 ? options.maxBytes : R2_MAX_STORAGE_BYTES;
  const checkedAt = new Date().toISOString();
  if (!env.OTAKU_R2) {
    return {
      ok: false,
      configured: false,
      totalBytes: 0,
      remainingBytes: 0,
      limitBytes,
      objectCount: 0,
      remainingObjects: 0,
      deletedCount: 0,
      deletedBytes: 0,
      truncatedScan: false,
      checkedAt,
      error: 'OTAKU_R2 is not bound',
    };
  }

  const objects: Array<{ key: string; size: number; uploadedMs: number }> = [];
  let cursor: string | undefined;
  let totalBytes = 0;
  let truncatedScan = false;

  try {
    for (let page = 0; page < R2_LIST_MAX_PAGES; page++) {
      const listing = await env.OTAKU_R2.list({
        prefix: 'community/',
        limit: 1000,
        ...(cursor ? { cursor } : {}),
      });
      for (const obj of listing.objects || []) {
        const size = Math.max(0, Number(obj.size || 0));
        const uploadedMs = obj.uploaded instanceof Date ? obj.uploaded.getTime() : Date.parse(String(obj.uploaded || '')) || 0;
        totalBytes += size;
        objects.push({ key: obj.key, size, uploadedMs });
      }
      if (!listing.truncated || !listing.cursor) break;
      if (page === R2_LIST_MAX_PAGES - 1) truncatedScan = true;
      cursor = listing.cursor;
    }

    let deletedCount = 0;
    let deletedBytes = 0;
    let remainingBytes = totalBytes;

    if (!options?.dryRun && totalBytes > limitBytes) {
      // Delete oldest images first until consumption is safely at or below 6 GiB
      objects.sort((a, b) => a.uploadedMs - b.uploadedMs);
      const keysToDelete: string[] = [];
      for (const item of objects) {
        if (remainingBytes <= limitBytes || keysToDelete.length >= R2_CLEANUP_BATCH_LIMIT) break;
        keysToDelete.push(item.key);
        remainingBytes -= item.size;
        deletedBytes += item.size;
      }

      if (keysToDelete.length > 0) {
        try {
          await env.OTAKU_R2.delete(keysToDelete);
        } catch {
          for (const key of keysToDelete) {
            await env.OTAKU_R2.delete(key).catch(() => null);
          }
        }
        deletedCount = keysToDelete.length;
      }
    }

    const result: R2StorageAuditResult = {
      ok: true,
      configured: true,
      totalBytes,
      remainingBytes: Math.max(0, remainingBytes),
      limitBytes,
      objectCount: objects.length,
      remainingObjects: Math.max(0, objects.length - deletedCount),
      deletedCount,
      deletedBytes,
      truncatedScan,
      checkedAt,
      error: null,
    };

    if (env.OTAKU_KV) {
      await env.OTAKU_KV.put('r2_storage_status', JSON.stringify(result), { expirationTtl: 86400 }).catch(() => null);
    }
    return result;
  } catch (err: any) {
    return {
      ok: false,
      configured: true,
      totalBytes,
      remainingBytes: totalBytes,
      limitBytes,
      objectCount: objects.length,
      remainingObjects: objects.length,
      deletedCount: 0,
      deletedBytes: 0,
      truncatedScan,
      checkedAt,
      error: err?.message || String(err),
    };
  }
}

async function handleEdgeMediaUpload(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.OTAKU_R2) {
    return jsonResponse(
      {
        success: false,
        code: 'R2_NOT_CONFIGURED',
        message: 'تخزين الصور (Cloudflare R2) غير مرتبط بعد في إعدادات النشر. يمكنك النشر الآن بدون صور أو إرفاق عمل أنمي/مانجا.',
      },
      503,
      { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' },
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = bearerMatch ? bearerMatch[1].trim() : '';
  if (!idToken) {
    return jsonResponse(
      { success: false, code: 'MISSING_AUTH_TOKEN', message: 'يرجى تسجيل الدخول لإرفاق صورة.' },
      401,
      { 'X-Skip-Edge-Cache': '1' },
    );
  }

  let decoded: { uid: string };
  try {
    decoded = await verifyEdgeFirebaseToken(idToken, env);
  } catch {
    return jsonResponse(
      { success: false, code: 'INVALID_AUTH_TOKEN', message: 'انتهت الجلسة، يرجى إعادة تسجيل الدخول.' },
      401,
      { 'X-Skip-Edge-Cache': '1' },
    );
  }

  const safeUid = String(decoded.uid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeUid) {
    return jsonResponse({ success: false, message: 'معرف مستخدم غير صالح.' }, 400);
  }

  let fileBytes: Uint8Array | null = null;
  let declaredMime = '';
  const ct = String(request.headers.get('content-type') || '').toLowerCase();

  try {
    if (ct.includes('multipart/form-data')) {
      const form = await request.formData();
      const entry = form.get('file') || form.get('image');
      if (!entry || typeof entry === 'string') {
        return jsonResponse({ success: false, message: 'لم يتم إرسال ملف صورة.' }, 400);
      }
      declaredMime = String(entry.type || '').toLowerCase();
      if (entry.size > MAX_R2_IMAGE_BYTES) {
        return jsonResponse(
          { success: false, message: 'حجم الصورة بعد الضغط ما زال أكبر من الحد المسموح (1.8 ميجابايت).' },
          413,
        );
      }
      fileBytes = new Uint8Array(await entry.arrayBuffer());
    } else if (ct.startsWith('image/')) {
      declaredMime = ct.split(';')[0].trim();
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_R2_IMAGE_BYTES) {
        return jsonResponse(
          { success: false, message: 'حجم الصورة يتجاوز الحد المسموح (1.8 ميجابايت).' },
          413,
        );
      }
      fileBytes = new Uint8Array(buf);
    } else {
      return jsonResponse(
        { success: false, code: 'UNSUPPORTED_TYPE', message: 'يُسمح فقط برفع الصور (WebP / JPEG / PNG).' },
        415,
      );
    }
  } catch {
    return jsonResponse({ success: false, message: 'تعذر قراءة ملف الصورة المرفوع.' }, 400);
  }

  if (!fileBytes || fileBytes.length < 16) {
    return jsonResponse({ success: false, message: 'ملف الصورة فارغ أو تالف.' }, 400);
  }

  if (declaredMime && !['image/webp', 'image/jpeg', 'image/jpg', 'image/png'].includes(declaredMime)) {
    return jsonResponse(
      { success: false, code: 'IMAGE_ONLY', message: 'يُسمح فقط بإرفاق صور (JPEG / PNG / WebP).' },
      415,
    );
  }

  const detected = detectSafeImageFormat(fileBytes);
  if (!detected) {
    return jsonResponse(
      { success: false, code: 'INVALID_IMAGE_BYTES', message: 'الملف المرفوع ليس صورة صالحة (JPEG / PNG / WebP فقط).' },
      415,
    );
  }

  const randPart = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const key = `community/${safeUid}/${Date.now()}-${randPart}.${detected.ext}`;

  await env.OTAKU_R2.put(key, fileBytes, {
    httpMetadata: {
      contentType: detected.mime,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: {
      uid: safeUid,
      uploadedAt: String(Date.now()),
    },
  });

  return jsonResponse(
    {
      success: true,
      key,
      url: `/api/media/${key}`,
      mimeType: detected.mime,
      sizeBytes: fileBytes.length,
    },
    201,
    { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' },
  );
}

async function handleEdgeMediaGet(pathname: string, request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.OTAKU_R2) {
    return new Response('Media storage not configured', { status: 503, headers: EDGE_CORS_HEADERS });
  }
  let rawKey = '';
  try {
    rawKey = decodeURIComponent(pathname.slice('/api/media/'.length)).replace(/^\/+/, '');
  } catch {
    return new Response('Invalid media key', { status: 400, headers: EDGE_CORS_HEADERS });
  }
  // Strict allowlist: only community/<uid>/<timestamp>-<hex>.(webp|jpg|png)
  if (!/^community\/[a-zA-Z0-9_-]{1,64}\/\d{10,16}-[a-f0-9]{8,24}\.(?:webp|jpg|png)$/i.test(rawKey)) {
    return new Response('Invalid media key', { status: 400, headers: EDGE_CORS_HEADERS });
  }
  const obj = await env.OTAKU_R2.get(rawKey);
  if (!obj) {
    return new Response('Not found', { status: 404, headers: EDGE_CORS_HEADERS });
  }
  const ifNoneMatch = request.headers.get('if-none-match');
  if (obj.httpEtag && ifNoneMatch && ifNoneMatch === obj.httpEtag) {
    return new Response(null, { status: 304, headers: { ...EDGE_CORS_HEADERS, ETag: obj.httpEtag } });
  }
  const headers = new Headers(EDGE_CORS_HEADERS);
  headers.set('Content-Type', obj.httpMetadata?.contentType || (rawKey.endsWith('.png') ? 'image/png' : rawKey.endsWith('.jpg') ? 'image/jpeg' : 'image/webp'));
  headers.set('Cache-Control', obj.httpMetadata?.cacheControl || 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (obj.httpEtag) headers.set('ETag', obj.httpEtag);
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
}
