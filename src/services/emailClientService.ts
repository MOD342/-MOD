import type { User } from 'firebase/auth';
import { auth } from '../firebase';
import { resolveApiUrl } from '../utils/apiUrl';

const WELCOME_SENT_PREFIX = 'otaku_welcome_email_sent_v1_';

export interface EmailServiceStatusResponse {
  configured: boolean;
  transport: 'gmail_smtp' | 'webhook' | 'none';
  maskedSenderEmail?: string;
  senderEmail?: string;
  senderName?: string;
  supportsCustomAuthLinks?: boolean;
}

function isSyntheticGuestEmail(email?: string | null): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return clean.startsWith('otaku_') && clean.endsWith('@animemod.app');
}

function wasWelcomeTriggeredLocally(uid: string): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(`${WELCOME_SENT_PREFIX}${uid}`) === '1';
    }
  } catch {}
  return false;
}

function markWelcomeTriggeredLocally(uid: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${WELCOME_SENT_PREFIX}${uid}`, '1');
    }
  } catch {}
}

async function postEmailApi(
  path: string,
  body: Record<string, any>,
  idToken?: string | null,
): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(resolveApiUrl(path), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return await resp.json().catch(() => null);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export const emailClientService = {
  async triggerWelcomeEmail(firebaseUser: User | null, displayNameOverride?: string): Promise<void> {
    if (!firebaseUser || !firebaseUser.email || isSyntheticGuestEmail(firebaseUser.email)) {
      return;
    }
    if (wasWelcomeTriggeredLocally(firebaseUser.uid)) {
      return;
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      if (!idToken) return;
      const res = await postEmailApi(
        '/api/email/welcome',
        {
          displayName:
            displayNameOverride ||
            firebaseUser.displayName ||
            firebaseUser.email.split('@')[0] ||
            'صديقنا الأوتاكو',
        },
        idToken,
      );
      if (res?.success || res?.alreadySent) {
        markWelcomeTriggeredLocally(firebaseUser.uid);
      }
    } catch {
      // Non-blocking background welcome email
    }
  },

  async sendCustomVerificationEmail(
    firebaseUser: User,
  ): Promise<{ sentViaCustomGmail: boolean; alreadyVerified?: boolean; message?: string }> {
    if (!firebaseUser || !firebaseUser.email || isSyntheticGuestEmail(firebaseUser.email)) {
      return { sentViaCustomGmail: false };
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await postEmailApi(
        '/api/email/verification',
        { displayName: firebaseUser.displayName || '' },
        idToken,
      );
      if (res?.alreadyVerified) {
        return {
          sentViaCustomGmail: true,
          alreadyVerified: true,
          message: res.message || 'بريدك الإلكتروني مؤكد ومفعّل بالفعل!',
        };
      }
      if (res?.success && res?.sentViaCustomGmail) {
        return {
          sentViaCustomGmail: true,
          message: res.message,
        };
      }
      if (res?.fallbackToFirebaseClientSdk === false && res?.message) {
        return {
          sentViaCustomGmail: false,
          message: res.message,
        };
      }
    } catch {
      // Fallback seamlessly to Firebase Client SDK
    }
    return { sentViaCustomGmail: false };
  },

  async sendCustomPasswordReset(
    email: string,
  ): Promise<{
    sentViaCustomGmail: boolean;
    shouldFallbackToFirebaseSdk: boolean;
    code?: string;
    message?: string;
  }> {
    const clean = email.trim();
    if (!clean || isSyntheticGuestEmail(clean)) {
      return { sentViaCustomGmail: false, shouldFallbackToFirebaseSdk: true };
    }
    const res = await postEmailApi('/api/email/password-reset', { email: clean });
    if (!res) {
      return { sentViaCustomGmail: false, shouldFallbackToFirebaseSdk: true };
    }
    if (res.success && res.sentViaCustomGmail) {
      return {
        sentViaCustomGmail: true,
        shouldFallbackToFirebaseSdk: false,
        message: res.message,
      };
    }
    if (res.fallbackToFirebaseClientSdk === false) {
      return {
        sentViaCustomGmail: false,
        shouldFallbackToFirebaseSdk: false,
        code: res.code,
        message: res.message,
      };
    }
    return { sentViaCustomGmail: false, shouldFallbackToFirebaseSdk: true };
  },

  async triggerSecurityAlert(
    firebaseUser: User | null,
    event: 'password_changed' | 'email_changed',
  ): Promise<void> {
    if (!firebaseUser || !firebaseUser.email || isSyntheticGuestEmail(firebaseUser.email)) {
      return;
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      if (!idToken) return;
      await postEmailApi(
        '/api/email/security-alert',
        {
          event,
          displayName: firebaseUser.displayName || '',
        },
        idToken,
      );
    } catch {
      // Non-blocking background alert
    }
  },

  async getAdminEmailStatus(): Promise<EmailServiceStatusResponse | null> {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;
    try {
      const idToken = await currentUser.getIdToken();
      const resp = await fetch(resolveApiUrl('/api/email/status'), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const json = await resp.json().catch(() => null);
      return json?.success ? (json.data as EmailServiceStatusResponse) : null;
    } catch {
      return null;
    }
  },

  async sendAdminTestEmail(to?: string): Promise<{ success: boolean; message: string }> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return { success: false, message: 'يجب تسجيل الدخول كمدير أولاً.' };
    }
    try {
      const idToken = await currentUser.getIdToken();
      const resp = await fetch(resolveApiUrl('/api/email/test'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(to ? { to: to.trim() } : {}),
      });
      const json = await resp.json().catch(() => null);
      return {
        success: Boolean(resp.ok && json?.success),
        message: json?.message || (resp.ok ? 'تم إرسال رسالة الاختبار.' : 'تعذر إرسال رسالة الاختبار.'),
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'تعذر الاتصال بخادم البريد.',
      };
    }
  },

  async sendAdminCustomEmail(params: {
    to: string;
    subject: string;
    title?: string;
    body: string;
    recipientName?: string;
    categoryLabel?: string;
    ctaLabel?: string;
    ctaUrl?: string;
    imageUrl?: string;
  }): Promise<{ success: boolean; message: string }> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return { success: false, message: 'يجب تسجيل الدخول كمدير أولاً.' };
    }
    try {
      const idToken = await currentUser.getIdToken();
      const resp = await fetch(resolveApiUrl('/api/email/admin-send'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(params),
      });
      const json = await resp.json().catch(() => null);
      return {
        success: Boolean(resp.ok && json?.success),
        message: json?.message || (resp.ok ? 'تم إرسال الرسالة بنجاح.' : 'فشل إرسال الرسالة البريدية.'),
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'تعذر الاتصال بخادم البريد.',
      };
    }
  },
};
