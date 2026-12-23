import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  ExternalLink,
  Check,
  Info,
} from "lucide-react";
import { getAdminAuthHeaders } from "../../services/moderationService";

interface SecretStatusItem {
  key: string;
  group: "email" | "ai_metadata" | "firebase_fcm" | "security_edge";
  importance: "required" | "recommended" | "optional";
  configured: boolean;
  purpose: string;
}

interface SecretsStatusResponse {
  success: boolean;
  runtime?: string;
  checkedAt?: string;
  summary?: {
    configuredCount: number;
    totalCount: number;
    requiredMissing: string[];
    emailEffectiveConfigured: boolean;
    fcmEffectiveConfigured: boolean;
    aiEffectiveConfigured: boolean;
    hasBackendProxy: boolean;
  };
  secrets?: SecretStatusItem[];
  message?: string;
}

const GROUP_LABELS: Record<SecretStatusItem["group"], string> = {
  email: "البريد الإلكتروني (Email)",
  ai_metadata: "الذكاء الاصطناعي وبيانات الأنمي (AI & Metadata)",
  firebase_fcm: "إشعارات Push و Firebase Admin (FCM HTTP v1)",
  security_edge: "الأمان والبنية التحتية للـ Worker",
};

const NODE_ONLY_SECRETS: Array<{ key: string; importance: "optional"; purpose: string }> = [
  {
    key: "GMAIL_APP_PASSWORD",
    importance: "optional",
    purpose: "كلمة مرور تطبيقات Gmail (16 خانة) لإرسال SMTP من خادم Node.js فقط (لا تعمل على Cloudflare Workers).",
  },
  {
    key: "GMAIL_APPS_SCRIPT_URL",
    importance: "optional",
    purpose: "رابط بديل لـ Google Apps Script مستخدم في خادم Node.js فقط.",
  },
  {
    key: "GOOGLE_APPLICATION_CREDENTIALS",
    importance: "optional",
    purpose: "مسار ملف حساب خدمة Google عند التشغيل على خادم Node.js محلي أو VPS.",
  },
  {
    key: "REDIS_HOST",
    importance: "optional",
    purpose: "عنوان خادم Redis الاختياري للتخزين المؤقت في خادم Node.js فقط.",
  },
  {
    key: "REDIS_PORT",
    importance: "optional",
    purpose: "منفذ خادم Redis الاختياري في خادم Node.js فقط.",
  },
];

const FRONTEND_BUILD_VARS: Array<{ key: string; purpose: string }> = [
  { key: "VITE_API_URL", purpose: "رابط الـ API الرئيسي للواجهة ونسخة APK (https://mod.z-mod342.workers.dev)." },
  { key: "VITE_GOOGLE_CLIENT_ID", purpose: "معرّف Google OAuth لتسجيل الدخول على الويب والأندرويد." },
  { key: "VITE_FIREBASE_API_KEY", purpose: "مفتاح Firebase Web العام (اختياري — يتجاوز firebase-applet-config.json)." },
  { key: "VITE_FIREBASE_AUTH_DOMAIN", purpose: "نطاق تسجيل دخول Firebase (اختياري)." },
  { key: "VITE_FIREBASE_PROJECT_ID", purpose: "معرّف مشروع Firebase للواجهة (اختياري)." },
  { key: "VITE_FIREBASE_STORAGE_BUCKET", purpose: "مساحة تخزين Firebase (اختياري)." },
  { key: "VITE_FIREBASE_MESSAGING_SENDER_ID", purpose: "معرّف مرسل إشعارات Firebase (اختياري)." },
  { key: "VITE_FIREBASE_APP_ID", purpose: "معرّف تطبيق الويب في Firebase (اختياري)." },
  { key: "VITE_FIREBASE_DATABASE_ID", purpose: "معرّف قاعدة Firestore للواجهة (اختياري)." },
  { key: "VITE_FIREBASE_MEASUREMENT_ID", purpose: "معرّف القياس والتحليلات في Firebase (اختياري)." },
];

const FALLBACK_WORKER_SECRETS: SecretStatusItem[] = [
  {
    key: "EMAIL_WEBHOOK_URL",
    group: "email",
    importance: "required",
    configured: false,
    purpose: "رابط Google Apps Script / Webhook لإرسال رسائل البريد عبر HTTPS من Cloudflare Workers.",
  },
  {
    key: "EMAIL_WEBHOOK_SECRET",
    group: "email",
    importance: "recommended",
    configured: false,
    purpose: "مفتاح سري مشترك بين الـ Worker و Apps Script لمنع إرسال رسائل غير مصرح بها.",
  },
  {
    key: "GMAIL_USER",
    group: "email",
    importance: "optional",
    configured: false,
    purpose: "بريد Gmail المرسل (يُعرض مقنّعاً فقط للتوافق والمعلومات).",
  },
  {
    key: "GMAIL_SENDER_NAME",
    group: "email",
    importance: "optional",
    configured: false,
    purpose: "الاسم الظاهر للمستلم في خانة المرسل (الافتراضي: اوتاكو MOD).",
  },
  {
    key: "GEMINI_API_KEY",
    group: "ai_metadata",
    importance: "required",
    configured: false,
    purpose: "مفتاح Gemini API لتفعيل المساعد الذكي والترجمة والألعاب.",
  },
  {
    key: "MAL_CLIENT_ID",
    group: "ai_metadata",
    importance: "recommended",
    configured: false,
    purpose: "معرّف MyAnimeList API v2 لتحسين علاقات المواسم والتوصيات والترتيب.",
  },
  {
    key: "TMDB_READ_TOKEN",
    group: "ai_metadata",
    importance: "recommended",
    configured: false,
    purpose: "توكن TMDB Read Access لجلب الوصف العربي الأصلي والخلفيات عالية الدقة.",
  },
  {
    key: "FIREBASE_SERVICE_ACCOUNT_JSON",
    group: "firebase_fcm",
    importance: "required",
    configured: false,
    purpose: "محتوى ملف JSON لحساب خدمة Firebase لإرسال إشعارات Push (FCM HTTP v1) تلقائياً.",
  },
  {
    key: "FIREBASE_SERVICE_ACCOUNT",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "اسم بديل لـ FIREBASE_SERVICE_ACCOUNT_JSON (يكفي ضبط واحد منهما).",
  },
  {
    key: "FIREBASE_CLIENT_EMAIL",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "بريد حساب الخدمة (بديل إذا لم تضف JSON الكامل، يُضبط مع FIREBASE_PRIVATE_KEY).",
  },
  {
    key: "FIREBASE_PRIVATE_KEY",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "المفتاح الخاص لحساب الخدمة (بديل مع FIREBASE_CLIENT_EMAIL).",
  },
  {
    key: "FIREBASE_PROJECT_ID",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "معرّف مشروع Firebase (إن لم يُضبط يُستخدم ملف الإعدادات الافتراضي).",
  },
  {
    key: "FIREBASE_DATABASE_ID",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "معرّف قاعدة Firestore (إن لم يُضبط يُستخدم ملف الإعدادات الافتراضي).",
  },
  {
    key: "FCM_PROJECT_ID",
    group: "firebase_fcm",
    importance: "optional",
    configured: false,
    purpose: "معرّف مشروع FCM فقط إذا اختلف عن مشروع Firebase.",
  },
  {
    key: "EDGE_TOKEN_SECRET",
    group: "security_edge",
    importance: "recommended",
    configured: false,
    purpose: "سر توقيع روابط البث والتحميل المباشرة المؤقتة على Cloudflare Edge.",
  },
  {
    key: "PUBLIC_APP_URL",
    group: "security_edge",
    importance: "recommended",
    configured: false,
    purpose: "الرابط الرسمي للتطبيق المستخدم داخل الإيميلات وروابط الإشعارات.",
  },
  {
    key: "BACKEND_API_URL",
    group: "security_edge",
    importance: "optional",
    configured: false,
    purpose: "رابط خادم Node خارجي اختياري لتمرير طلبات البث أو البريد أو السكرابر.",
  },
  {
    key: "OTAKU_KV",
    group: "security_edge",
    importance: "optional",
    configured: false,
    purpose: "ربط Cloudflare KV (Binding في wrangler.jsonc) لحفظ حالة مهام الإشعارات المجدولة.",
  },
];

export const AdminSecretsChecklistCard: React.FC = () => {
  const [data, setData] = useState<SecretsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const headers = await getAdminAuthHeaders(false);
      const res = await fetch("/api/admin/secrets-status", { headers });
      const json: SecretsStatusResponse = await res.json().catch(() => ({ success: false }));
      if (!res.ok || !json.success) {
        if (res.status === 404) {
          setErrorMsg(
            "مسار فحص الأسرار (/api/admin/secrets-status) غير منشور بعد على الخادم الحالي. ارفع التحديثات إلى GitHub ليُعاد نشر Cloudflare Worker."
          );
        } else {
          setErrorMsg(json.message || `تعذر فحص حالة الأسرار (HTTP ${res.status})`);
        }
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لفحص حالة الأسرار حالياً.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCopyKey = (key: string) => {
    try {
      navigator.clipboard?.writeText(key);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {}
  };

  const liveSecrets = data?.secrets && data.secrets.length > 0 ? data.secrets : FALLBACK_WORKER_SECRETS;
  const hasLiveCheck = Boolean(data?.success && Array.isArray(data.secrets));
  const groups: SecretStatusItem["group"][] = ["email", "ai_metadata", "firebase_fcm", "security_edge"];

  const importanceBadge = (importance: "required" | "recommended" | "optional") => {
    if (importance === "required") {
      return (
        <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold">
          أساسي
        </span>
      );
    }
    if (importance === "recommended") {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
          مستحسن
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-400 text-[10px] font-bold">
        اختياري
      </span>
    );
  };

  return (
    <div className="bg-[#121215] border border-amber-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <KeyRound size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white">
              حالة جميع الأسرار والمتغيرات على Cloudflare Workers (قراءة فقط)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
              تُعرض هنا حالة كل سر فقط (مضبوط / غير مضبوط) بدون إظهار أو حفظ أي قيمة سرية داخل التطبيق أو قاعدة البيانات لحماية حسابك.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="min-h-[42px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 text-zinc-100 text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5 shrink-0"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-amber-400" : "text-amber-400"} />
          <span>{loading ? "جاري الفحص..." : "فحص الحالة الآن"}</span>
        </button>
      </div>

      {/* Quick setup instructions */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 text-xs text-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-black text-amber-300">
            <Info size={14} />
            <span>أين تضيف هذه الأسرار أو تعدّلها؟</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            افتح <strong className="text-zinc-200">Cloudflare Dashboard → Workers & Pages → mod → Settings → Variables and Secrets</strong>، ثم انسخ اسم أي سر من القائمة أدناه وأضف قيمته كـ <strong className="text-zinc-200">Secret</strong>. لا تضع أي سر في متغيرات الواجهة التي تبدأ بـ <code className="text-rose-300 font-mono" dir="ltr">VITE_</code>.
          </p>
        </div>
        <a
          href="https://dash.cloudflare.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[38px] px-3.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-[11px] font-black flex items-center justify-center gap-1.5 shrink-0"
        >
          <span>لوحة Cloudflare</span>
          <ExternalLink size={13} />
        </a>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs font-bold flex items-start gap-2">
          <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Effective feature status summary */}
      {hasLiveCheck && data?.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="text-[10px] text-zinc-500 font-bold block">الأسرار المضبوطة</span>
            <span className="text-lg font-black text-white font-mono tabular-nums mt-0.5 block">
              {data.summary.configuredCount} / {data.summary.totalCount}
            </span>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="text-[10px] text-zinc-500 font-bold block">البريد الإلكتروني</span>
            <span
              className={`text-xs font-black mt-1 inline-flex items-center gap-1 ${
                data.summary.emailEffectiveConfigured ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {data.summary.emailEffectiveConfigured ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {data.summary.emailEffectiveConfigured ? "مضبوط" : "غير مضبوط"}
            </span>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="text-[10px] text-zinc-500 font-bold block">إشعارات FCM</span>
            <span
              className={`text-xs font-black mt-1 inline-flex items-center gap-1 ${
                data.summary.fcmEffectiveConfigured ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {data.summary.fcmEffectiveConfigured ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {data.summary.fcmEffectiveConfigured ? "مضبوط" : "غير مضبوط"}
            </span>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <span className="text-[10px] text-zinc-500 font-bold block">Gemini AI</span>
            <span
              className={`text-xs font-black mt-1 inline-flex items-center gap-1 ${
                data.summary.aiEffectiveConfigured ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {data.summary.aiEffectiveConfigured ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {data.summary.aiEffectiveConfigured ? "مضبوط" : "غير مضبوط"}
            </span>
          </div>
        </div>
      )}

      {/* Cloudflare Worker Secrets Groups */}
      <div className="space-y-4">
        {groups.map((group) => {
          const items = liveSecrets.filter((s) => s.group === group);
          if (!items.length) return null;
          return (
            <div key={group} className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                <h3 className="text-xs font-black text-white flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-cyan-400" />
                  <span>{GROUP_LABELS[group]}</span>
                </h3>
                {hasLiveCheck && (
                  <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                    {items.filter((i) => i.configured).length}/{items.length} مضبوط
                  </span>
                )}
              </div>
              <div className="divide-y divide-zinc-800/60">
                {items.map((item) => (
                  <div key={item.key} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <code className="text-xs font-mono font-bold text-cyan-300 break-all" dir="ltr">
                          {item.key}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyKey(item.key)}
                          title="نسخ اسم السر"
                          className="w-6 h-6 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
                        >
                          {copiedKey === item.key ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        </button>
                        {importanceBadge(item.importance)}
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{item.purpose}</p>
                    </div>
                    <div className="shrink-0">
                      {hasLiveCheck ? (
                        item.configured ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-black">
                            <CheckCircle2 size={13} />
                            مضبوط
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[11px] font-black">
                            <XCircle size={13} />
                            غير مضبوط
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-400 text-[11px] font-bold">
                          بانتظار الفحص
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}

        {/* Node.js-only Backend Reference */}
        <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-3.5 space-y-2">
          <div className="border-b border-zinc-800/80 pb-2">
            <h3 className="text-xs font-black text-zinc-200">
              مرجع إضافي: أسرار خادم Node.js فقط (لا تُقرأ على Cloudflare Workers)
            </h3>
          </div>
          <div className="divide-y divide-zinc-800/50">
            {NODE_ONLY_SECRETS.map((item) => (
              <div key={item.key} className="py-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <code className="text-xs font-mono font-bold text-zinc-300" dir="ltr">
                      {item.key}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyKey(item.key)}
                      title="نسخ اسم المتغير"
                      className="w-6 h-6 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 flex items-center justify-center cursor-pointer"
                    >
                      {copiedKey === item.key ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{item.purpose}</p>
                </div>
                <span className="text-[10px] font-bold text-zinc-500 shrink-0 mt-0.5">Node فقط</span>
              </div>
            ))}
          </div>
        </div>

        {/* Frontend Build Vars Reference */}
        <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-3.5 space-y-2">
          <div className="border-b border-zinc-800/80 pb-2">
            <h3 className="text-xs font-black text-zinc-200">
              مرجع إضافي: متغيرات الواجهة والبناء (GitHub / Vite — عامة وليست أسراراً)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {FRONTEND_BUILD_VARS.map((item) => (
              <div key={item.key} className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800/70">
                <div className="flex items-center justify-between gap-2">
                  <code className="text-[11px] font-mono font-bold text-zinc-300 break-all" dir="ltr">
                    {item.key}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyKey(item.key)}
                    title="نسخ اسم المتغير"
                    className="w-6 h-6 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    {copiedKey === item.key ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                  </button>
                </div>
                <p className="text-[10px] text-zinc-500 mt-0.5 leading-snug">{item.purpose}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {hasLiveCheck && data?.checkedAt && (
        <div className="text-[11px] text-zinc-500 font-semibold text-left">
          آخر فحص: {new Date(data.checkedAt).toLocaleString("ar-EG")}
        </div>
      )}
    </div>
  );
};
