export type EmailTemplateKind =
  | 'welcome'
  | 'verification'
  | 'password_reset'
  | 'security_alert'
  | 'admin_custom';

export interface RenderedEmailPayload {
  subject: string;
  html: string;
  text: string;
  iconUrl?: string;
  imageUrl?: string;
}

const DEFAULT_PUBLIC_APP_URL = 'https://mod.z-mod342.workers.dev';
export const INLINE_APP_ICON_CID = 'otakumod-app-icon';
export const INLINE_BANNER_IMAGE_CID = 'otakumod-banner-image';
export const WEBHOOK_APP_ICON_CID = 'otakumod_app_icon';
export const WEBHOOK_BANNER_IMAGE_CID = 'otakumod_banner';

export function escapeEmailHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHeaderText(value: unknown, maxLen = 200): string {
  return String(value ?? '')
    .replace(/[\r\n\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const ALLOWED_INLINE_CIDS = new Set([
  `cid:${INLINE_APP_ICON_CID}`,
  `cid:${INLINE_BANNER_IMAGE_CID}`,
  `cid:${WEBHOOK_APP_ICON_CID}`,
  `cid:${WEBHOOK_BANNER_IMAGE_CID}`,
]);

const HOTLINK_PROTECTED_IMAGE_HOSTS = [
  'azoramoon',
  'azorafly',
  'fareeqx',
  'olympus',
  'teamx',
  'onma',
  '3asq',
  'mangadex',
  'weebcentral',
  'mangapill',
  'readdetectiveconan',
  'okanime',
  'anime4up',
  'witanime',
];

export function normalizeSafeHttpLink(rawUrl: unknown, fallback = DEFAULT_PUBLIC_APP_URL): string {
  const candidate = String(rawUrl ?? '').trim();
  if (!candidate) return fallback;
  if (ALLOWED_INLINE_CIDS.has(candidate)) return candidate;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return fallback;
}

export function resolveEmailAppIconUrl(appUrl: string, useInlineCid = false): string {
  if (useInlineCid) {
    return `cid:${INLINE_APP_ICON_CID}`;
  }
  const safeAppUrl = normalizeSafeHttpLink(appUrl, DEFAULT_PUBLIC_APP_URL).replace(/\/+$/, '');
  return `${safeAppUrl}/app_icon.png`;
}

export function resolveEmailAttachmentImageUrl(rawImageUrl: unknown, appUrl: string): string {
  const clean = normalizeSafeHttpLink(rawImageUrl, '');
  if (!clean || ALLOWED_INLINE_CIDS.has(clean)) return clean;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    const needsProxy = HOTLINK_PROTECTED_IMAGE_HOSTS.some((h) => host.includes(h));
    if (needsProxy) {
      const safeAppUrl = normalizeSafeHttpLink(appUrl, DEFAULT_PUBLIC_APP_URL).replace(/\/+$/, '');
      return `${safeAppUrl}/api/manga/image-proxy?url=${encodeURIComponent(clean)}`;
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

interface HighlightFeature {
  badge: string;
  title: string;
  desc: string;
}

function renderBrandedEmailShell(opts: {
  preheader: string;
  badgeText: string;
  badgeColor?: string;
  heading: string;
  subtitle?: string;
  greeting: string;
  paragraphs: string[];
  features?: HighlightFeature[];
  highlightBoxTitle?: string;
  highlightBoxItems?: string[];
  securityNotice?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
  appUrl: string;
  logoUrl?: string;
  bannerImageUrl?: string;
}): string {
  const badgeColor = opts.badgeColor || '#FF1744';
  const safeAppUrl = normalizeSafeHttpLink(opts.appUrl, DEFAULT_PUBLIC_APP_URL).replace(/\/+$/, '');
  const safeCtaUrl = opts.ctaUrl ? normalizeSafeHttpLink(opts.ctaUrl, safeAppUrl) : '';
  const rawLogo = String(opts.logoUrl || '').trim();
  const safeLogoUrl = ALLOWED_INLINE_CIDS.has(rawLogo)
    ? rawLogo
    : normalizeSafeHttpLink(rawLogo || `${safeAppUrl}/app_icon.png`, `${safeAppUrl}/app_icon.png`);
  const safeBannerUrl = opts.bannerImageUrl
    ? normalizeSafeHttpLink(opts.bannerImageUrl, '')
    : '';

  const paragraphsHtml = opts.paragraphs
    .filter((p) => p.trim().length > 0)
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.9;color:#d4d4d8;">${escapeEmailHtml(p)}</p>`,
    )
    .join('');

  const featuresHtml =
    opts.features && opts.features.length > 0
      ? `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0 10px 0;">
        ${opts.features
          .map(
            (feat) => `
        <tr>
          <td style="padding-bottom:10px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#13131f;border:1px solid #26263b;border-radius:14px;">
              <tr>
                <td style="padding:13px 15px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td width="42" valign="top" style="padding-left:12px;">
                        <div style="width:36px;height:36px;line-height:36px;text-align:center;border-radius:10px;background-color:rgba(255,23,68,0.14);border:1px solid rgba(255,23,68,0.35);color:#ff6b8b;font-size:15px;font-weight:900;">
                          ${escapeEmailHtml(feat.badge)}
                        </div>
                      </td>
                      <td valign="top">
                        <div style="font-size:13.5px;font-weight:800;color:#ffffff;margin-bottom:3px;">
                          ${escapeEmailHtml(feat.title)}
                        </div>
                        <div style="font-size:12.5px;line-height:1.7;color:#a1a1aa;">
                          ${escapeEmailHtml(feat.desc)}
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>`,
          )
          .join('')}
      </table>`
      : '';

  const highlightHtml =
    opts.highlightBoxItems && opts.highlightBoxItems.length > 0
      ? `
      <div style="margin:18px 0;padding:16px 18px;background-color:#13131e;border:1px solid #26263a;border-right:3px solid ${badgeColor};border-radius:14px;">
        ${
          opts.highlightBoxTitle
            ? `<div style="margin:0 0 10px 0;font-size:13px;font-weight:800;color:#ffffff;">${escapeEmailHtml(opts.highlightBoxTitle)}</div>`
            : ''
        }
        <ul style="margin:0;padding:0 18px 0 0;color:#e4e4e7;font-size:13.5px;line-height:1.85;">
          ${opts.highlightBoxItems
            .map((item) => `<li style="margin-bottom:6px;">${escapeEmailHtml(item)}</li>`)
            .join('')}
        </ul>
      </div>`
      : '';

  const securityHtml = opts.securityNotice
    ? `
      <div style="margin:18px 0 6px 0;padding:13px 16px;background-color:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.28);border-radius:12px;">
        <div style="font-size:12.5px;line-height:1.75;color:#bae6fd;font-weight:600;">
          ${escapeEmailHtml(opts.securityNotice)}
        </div>
      </div>`
    : '';

  const ctaHtml =
    opts.ctaLabel && safeCtaUrl
      ? `
      <div style="margin:26px 0 16px 0;text-align:center;">
        <a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,${badgeColor} 0%,#e11d48 100%);background-color:${badgeColor};color:#ffffff;text-decoration:none;font-size:15px;font-weight:900;border-radius:14px;box-shadow:0 10px 26px rgba(255,23,68,0.32);">
          ${escapeEmailHtml(opts.ctaLabel)}
        </a>
      </div>
      <div style="margin:0 0 16px 0;padding:10px 14px;background-color:#090910;border:1px solid #1e1e2e;border-radius:10px;text-align:center;">
        <div style="font-size:11px;color:#71717a;margin-bottom:4px;">إذا لم يعمل الزر أعلاه يمكنك نسخ الرابط التالي وفتحه في المتصفح:</div>
        <div style="font-size:11.5px;line-height:1.5;color:#38bdf8;word-break:break-all;font-family:monospace;" dir="ltr">
          ${escapeEmailHtml(safeCtaUrl)}
        </div>
      </div>`
      : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeEmailHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#06060b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#f4f4f5;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeEmailHtml(opts.preheader)}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#06060b;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#0e0e16;border:1px solid #232336;border-radius:24px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.65);">
          <!-- Top Brand Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#FF1744 0%,#38bdf8 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Header with Real App Icon & Identity -->
          <tr>
            <td style="padding:22px 26px;background:linear-gradient(135deg,#19101d 0%,#0f1320 55%,#0e0e16 100%);border-bottom:1px solid #222234;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="vertical-align:middle;padding-left:12px;">
                          <img src="${escapeEmailHtml(safeLogoUrl)}" alt="شعار اوتاكو MOD" width="52" height="52" style="display:block;width:52px;height:52px;border-radius:14px;border:2px solid rgba(255,23,68,0.45);background-color:#151520;object-fit:cover;" />
                        </td>
                        <td style="vertical-align:middle;">
                          <div style="font-size:19px;font-weight:900;color:#ffffff;letter-spacing:-0.2px;line-height:1.25;">اوتاكو MOD</div>
                          <div style="font-size:11.5px;font-weight:600;color:#94a3b8;margin-top:3px;">منصة الأنمي والمانجا والمانهوا</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="left" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:6px 13px;border-radius:999px;background-color:rgba(255,23,68,0.14);border:1px solid rgba(255,23,68,0.38);color:#ff7a96;font-size:11.5px;font-weight:800;white-space:nowrap;">
                      ${escapeEmailHtml(opts.badgeText)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content Card -->
          <tr>
            <td style="padding:28px 26px 24px 26px;">
              <h1 style="margin:0 0 8px 0;font-size:22px;font-weight:900;color:#ffffff;line-height:1.4;">
                ${escapeEmailHtml(opts.heading)}
              </h1>
              ${
                opts.subtitle
                  ? `<div style="margin:0 0 18px 0;font-size:12.5px;font-weight:700;color:#38bdf8;">${escapeEmailHtml(opts.subtitle)}</div>`
                  : ''
              }
              ${
                safeBannerUrl
                  ? `<div style="margin:0 0 18px 0;border-radius:16px;overflow:hidden;border:1px solid #26263b;background-color:#13131f;">
                <img src="${escapeEmailHtml(safeBannerUrl)}" alt="${escapeEmailHtml(opts.heading)}" style="display:block;width:100%;max-height:280px;object-fit:cover;border:0;" />
              </div>`
                  : ''
              }
              <p style="margin:0 0 14px 0;font-size:15.5px;font-weight:800;color:#f4f4f5;">
                ${escapeEmailHtml(opts.greeting)}
              </p>
              ${paragraphsHtml}
              ${featuresHtml}
              ${highlightHtml}
              ${ctaHtml}
              ${securityHtml}

              <div style="margin-top:22px;padding-top:16px;border-top:1px solid #212132;">
                <p style="margin:0;font-size:12.5px;line-height:1.8;color:#94a3b8;">
                  ${escapeEmailHtml(opts.footerNote)}
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer Identity & Links -->
          <tr>
            <td style="padding:18px 26px;background-color:#09090f;border-top:1px solid #1e1e2c;text-align:center;">
              <div style="margin:0 0 8px 0;font-size:12px;color:#71717a;font-weight:600;">
                © ${new Date().getFullYear()} اوتاكو MOD — جميع الحقوق محفوظة
              </div>
              <div style="font-size:12px;">
                <a href="${escapeEmailHtml(safeAppUrl)}" target="_blank" rel="noopener noreferrer" style="color:#ff6b8b;text-decoration:none;font-weight:800;">فتح المنصة</a>
                <span style="color:#3f3f46;margin:0 8px;">•</span>
                <a href="${escapeEmailHtml(`${safeAppUrl}/privacy-policy`)}" target="_blank" rel="noopener noreferrer" style="color:#94a3b8;text-decoration:none;font-weight:600;">سياسة الخصوصية</a>
                <span style="color:#3f3f46;margin:0 8px;">•</span>
                <a href="${escapeEmailHtml(`${safeAppUrl}/terms`)}" target="_blank" rel="noopener noreferrer" style="color:#94a3b8;text-decoration:none;font-weight:600;">شروط الاستخدام</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWelcomeEmailTemplate(params: {
  displayName?: string;
  appUrl?: string;
  logoUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const iconUrl = params.logoUrl
    ? normalizeSafeHttpLink(params.logoUrl, resolveEmailAppIconUrl(appUrl, false))
    : resolveEmailAppIconUrl(appUrl, false);
  const subject = sanitizeHeaderText(`أهلاً بك في اوتاكو MOD يا ${name}!`);

  const html = renderBrandedEmailShell({
    preheader: `مرحباً بك ${name} في مجتمع اوتاكو MOD للأنمي والمانجا والمانهوا.`,
    badgeText: 'رسالة ترحيب',
    heading: 'مرحباً بك في عالم اوتاكو MOD!',
    subtitle: 'رحلتك في عالم الأنمي والمانجا تبدأ الآن',
    greeting: `أهلاً بك يا ${name}،`,
    paragraphs: [
      'يسعدنا انضمامك إلى عائلة اوتاكو MOD! أصبح حسابك مفعلاً الآن لمزامنة مكتبتك المفضلة، حفظ الحلقات والفصول التي تتابعها، والوصول إليها من الهاتف أو المتصفح بسلاسة.',
    ],
    features: [
      {
        badge: '01',
        title: 'مكتبة سحابية متزامنة',
        desc: 'احفظ تقدمك في الحلقات وفصول المانجا والمانهوا وقوائمك المخصصة تلقائياً.',
      },
      {
        badge: '02',
        title: 'ساحة التحديات والمكافآت',
        desc: 'اجمع نقاط الخبرة (XP) والعملات لفتح الإطارات والأغلفة والألقاب الحصرية.',
      },
      {
        badge: '03',
        title: 'مجتمع الأوتاكو والتوصيات',
        desc: 'شارك تقييماتك وآراءك واكتشف توصيات الأعضاء لأقوى الأعمال الموسمية.',
      },
    ],
    ctaLabel: 'ابدأ المشاهدة والقراءة الآن',
    ctaUrl: appUrl,
    footerNote:
      'تم إرسال هذه الرسالة الترحيبية تلقائياً من بريد التطبيق الرسمي بمناسبة انضمامك إلى اوتاكو MOD.',
    appUrl,
    logoUrl: iconUrl,
  });

  const text = [
    `أهلاً بك في اوتاكو MOD يا ${name}!`,
    '',
    'يسعدنا انضمامك إلى منصة اوتاكو MOD لمتابعة الأنمي والمانجا والمانهوا ومزامنة تقدمك سحابياً.',
    `افتح التطبيق من هنا: ${appUrl}`,
  ].join('\n');

  return { subject, html, text, iconUrl };
}

export function buildVerificationEmailTemplate(params: {
  displayName?: string;
  actionUrl: string;
  appUrl?: string;
  logoUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const iconUrl = params.logoUrl
    ? normalizeSafeHttpLink(params.logoUrl, resolveEmailAppIconUrl(appUrl, false))
    : resolveEmailAppIconUrl(appUrl, false);
  const actionUrl = normalizeSafeHttpLink(params.actionUrl, appUrl);
  const subject = sanitizeHeaderText('تأكيد بريدك الإلكتروني — اوتاكو MOD');

  const html = renderBrandedEmailShell({
    preheader: 'اضغط على الرابط لتوثيق بريدك الإلكتروني وتأمين حسابك في اوتاكو MOD.',
    badgeText: 'توثيق البريد',
    badgeColor: '#10b981',
    heading: 'تأكيد ملكية البريد الإلكتروني',
    subtitle: 'خطوة واحدة لتفعيل كامل حماية الحساب',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      'لتأكيد ملكية بريدك الإلكتروني وتفعيل ميزات الأمان الكاملة والمزامنة السحابية لحسابك في اوتاكو MOD، اضغط على الزر التالي:',
    ],
    highlightBoxTitle: 'لماذا نوثّق البريد الإلكتروني؟',
    highlightBoxItems: [
      'ضمان استعادة حسابك بسهولة في أي وقت.',
      'تفعيل التنبيهات الأمنية وحماية تقدمك ومقتنياتك.',
      'تمكين المزايا الكاملة للمجتمع والتصويت والمشاركات.',
    ],
    ctaLabel: 'تأكيد البريد الإلكتروني الآن',
    ctaUrl: actionUrl,
    securityNotice: 'إذا لم تقم بإنشاء حساب أو طلب رابط التفعيل، يرجى تجاهل هذه الرسالة ولن يتأثر حسابك.',
    footerNote:
      'هذا الرابط مخصص لحسابك فقط وصالح لفترة محدودة.',
    appUrl,
    logoUrl: iconUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    'يرجى تأكيد بريدك الإلكتروني في اوتاكو MOD عبر الرابط التالي:',
    actionUrl,
    '',
    'إذا لم تطلب هذا الإجراء يمكنك تجاهل هذه الرسالة.',
  ].join('\n');

  return { subject, html, text, iconUrl };
}

export function buildPasswordResetEmailTemplate(params: {
  displayName?: string;
  actionUrl: string;
  appUrl?: string;
  logoUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'مستخدم اوتاكو MOD';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const iconUrl = params.logoUrl
    ? normalizeSafeHttpLink(params.logoUrl, resolveEmailAppIconUrl(appUrl, false))
    : resolveEmailAppIconUrl(appUrl, false);
  const actionUrl = normalizeSafeHttpLink(params.actionUrl, appUrl);
  const subject = sanitizeHeaderText('استعادة كلمة المرور — اوتاكو MOD');

  const html = renderBrandedEmailShell({
    preheader: 'رابط استعادة حسابك وتعيين كلمة مرور جديدة في اوتاكو MOD.',
    badgeText: 'استعادة الحساب',
    badgeColor: '#f59e0b',
    heading: 'إعادة تعيين كلمة المرور',
    subtitle: 'استعد وصولك إلى حسابك بأمان',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      'تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في اوتاكو MOD.',
      'اضغط على الزر أدناه لاختيار كلمة مرور جديدة وقوية لحسابك:',
    ],
    ctaLabel: 'تعيين كلمة مرور جديدة',
    ctaUrl: actionUrl,
    securityNotice:
      'تنبيه أمني: هذا الرابط سري ومؤقت، لا تشاركه مع أي شخص. إذا لم تطلب تغيير كلمة المرور فتجاهل هذه الرسالة وسيظل حسابك محمياً.',
    footerNote:
      'تم إرسال رسالة الاستعادة بناءً على طلب وارد لخدمة أمان اوتاكو MOD.',
    appUrl,
    logoUrl: iconUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    'لإعادة تعيين كلمة المرور الخاصة بحسابك في اوتاكو MOD افتح الرابط التالي:',
    actionUrl,
    '',
    'إذا لم تطلب إعادة تعيين كلمة المرور يرجى تجاهل هذه الرسالة.',
  ].join('\n');

  return { subject, html, text, iconUrl };
}

export function buildSecurityAlertEmailTemplate(params: {
  displayName?: string;
  event: 'password_changed' | 'email_changed';
  appUrl?: string;
  logoUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const iconUrl = params.logoUrl
    ? normalizeSafeHttpLink(params.logoUrl, resolveEmailAppIconUrl(appUrl, false))
    : resolveEmailAppIconUrl(appUrl, false);
  const isPassword = params.event === 'password_changed';
  const subject = sanitizeHeaderText(
    isPassword ? 'تنبيه أمني: تم تغيير كلمة المرور — اوتاكو MOD' : 'تنبيه أمني: تحديث البريد الإلكتروني — اوتاكو MOD',
  );

  const html = renderBrandedEmailShell({
    preheader: isPassword
      ? 'تم تحديث كلمة المرور الخاصة بحسابك في اوتاكو MOD.'
      : 'تم تحديث البريد الإلكتروني المرتبط بحسابك في اوتاكو MOD.',
    badgeText: 'تنبيه أمني',
    badgeColor: '#38bdf8',
    heading: isPassword ? 'تم تحديث كلمة المرور بنجاح' : 'تم تحديث البريد الإلكتروني لحسابك',
    subtitle: 'إشعار حماية تلقائي لحسابك',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      isPassword
        ? 'نؤكد لك أنه تم تغيير كلمة المرور الخاصة بحسابك في اوتاكو MOD بنجاح قبل قليل.'
        : 'نؤكد لك أنه تم تحديث البريد الإلكتروني المرتبط بحسابك في اوتاكو MOD بنجاح.',
      'إذا كنت أنت من قام بهذا التعديل، فلا يلزم اتخاذ أي إجراء إضافي.',
    ],
    ctaLabel: 'فتح الحساب والأمان',
    ctaUrl: appUrl,
    securityNotice: 'إذا لم تقم بهذا التغيير، يرجى استعادة كلمة المرور فوراً ومراجعة جلسات حسابك.',
    footerNote:
      'حماية حسابك أولوية دائمة لدى فريق اوتاكو MOD.',
    appUrl,
    logoUrl: iconUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    isPassword
      ? 'تم تغيير كلمة المرور لحسابك في اوتاكو MOD بنجاح.'
      : 'تم تحديث بيانات البريد الإلكتروني لحسابك في اوتاكو MOD.',
    `رابط التطبيق: ${appUrl}`,
  ].join('\n');

  return { subject, html, text, iconUrl };
}

export function buildAdminCustomEmailTemplate(params: {
  subject: string;
  title: string;
  body: string;
  recipientName?: string;
  categoryLabel?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  imageUrl?: string;
  appUrl?: string;
  logoUrl?: string;
}): RenderedEmailPayload {
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const iconUrl = params.logoUrl
    ? normalizeSafeHttpLink(params.logoUrl, resolveEmailAppIconUrl(appUrl, false))
    : resolveEmailAppIconUrl(appUrl, false);
  const resolvedImageUrl = params.imageUrl
    ? resolveEmailAttachmentImageUrl(params.imageUrl, appUrl)
    : '';
  const cleanSubject = sanitizeHeaderText(params.subject || params.title || 'رسالة من اوتاكو MOD', 180);
  const cleanTitle = sanitizeHeaderText(params.title || cleanSubject, 180);
  const recipientName = sanitizeHeaderText(params.recipientName, 80);
  const badgeText = sanitizeHeaderText(params.categoryLabel || 'إشعار إداري', 40);
  const bodyLines = String(params.body || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);

  const safeCtaUrl = params.ctaUrl ? normalizeSafeHttpLink(params.ctaUrl, '') : '';
  const safeCtaLabel = params.ctaLabel ? sanitizeHeaderText(params.ctaLabel, 60) : '';

  const html = renderBrandedEmailShell({
    preheader: cleanTitle,
    badgeText,
    heading: cleanTitle,
    subtitle: 'رسالة رسمية من إدارة اوتاكو MOD',
    greeting: recipientName ? `مرحباً ${recipientName}،` : 'مرحباً من فريق اوتاكو MOD،',
    paragraphs: bodyLines.length > 0 ? bodyLines : ['تحديث جديد من إدارة اوتاكو MOD.'],
    ctaLabel: safeCtaLabel || (safeCtaUrl ? 'فتح الرابط' : 'فتح تطبيق اوتاكو MOD'),
    ctaUrl: safeCtaUrl || appUrl,
    footerNote: 'هذه رسالة مرسلة من البريد الرسمي المخصص لتطبيق اوتاكو MOD.',
    appUrl,
    logoUrl: iconUrl,
    bannerImageUrl: resolvedImageUrl || undefined,
  });

  const text = [
    cleanTitle,
    '',
    ...bodyLines,
    '',
    safeCtaUrl || appUrl,
  ].join('\n');

  return {
    subject: cleanSubject,
    html,
    text,
    iconUrl,
    ...(resolvedImageUrl ? { imageUrl: resolvedImageUrl } : {}),
  };
}
