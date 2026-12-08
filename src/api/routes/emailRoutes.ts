import { Router, Request, Response } from 'express';
import {
  getFirebaseAdminApp,
  requireServerAdminAuth,
  verifyFirebaseIdToken,
} from '../adminAuth';
import { handleAsync } from '../helpers/shared';
import {
  getEmailServiceStatus,
  hasFirebaseAdminCredentials,
  isValidEmailFormat,
  maskEmailAddress,
  resolvePublicAppUrl,
  sendAppEmail,
} from '../../services/emailService';
import {
  buildAdminCustomEmailTemplate,
  buildPasswordResetEmailTemplate,
  buildSecurityAlertEmailTemplate,
  buildVerificationEmailTemplate,
  buildWelcomeEmailTemplate,
  sanitizeHeaderText,
} from '../../services/emailTemplates';

const router = Router();

// In-memory rate limits & welcome idempotency guard
const welcomeSentUids = new Set<string>();
const userActionTimestamps = new Map<string, number[]>();
const resetEmailTimestamps = new Map<string, number[]>();
const resetIpTimestamps = new Map<string, number[]>();

function checkBucketLimit(
  store: Map<string, number[]>,
  key: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const list = (store.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxRequests) {
    store.set(key, list);
    return false;
  }
  list.push(now);
  store.set(key, list);

  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      if (v.every((ts) => now - ts >= windowMs)) {
        store.delete(k);
      }
    }
  }
  return true;
}

function extractBearerToken(req: Request): string {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function getRequestOriginHint(req: Request): string {
  const origin = String(req.headers.origin || '').trim();
  if (origin) return origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

function isSyntheticGuestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.endsWith('@animemod.app') && lower.startsWith('otaku_');
}

/**
 * GET /api/email/status
 * Returns non-secret server mail configuration status for Staff / Admin Dashboard.
 */
router.get(
  '/status',
  requireServerAdminAuth('moderator', 'access_dashboard'),
  handleAsync(async (req: Request, res: Response) => {
    const status = getEmailServiceStatus();
    const isAdminOrOwner =
      req.adminAuth?.role === 'owner' || req.adminAuth?.role === 'admin';
    res.json({
      success: true,
      data: {
        ...status,
        senderEmail: isAdminOrOwner ? String(process.env.GMAIL_USER || '').trim() : status.maskedSenderEmail,
      },
    });
  }),
);

/**
 * POST /api/email/welcome
 * Sends a branded Arabic welcome email to the signed-in user's verified token email.
 */
router.post(
  '/welcome',
  handleAsync(async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'مطلوب رمز مصادقة صالح.' });
    }

    let decoded: { uid: string; email?: string };
    try {
      decoded = await verifyFirebaseIdToken(token);
    } catch {
      return res.status(401).json({ success: false, message: 'جلسة المصادقة غير صالحة.' });
    }

    const userEmail = String(decoded.email || '').trim();
    if (!userEmail || !isValidEmailFormat(userEmail) || isSyntheticGuestEmail(userEmail)) {
      return res.json({
        success: false,
        skipped: true,
        reason: 'NO_ELIGIBLE_EMAIL',
      });
    }

    if (welcomeSentUids.has(decoded.uid)) {
      return res.json({
        success: true,
        alreadySent: true,
      });
    }

    const status = getEmailServiceStatus();
    if (!status.configured) {
      return res.json({
        success: false,
        configured: false,
        skipped: true,
      });
    }

    if (!checkBucketLimit(userActionTimestamps, `welcome:${decoded.uid}`, 2, 10 * 60_000)) {
      return res.json({ success: true, alreadySent: true });
    }

    const displayName = sanitizeHeaderText(req.body?.displayName, 80);
    const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));
    const payload = buildWelcomeEmailTemplate({ displayName, appUrl });
    const result = await sendAppEmail({
      to: userEmail,
      payload,
    });

    if (result.success) {
      welcomeSentUids.add(decoded.uid);
      if (welcomeSentUids.size > 10_000) {
        welcomeSentUids.clear();
      }
    }

    return res.json({
      success: result.success,
      configured: result.configured,
      transport: result.transport,
      ...(result.error ? { message: result.error } : {}),
    });
  }),
);

/**
 * POST /api/email/verification
 * Generates an official Firebase email verification link (when Admin SDK credentials exist)
 * and delivers it in a custom Arabic email via the app's dedicated Gmail account.
 * Cleanly instructs client fallback to Firebase Client SDK when Admin SDK / Gmail is unconfigured.
 */
router.post(
  '/verification',
  handleAsync(async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'مطلوب رمز مصادقة صالح.' });
    }

    let decoded: { uid: string; email?: string; email_verified?: boolean };
    try {
      decoded = await verifyFirebaseIdToken(token);
    } catch {
      return res.status(401).json({ success: false, message: 'جلسة المصادقة غير صالحة.' });
    }

    if (decoded.email_verified) {
      return res.json({
        success: true,
        alreadyVerified: true,
        message: 'بريدك الإلكتروني مؤكد ومفعّل بالفعل!',
      });
    }

    const userEmail = String(decoded.email || '').trim();
    if (!userEmail || !isValidEmailFormat(userEmail) || isSyntheticGuestEmail(userEmail)) {
      return res.status(400).json({
        success: false,
        message: 'لا يوجد بريد إلكتروني حقيقي مرتبط بهذا الحساب.',
      });
    }

    const status = getEmailServiceStatus();
    if (!status.configured || !hasFirebaseAdminCredentials()) {
      return res.json({
        success: false,
        sentViaCustomGmail: false,
        fallbackToFirebaseClientSdk: true,
        configured: status.configured,
      });
    }

    if (!checkBucketLimit(userActionTimestamps, `verify:${decoded.uid}`, 3, 10 * 60_000)) {
      return res.status(429).json({
        success: false,
        sentViaCustomGmail: false,
        fallbackToFirebaseClientSdk: false,
        message: 'تم إرسال عدة طلبات مؤخراً، يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }

    try {
      const [adminApp, { getAuth: getAdminAuth }] = await Promise.all([
        getFirebaseAdminApp(),
        import('firebase-admin/auth'),
      ]);
      const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));
      const verificationLink = await getAdminAuth(adminApp).generateEmailVerificationLink(
        userEmail,
        { url: appUrl },
      );

      const displayName = sanitizeHeaderText(req.body?.displayName, 80);
      const payload = buildVerificationEmailTemplate({
        displayName,
        actionUrl: verificationLink,
        appUrl,
      });

      const sendRes = await sendAppEmail({
        to: userEmail,
        payload,
      });

      if (!sendRes.success) {
        return res.json({
          success: false,
          sentViaCustomGmail: false,
          fallbackToFirebaseClientSdk: true,
        });
      }

      return res.json({
        success: true,
        sentViaCustomGmail: true,
        fallbackToFirebaseClientSdk: false,
        message: `تم إرسال رابط التأكيد عبر البريد الرسمي للتطبيق إلى (${maskEmailAddress(userEmail)}).`,
      });
    } catch (err: any) {
      console.warn('[EmailRoutes] Custom verification link fallback:', err?.code || err?.message);
      return res.json({
        success: false,
        sentViaCustomGmail: false,
        fallbackToFirebaseClientSdk: true,
      });
    }
  }),
);

/**
 * POST /api/email/password-reset
 * Sends a branded password reset email from the app's dedicated Gmail when Admin SDK + Gmail are configured;
 * otherwise cleanly signals client fallback to Firebase Auth sendPasswordResetEmail.
 */
router.post(
  '/password-reset',
  handleAsync(async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmailFormat(email) || isSyntheticGuestEmail(email)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EMAIL',
        fallbackToFirebaseClientSdk: false,
        message: 'صيغة البريد الإلكتروني غير صحيحة.',
      });
    }

    const clientIp = String(req.ip || req.headers['x-forwarded-for'] || 'unknown')
      .split(',')[0]
      .trim();

    if (
      !checkBucketLimit(resetIpTimestamps, clientIp, 10, 10 * 60_000) ||
      !checkBucketLimit(resetEmailTimestamps, email, 3, 10 * 60_000)
    ) {
      return res.status(429).json({
        success: false,
        code: 'TOO_MANY_REQUESTS',
        fallbackToFirebaseClientSdk: false,
        message: 'تم إرسال عدة طلبات استعادة مؤخراً. يرجى الانتظار قليلاً قبل المحاولة مجدداً.',
      });
    }

    const status = getEmailServiceStatus();
    if (!status.configured || !hasFirebaseAdminCredentials()) {
      return res.json({
        success: false,
        sentViaCustomGmail: false,
        fallbackToFirebaseClientSdk: true,
        configured: status.configured,
      });
    }

    try {
      const [adminApp, { getAuth: getAdminAuth }] = await Promise.all([
        getFirebaseAdminApp(),
        import('firebase-admin/auth'),
      ]);
      const adminAuth = getAdminAuth(adminApp);
      const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));

      let userDisplayName = '';
      try {
        const userRecord = await adminAuth.getUserByEmail(email);
        userDisplayName = sanitizeHeaderText(userRecord.displayName, 80);
      } catch (lookupErr: any) {
        if (lookupErr?.code === 'auth/user-not-found') {
          return res.status(404).json({
            success: false,
            code: 'auth/user-not-found',
            fallbackToFirebaseClientSdk: false,
            message: 'لا يوجد حساب مسجل بهذا البريد الإلكتروني.',
          });
        }
        throw lookupErr;
      }

      const resetLink = await adminAuth.generatePasswordResetLink(email, { url: appUrl });
      const payload = buildPasswordResetEmailTemplate({
        displayName: userDisplayName,
        actionUrl: resetLink,
        appUrl,
      });

      const sendRes = await sendAppEmail({
        to: email,
        payload,
      });

      if (!sendRes.success) {
        return res.json({
          success: false,
          sentViaCustomGmail: false,
          fallbackToFirebaseClientSdk: true,
        });
      }

      return res.json({
        success: true,
        sentViaCustomGmail: true,
        fallbackToFirebaseClientSdk: false,
        message: 'تم إرسال رابط استعادة كلمة المرور من البريد الرسمي للتطبيق بنجاح!',
      });
    } catch (err: any) {
      console.warn('[EmailRoutes] Custom password reset fallback:', err?.code || err?.message);
      return res.json({
        success: false,
        sentViaCustomGmail: false,
        fallbackToFirebaseClientSdk: true,
      });
    }
  }),
);

/**
 * POST /api/email/security-alert
 * Sends a security confirmation email after password/email update for the signed-in user.
 */
router.post(
  '/security-alert',
  handleAsync(async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'مطلوب رمز مصادقة صالح.' });
    }

    let decoded: { uid: string; email?: string };
    try {
      decoded = await verifyFirebaseIdToken(token);
    } catch {
      return res.status(401).json({ success: false, message: 'جلسة المصادقة غير صالحة.' });
    }

    const userEmail = String(decoded.email || '').trim();
    if (!userEmail || !isValidEmailFormat(userEmail) || isSyntheticGuestEmail(userEmail)) {
      return res.json({ success: false, skipped: true });
    }

    const status = getEmailServiceStatus();
    if (!status.configured) {
      return res.json({ success: false, configured: false, skipped: true });
    }

    if (!checkBucketLimit(userActionTimestamps, `sec:${decoded.uid}`, 5, 10 * 60_000)) {
      return res.json({ success: false, skipped: true });
    }

    const eventType =
      req.body?.event === 'email_changed' ? 'email_changed' : 'password_changed';
    const displayName = sanitizeHeaderText(req.body?.displayName, 80);
    const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));
    const payload = buildSecurityAlertEmailTemplate({
      displayName,
      event: eventType,
      appUrl,
    });

    const result = await sendAppEmail({
      to: userEmail,
      payload,
    });

    return res.json({
      success: result.success,
      configured: result.configured,
      transport: result.transport,
    });
  }),
);

/**
 * POST /api/email/test
 * Admin/Owner-only diagnostic test email to verify dedicated Gmail SMTP configuration.
 */
router.post(
  '/test',
  requireServerAdminAuth('admin', 'manage_settings'),
  handleAsync(async (req: Request, res: Response) => {
    const adminCtx = req.adminAuth!;
    const requestedRecipient = String(req.body?.to || '').trim();
    const targetEmail = requestedRecipient || adminCtx.email;

    if (!isValidEmailFormat(targetEmail)) {
      return res.status(400).json({
        success: false,
        message: 'يرجى تحديد بريد إلكتروني صحيح لإرسال الرسالة التجريبية.',
      });
    }

    const status = getEmailServiceStatus();
    if (!status.configured) {
      return res.status(400).json({
        success: false,
        configured: false,
        message:
          'لم يتم ضبط GMAIL_USER و GMAIL_APP_PASSWORD في متغيرات بيئة الخادم (.env / Secrets) بعد.',
      });
    }

    const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));
    const payload = buildAdminCustomEmailTemplate({
      subject: 'رسالة اختبار ناجحة — بريد اوتاكو MOD المخصص',
      title: 'تم ربط البريد الإلكتروني للتطبيق بنجاح!',
      body: [
        'هذه رسالة اختبار رسمية تؤكد أن حساب Gmail المخصص لتطبيق اوتاكو MOD يعمل بنجاح.',
        `طريقة الإرسال النشطة: ${status.transport === 'gmail_smtp' ? 'Gmail SMTP الآمن' : 'Email Webhook'}`,
        status.supportsCustomAuthLinks
          ? 'روابط التحقق واستعادة كلمة المرور المخصصة عبر Firebase Admin مفعّلة بالكامل.'
          : 'ملاحظة: لإرسال رسائل التحقق واستعادة كلمة المرور بتصميم التطبيق المخصص مباشرة، تأكد أيضاً من إضافة متغيرات FIREBASE_SERVICE_ACCOUNT في الخادم أو ضبط SMTP Settings في Firebase Console.',
      ].join('\n'),
      recipientName: adminCtx.email.split('@')[0],
      categoryLabel: 'اختبار البريد',
      appUrl,
    });

    const sendRes = await sendAppEmail({
      to: targetEmail,
      payload,
    });

    if (!sendRes.success) {
      return res.status(502).json({
        success: false,
        configured: sendRes.configured,
        transport: sendRes.transport,
        message: sendRes.error || 'تعذر إرسال رسالة الاختبار.',
      });
    }

    return res.json({
      success: true,
      configured: true,
      transport: sendRes.transport,
      messageId: sendRes.messageId,
      message: `تم إرسال رسالة الاختبار بنجاح إلى (${targetEmail})!`,
    });
  }),
);

/**
 * POST /api/email/admin-send
 * Admin/Owner-only endpoint for sending custom transactional/announcement emails via the app's Gmail.
 */
router.post(
  '/admin-send',
  requireServerAdminAuth('admin', 'send_broadcast'),
  handleAsync(async (req: Request, res: Response) => {
    const to = String(req.body?.to || '').trim();
    const subject = sanitizeHeaderText(req.body?.subject, 180);
    const title = sanitizeHeaderText(req.body?.title || subject, 180);
    const bodyText = String(req.body?.body || '').trim().slice(0, 4000);
    const recipientName = sanitizeHeaderText(req.body?.recipientName, 80);
    const categoryLabel = sanitizeHeaderText(req.body?.categoryLabel || 'رسالة من الإدارة', 40);
    const ctaLabel = sanitizeHeaderText(req.body?.ctaLabel, 60);
    const ctaUrl = String(req.body?.ctaUrl || '').trim().slice(0, 500);
    const imageUrl = String(req.body?.imageUrl || '').trim().slice(0, 1000);

    if (!isValidEmailFormat(to)) {
      return res.status(400).json({
        success: false,
        message: 'عنوان البريد الإلكتروني للمستلم غير صالح.',
      });
    }

    if (!subject || !bodyText) {
      return res.status(400).json({
        success: false,
        message: 'موضوع الرسالة ومحتواها مطلوبان.',
      });
    }

    const status = getEmailServiceStatus();
    if (!status.configured) {
      return res.status(400).json({
        success: false,
        configured: false,
        message:
          'خدمة Gmail غير مهيأة على الخادم بعد. أضف GMAIL_USER و GMAIL_APP_PASSWORD في إعدادات الخادم.',
      });
    }

    const appUrl = resolvePublicAppUrl(getRequestOriginHint(req));
    const payload = buildAdminCustomEmailTemplate({
      subject,
      title,
      body: bodyText,
      recipientName,
      categoryLabel,
      ctaLabel: ctaLabel || undefined,
      ctaUrl: ctaUrl || undefined,
      imageUrl: imageUrl || undefined,
      appUrl,
    });

    const sendRes = await sendAppEmail({
      to,
      payload,
    });

    if (!sendRes.success) {
      return res.status(502).json({
        success: false,
        message: sendRes.error || 'فشل إرسال الرسالة البريدية.',
      });
    }

    return res.json({
      success: true,
      messageId: sendRes.messageId,
      message: `تم إرسال الرسالة البريدية بنجاح إلى (${to}).`,
    });
  }),
);

export default router;
