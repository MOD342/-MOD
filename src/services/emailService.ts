import fs from 'node:fs';
import path from 'node:path';
import nodemailer, { Transporter } from 'nodemailer';
import { fetchWithSafeRedirects, isSafePublicHttpUrl } from '../api/helpers/urlSafety';
import {
  INLINE_APP_ICON_CID,
  INLINE_BANNER_IMAGE_CID,
  normalizeSafeHttpLink,
  resolveEmailAppIconUrl,
  sanitizeHeaderText,
  type RenderedEmailPayload,
} from './emailTemplates';

export type EmailTransportKind = 'gmail_smtp' | 'webhook' | 'none';

export interface EmailServiceStatus {
  configured: boolean;
  transport: EmailTransportKind;
  maskedSenderEmail: string;
  senderName: string;
  supportsCustomAuthLinks: boolean;
}

export interface SendEmailResult {
  success: boolean;
  configured: boolean;
  transport: EmailTransportKind;
  messageId?: string;
  error?: string;
}

let cachedTransporter: Transporter | null = null;
let cachedTransporterSignature = '';

function resolveLocalAppIconPath(): string | null {
  const candidates = [
    path.join(process.cwd(), 'public', 'app_icon.png'),
    path.join(process.cwd(), 'src', 'assets', 'images', 'app_icon.png'),
    path.join(process.cwd(), 'dist', 'app_icon.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return null;
}

function getGmailUser(): string {
  return String(process.env.GMAIL_USER || '').trim();
}

function getGmailAppPassword(): string {
  return String(process.env.GMAIL_APP_PASSWORD || '')
    .replace(/\s+/g, '')
    .trim();
}

function getSenderDisplayName(): string {
  return sanitizeHeaderText(process.env.GMAIL_SENDER_NAME || 'اوتاكو MOD', 80) || 'اوتاكو MOD';
}

function getWebhookConfig(): { url: string; secret: string } {
  const rawUrl = String(
    process.env.EMAIL_WEBHOOK_URL || process.env.GMAIL_APPS_SCRIPT_URL || '',
  ).trim();
  const safeUrl = rawUrl && isSafePublicHttpUrl(rawUrl) ? rawUrl : '';
  const secret = String(process.env.EMAIL_WEBHOOK_SECRET || '').trim();
  return { url: safeUrl, secret };
}

export function hasFirebaseAdminCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT ||
      (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY),
  );
}

export function maskEmailAddress(email: string): string {
  const clean = String(email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function isValidEmailFormat(raw: unknown): boolean {
  const clean = String(raw ?? '').trim();
  if (!clean || clean.length > 254 || /[\r\n\x00-\x1f\x7f]/.test(clean)) {
    return false;
  }
  return /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(clean);
}

const DEFAULT_PUBLIC_PROD_URL = 'https://mod.z-mod342.workers.dev';

function isPubliclyFetchableEmailOrigin(rawUrl: string): boolean {
  if (!rawUrl || !isSafePublicHttpUrl(rawUrl)) return false;
  const lower = rawUrl.trim().toLowerCase();
  if (
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('0.0.0.0') ||
    lower.includes('[::1]') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-') ||
    lower.includes('.run.app') ||
    lower.includes('your-public-deployed') ||
    lower.includes('example.com') ||
    lower.includes('your-domain')
  ) {
    return false;
  }
  return true;
}

export function resolvePublicAppUrl(originHint?: string): string {
  const configured = String(process.env.PUBLIC_APP_URL || '').trim();
  if (configured && isPubliclyFetchableEmailOrigin(configured)) {
    return normalizeSafeHttpLink(configured, DEFAULT_PUBLIC_PROD_URL);
  }
  if (originHint && isPubliclyFetchableEmailOrigin(originHint)) {
    return normalizeSafeHttpLink(originHint, DEFAULT_PUBLIC_PROD_URL);
  }
  return DEFAULT_PUBLIC_PROD_URL;
}

export function getEmailServiceStatus(): EmailServiceStatus {
  const gmailUser = getGmailUser();
  const gmailPass = getGmailAppPassword();
  const webhook = getWebhookConfig();

  let transport: EmailTransportKind = 'none';
  if (gmailUser && gmailPass) {
    transport = 'gmail_smtp';
  } else if (webhook.url) {
    transport = 'webhook';
  }

  return {
    configured: transport !== 'none',
    transport,
    maskedSenderEmail: gmailUser ? maskEmailAddress(gmailUser) : '',
    senderName: getSenderDisplayName(),
    supportsCustomAuthLinks: transport !== 'none' && hasFirebaseAdminCredentials(),
  };
}

function getGmailTransporter(): Transporter | null {
  const user = getGmailUser();
  const pass = getGmailAppPassword();
  if (!user || !pass) return null;

  const signature = `${user}:${pass.length}:${pass.slice(0, 2)}`;
  if (cachedTransporter && cachedTransporterSignature === signature) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user,
      pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  cachedTransporterSignature = signature;
  return cachedTransporter;
}

export async function sendAppEmail(params: {
  to: string;
  payload: RenderedEmailPayload;
  replyTo?: string;
}): Promise<SendEmailResult> {
  const recipient = String(params.to || '').trim();
  if (!isValidEmailFormat(recipient)) {
    return {
      success: false,
      configured: getEmailServiceStatus().configured,
      transport: getEmailServiceStatus().transport,
      error: 'عنوان البريد الإلكتروني للمستلم غير صالح.',
    };
  }

  const subject = sanitizeHeaderText(params.payload.subject, 200);
  const senderName = getSenderDisplayName();
  const gmailUser = getGmailUser();
  const transporter = getGmailTransporter();

  // 1. Primary: Dedicated Gmail SMTP via Nodemailer (with inline app_icon.png attachment)
  if (transporter && gmailUser) {
    try {
      const replyTo =
        params.replyTo && isValidEmailFormat(params.replyTo) ? params.replyTo.trim() : undefined;

      const iconPath = resolveLocalAppIconPath();
      let finalHtml = params.payload.html;
      const attachments: Array<{
        filename: string;
        path?: string;
        content?: Buffer;
        contentType?: string;
        cid: string;
        contentDisposition: 'inline';
      }> = [];

      if (iconPath) {
        finalHtml = finalHtml.replace(
          /https?:\/\/[^"'\s]+\/app_icon\.png(?:\?[^"'\s]*)?/g,
          `cid:${INLINE_APP_ICON_CID}`,
        );
        attachments.push({
          filename: 'otakumod-icon.png',
          path: iconPath,
          contentType: 'image/png',
          cid: INLINE_APP_ICON_CID,
          contentDisposition: 'inline',
        });
      }

      if (params.payload.imageUrl && isSafePublicHttpUrl(params.payload.imageUrl)) {
        try {
          const imgRes = await fetchWithSafeRedirects(params.payload.imageUrl, {
            headers: {
              Accept: 'image/*,*/*;q=0.8',
              'User-Agent': 'Mozilla/5.0 (compatible; OtakuMOD-Mailer/1.0)',
            },
            signal: AbortSignal.timeout(6_000),
          });
          if (imgRes.ok) {
            const ct = String(imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
            if (ct.startsWith('image/')) {
              const buf = Buffer.from(await imgRes.arrayBuffer());
              if (buf.byteLength > 0 && buf.byteLength <= 4 * 1024 * 1024) {
                const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
                finalHtml = finalHtml.split(params.payload.imageUrl).join(`cid:${INLINE_BANNER_IMAGE_CID}`);
                attachments.push({
                  filename: `otakumod-banner.${ext}`,
                  content: buf,
                  contentType: ct,
                  cid: INLINE_BANNER_IMAGE_CID,
                  contentDisposition: 'inline',
                });
              }
            }
          }
        } catch {
          // Keep original public/proxied HTTPS URL in HTML as fallback
        }
      }

      const info = await transporter.sendMail({
        from: `"${senderName.replace(/"/g, '')}" <${gmailUser}>`,
        to: recipient,
        subject,
        html: finalHtml,
        text: params.payload.text,
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(replyTo ? { replyTo } : {}),
      });

      return {
        success: true,
        configured: true,
        transport: 'gmail_smtp',
        messageId: info.messageId,
      };
    } catch (err: any) {
      console.warn('[EmailService] Gmail SMTP send failed:', err?.message || err);
      return {
        success: false,
        configured: true,
        transport: 'gmail_smtp',
        error: err?.message || 'فشل إرسال البريد عبر Gmail SMTP.',
      };
    }
  }

  // 2. Optional Fallback: HTTPS Email Webhook / Google Apps Script Bridge
  const webhook = getWebhookConfig();
  if (webhook.url) {
    try {
      const publicBase = resolvePublicAppUrl();
      const iconUrl = params.payload.iconUrl || resolveEmailAppIconUrl(publicBase, false);
      const imageUrl = params.payload.imageUrl || '';
      const resp = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhook.secret ? { Authorization: `Bearer ${webhook.secret}` } : {}),
        },
        body: JSON.stringify({
          to: recipient,
          subject,
          html: params.payload.html,
          text: params.payload.text,
          senderName,
          iconUrl,
          ...(imageUrl ? { imageUrl } : {}),
          ...(webhook.secret ? { secret: webhook.secret } : {}),
        }),
        signal: AbortSignal.timeout(12_000),
      });

      if (!resp.ok) {
        return {
          success: false,
          configured: true,
          transport: 'webhook',
          error: `Webhook HTTP ${resp.status}`,
        };
      }

      return {
        success: true,
        configured: true,
        transport: 'webhook',
      };
    } catch (err: any) {
      console.warn('[EmailService] Webhook send failed:', err?.message || err);
      return {
        success: false,
        configured: true,
        transport: 'webhook',
        error: err?.message || 'فشل إرسال البريد عبر رابط البريد المخصص.',
      };
    }
  }

  return {
    success: false,
    configured: false,
    transport: 'none',
    error: 'لم يتم إعداد حساب Gmail المخصص في متغيرات الخادم بعد (GMAIL_USER / GMAIL_APP_PASSWORD).',
  };
}
