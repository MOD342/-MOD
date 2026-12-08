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
}

const DEFAULT_PUBLIC_APP_URL = 'https://mod.z-mod342.workers.dev';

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

export function normalizeSafeHttpLink(rawUrl: unknown, fallback = DEFAULT_PUBLIC_APP_URL): string {
  const candidate = String(rawUrl ?? '').trim();
  if (!candidate) return fallback;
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

function renderBrandedEmailShell(opts: {
  preheader: string;
  badgeText: string;
  badgeColor?: string;
  heading: string;
  greeting: string;
  paragraphs: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  highlightBoxTitle?: string;
  highlightBoxItems?: string[];
  footerNote: string;
  appUrl: string;
}): string {
  const badgeColor = opts.badgeColor || '#FF1744';
  const safeAppUrl = normalizeSafeHttpLink(opts.appUrl, DEFAULT_PUBLIC_APP_URL);
  const safeCtaUrl = opts.ctaUrl ? normalizeSafeHttpLink(opts.ctaUrl, safeAppUrl) : '';

  const paragraphsHtml = opts.paragraphs
    .filter((p) => p.trim().length > 0)
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.85;color:#d4d4d8;">${escapeEmailHtml(p)}</p>`,
    )
    .join('');

  const highlightHtml =
    opts.highlightBoxItems && opts.highlightBoxItems.length > 0
      ? `
      <div style="margin:20px 0;padding:16px 18px;background-color:#14141d;border:1px solid #27273a;border-right:3px solid ${badgeColor};border-radius:14px;">
        ${
          opts.highlightBoxTitle
            ? `<div style="margin:0 0 10px 0;font-size:13px;font-weight:800;color:#ffffff;">${escapeEmailHtml(opts.highlightBoxTitle)}</div>`
            : ''
        }
        <ul style="margin:0;padding:0 18px 0 0;color:#e4e4e7;font-size:13.5px;line-height:1.8;">
          ${opts.highlightBoxItems
            .map((item) => `<li style="margin-bottom:6px;">${escapeEmailHtml(item)}</li>`)
            .join('')}
        </ul>
      </div>`
      : '';

  const ctaHtml =
    opts.ctaLabel && safeCtaUrl
      ? `
      <div style="margin:26px 0 18px 0;text-align:center;">
        <a href="${escapeEmailHtml(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 30px;background-color:${badgeColor};color:#ffffff;text-decoration:none;font-size:15px;font-weight:800;border-radius:14px;box-shadow:0 8px 24px rgba(255,23,68,0.28);">
          ${escapeEmailHtml(opts.ctaLabel)}
        </a>
      </div>
      <p style="margin:0 0 14px 0;font-size:12px;line-height:1.6;color:#71717a;word-break:break-all;text-align:center;" dir="ltr">
        ${escapeEmailHtml(safeCtaUrl)}
      </p>`
      : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeEmailHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#07070c;font-family:'Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#f4f4f5;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeEmailHtml(opts.preheader)}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#07070c;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#0f0f17;border:1px solid #222233;border-radius:22px;overflow:hidden;">
          <tr>
            <td style="padding:24px 26px;background:linear-gradient(135deg,#18101c 0%,#0f0f17 70%);border-bottom:1px solid #222233;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <span style="display:inline-block;width:36px;height:36px;line-height:36px;text-align:center;background-color:#FF1744;color:#ffffff;font-weight:900;font-size:18px;border-radius:10px;vertical-align:middle;margin-left:10px;">O</span>
                    <span style="font-size:18px;font-weight:900;color:#ffffff;vertical-align:middle;">اوتاكو MOD</span>
                  </td>
                  <td align="left" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:rgba(255,23,68,0.14);border:1px solid rgba(255,23,68,0.35);color:#ff6b8b;font-size:11.5px;font-weight:800;">
                      ${escapeEmailHtml(opts.badgeText)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 26px;">
              <h1 style="margin:0 0 12px 0;font-size:21px;font-weight:900;color:#ffffff;line-height:1.4;">
                ${escapeEmailHtml(opts.heading)}
              </h1>
              <p style="margin:0 0 16px 0;font-size:15.5px;font-weight:700;color:#f4f4f5;">
                ${escapeEmailHtml(opts.greeting)}
              </p>
              ${paragraphsHtml}
              ${highlightHtml}
              ${ctaHtml}
              <div style="margin-top:22px;padding-top:16px;border-top:1px solid #222233;">
                <p style="margin:0;font-size:12.5px;line-height:1.7;color:#a1a1aa;">
                  ${escapeEmailHtml(opts.footerNote)}
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 26px;background-color:#0a0a10;border-top:1px solid #1e1e2c;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;color:#71717a;">
                © ${new Date().getFullYear()} اوتاكو MOD — منصة الأنمي والمانجا والمانهوا
              </p>
              <a href="${escapeEmailHtml(safeAppUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:#ff6b8b;text-decoration:none;font-weight:700;">
                فتح تطبيق اوتاكو MOD
              </a>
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
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const subject = sanitizeHeaderText(`أهلاً بك في اوتاكو MOD يا ${name}!`);

  const html = renderBrandedEmailShell({
    preheader: `مرحباً بك ${name} في مجتمع اوتاكو MOD للأنمي والمانجا والمانهوا.`,
    badgeText: 'رسالة ترحيب',
    heading: 'مرحباً بك في عالم اوتاكو MOD!',
    greeting: `أهلاً بك يا ${name}،`,
    paragraphs: [
      'يسعدنا انضمامك إلى منصة اوتاكو MOD! حسابك أصبح جاهزاً الآن لمزامنة مكتبتك وقوائم المشاهدة والقراءة عبر جميع أجهزتك.',
    ],
    highlightBoxTitle: 'ما الذي ينتظرك داخل المنصة؟',
    highlightBoxItems: [
      'متابعة أحدث حلقات الأنمي وفصول المانجا والمانهوا مع حفظ التقدم سحابياً.',
      'تنظيم قوائمك المفضلة وتقييم الأعمال والمشاركة في النقاشات مع المجتمع.',
      'تحديات يومية، نقاط خبرة (XP)، وعملات لفتح الإطارات والمقتنيات الخاصة.',
    ],
    ctaLabel: 'ابدأ رحلتك الآن في اوتاكو MOD',
    ctaUrl: appUrl,
    footerNote:
      'تم إرسال هذه الرسالة تلقائياً لأنك قمت بإنشاء حساب جديد في اوتاكو MOD.',
    appUrl,
  });

  const text = [
    `أهلاً بك في اوتاكو MOD يا ${name}!`,
    '',
    'يسعدنا انضمامك إلى منصة اوتاكو MOD لمتابعة الأنمي والمانجا والمانهوا ومزامنة تقدمك سحابياً.',
    `افتح التطبيق من هنا: ${appUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export function buildVerificationEmailTemplate(params: {
  displayName?: string;
  actionUrl: string;
  appUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const actionUrl = normalizeSafeHttpLink(params.actionUrl, appUrl);
  const subject = sanitizeHeaderText('تأكيد بريدك الإلكتروني في اوتاكو MOD');

  const html = renderBrandedEmailShell({
    preheader: 'اضغط على الرابط لتأكيد ملكية بريدك الإلكتروني وتفعيل ميزات الحساب.',
    badgeText: 'توثيق البريد',
    badgeColor: '#10b981',
    heading: 'تأكيد البريد الإلكتروني',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      'لتأكيد ملكية بريدك الإلكتروني وتفعيل جميع ميزات الأمان والمزامنة في حسابك على اوتاكو MOD، يرجى الضغط على الزر أدناه:',
    ],
    ctaLabel: 'تأكيد البريد الإلكتروني الآن',
    ctaUrl: actionUrl,
    footerNote:
      'إذا لم تقم بطلب تأكيد البريد الإلكتروني، يمكنك تجاهل هذه الرسالة بأمان ولن يتم إجراء أي تغيير على حسابك.',
    appUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    'يرجى تأكيد بريدك الإلكتروني في اوتاكو MOD عبر الرابط التالي:',
    actionUrl,
    '',
    'إذا لم تطلب هذا الإجراء يمكنك تجاهل هذه الرسالة.',
  ].join('\n');

  return { subject, html, text };
}

export function buildPasswordResetEmailTemplate(params: {
  displayName?: string;
  actionUrl: string;
  appUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'مستخدم اوتاكو MOD';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const actionUrl = normalizeSafeHttpLink(params.actionUrl, appUrl);
  const subject = sanitizeHeaderText('استعادة كلمة المرور — اوتاكو MOD');

  const html = renderBrandedEmailShell({
    preheader: 'رابط إعادة تعيين كلمة المرور لحسابك في اوتاكو MOD.',
    badgeText: 'استعادة الحساب',
    badgeColor: '#f59e0b',
    heading: 'طلب إعادة تعيين كلمة المرور',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      'تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في اوتاكو MOD.',
      'اضغط على الزر التالي لاختيار كلمة مرور جديدة وآمنة لحسابك:',
    ],
    ctaLabel: 'إعادة تعيين كلمة المرور',
    ctaUrl: actionUrl,
    footerNote:
      'الرابط صالح لفترة محدودة ولحماية حسابك لا تشاركه مع أي شخص. إذا لم تطلب تغيير كلمة المرور فتجاهل هذه الرسالة.',
    appUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    'لإعادة تعيين كلمة المرور الخاصة بحسابك في اوتاكو MOD افتح الرابط التالي:',
    actionUrl,
    '',
    'إذا لم تطلب إعادة تعيين كلمة المرور يرجى تجاهل هذه الرسالة.',
  ].join('\n');

  return { subject, html, text };
}

export function buildSecurityAlertEmailTemplate(params: {
  displayName?: string;
  event: 'password_changed' | 'email_changed';
  appUrl?: string;
}): RenderedEmailPayload {
  const name = sanitizeHeaderText(params.displayName, 80) || 'صديقنا الأوتاكو';
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
  const isPassword = params.event === 'password_changed';
  const subject = sanitizeHeaderText(
    isPassword ? 'تنبيه أمني: تم تغيير كلمة المرور — اوتاكو MOD' : 'تنبيه أمني: تحديث بيانات الحساب — اوتاكو MOD',
  );

  const html = renderBrandedEmailShell({
    preheader: isPassword
      ? 'تم تحديث كلمة المرور الخاصة بحسابك في اوتاكو MOD.'
      : 'تم تحديث البريد الإلكتروني المرتبط بحسابك في اوتاكو MOD.',
    badgeText: 'تنبيه أمني',
    badgeColor: '#38bdf8',
    heading: isPassword ? 'تم تحديث كلمة المرور بنجاح' : 'تم تحديث البريد الإلكتروني لحسابك',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      isPassword
        ? 'نؤكد لك أنه تم تغيير كلمة المرور الخاصة بحسابك في اوتاكو MOD بنجاح قبل قليل.'
        : 'نؤكد لك أنه تم تسجيل طلب تحديث البريد الإلكتروني المرتبط بحسابك في اوتاكو MOD.',
      'إذا كنت أنت من قام بهذا التعديل، فلا يلزم اتخاذ أي إجراء إضافي.',
    ],
    ctaLabel: 'مراجعة أمان الحساب',
    ctaUrl: appUrl,
    footerNote:
      'إذا لم تقم بهذا التغيير، يرجى استعادة كلمة المرور فوراً ومراجعة إعدادات الأمان في حسابك.',
    appUrl,
  });

  const text = [
    `مرحباً ${name}،`,
    '',
    isPassword
      ? 'تم تغيير كلمة المرور لحسابك في اوتاكو MOD بنجاح.'
      : 'تم تحديث بيانات البريد الإلكتروني لحسابك في اوتاكو MOD.',
    `رابط التطبيق: ${appUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export function buildAdminCustomEmailTemplate(params: {
  subject: string;
  title: string;
  body: string;
  recipientName?: string;
  categoryLabel?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  appUrl?: string;
}): RenderedEmailPayload {
  const appUrl = normalizeSafeHttpLink(params.appUrl, DEFAULT_PUBLIC_APP_URL);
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
    greeting: recipientName ? `مرحباً ${recipientName}،` : 'مرحباً من فريق اوتاكو MOD،',
    paragraphs: bodyLines.length > 0 ? bodyLines : ['تحديث جديد من إدارة اوتاكو MOD.'],
    ctaLabel: safeCtaLabel || (safeCtaUrl ? 'فتح الرابط' : 'فتح تطبيق اوتاكو MOD'),
    ctaUrl: safeCtaUrl || appUrl,
    footerNote: 'هذه رسالة مرسلة من البريد الرسمي المخصص لتطبيق اوتاكو MOD.',
    appUrl,
  });

  const text = [
    cleanTitle,
    '',
    ...bodyLines,
    '',
    safeCtaUrl || appUrl,
  ].join('\n');

  return { subject: cleanSubject, html, text };
}
