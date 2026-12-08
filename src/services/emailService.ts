import fs from 'node:fs';
import path from 'node:path';
import nodemailer, { Transporter } from 'nodemailer';
import { isSafePublicHttpUrl } from '../api/helpers/urlSafety';
import {
  INLINE_APP_ICON_CID,
  normalizeSafeHttpLink,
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

export function resolvePublicAppUrl(originHint?: string): string {
  const configured = String(process.env.PUBLIC_APP_URL || '').trim();
  if (configured) {
    return normalizeSafeHttpLink(configured, 'https://mod.z-mod342.workers.dev');
  }
  if (originHint && isSafePublicHttpUrl(originHint)) {
    return normalizeSafeHttpLink(originHint, 'https://mod.z-mod342.workers.dev');
  }
  return 'https://mod.z-mod342.workers.dev';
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
        path: string;
        cid: string;
        contentDisposition: 'inline';
      }> = [];

      if (iconPath) {
        finalHtml = finalHtml.replace(/https?:\/\/[^"'\s]+\/app_icon\.png/g, `cid:${INLINE_APP_ICON_CID}`);
        attachments.push({
          filename: 'otakumod-icon.png',
          path: iconPath,
          cid: INLINE_APP_ICON_CID,
          contentDisposition: 'inline',
        });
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
