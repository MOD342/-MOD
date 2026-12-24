import { Capacitor } from '@capacitor/core';
import { dispatchNativeSystemNotification } from './systemPermissions';
import { getNotificationPreferences } from './appPreferences';

export interface LegendaryAnimeQuote {
  id: string;
  quoteAr: string;
  characterAr: string;
  animeTitle: string;
  animeId: string;
  accentColor: string;
}

export const LEGENDARY_ANIME_QUOTES: LegendaryAnimeQuote[] = [
  {
    id: 'q-luffy',
    quoteAr: 'لا يهم مدى استحالة الأمر، لا تفقد أبداً شغفك وابتسامتك في وجه العاصفة.',
    characterAr: 'مونكي دي لوفي',
    animeTitle: 'One Piece',
    animeId: '21',
    accentColor: '#FF1744',
  },
  {
    id: 'q-jinwoo',
    quoteAr: 'عندما تقف وحيداً أمام الهاوية، إما أن يبتلعك الظلام أو تصبح أنت سيّد الظلال.',
    characterAr: 'سونغ جين وو',
    animeTitle: 'Solo Leveling',
    animeId: '56163',
    accentColor: '#A855F7',
  },
  {
    id: 'q-ichigo',
    quoteAr: 'إذا كان القدر حجر رحى يسحقنا، فسنحطّمه بنصلنا ونصنع طريقنا بأيدينا.',
    characterAr: 'كوروساكي إيتشيغو',
    animeTitle: 'Bleach: Thousand-Year Blood War',
    animeId: '41467',
    accentColor: '#F59E0B',
  },
  {
    id: 'q-tanjiro',
    quoteAr: 'مهما انكسرت روحك، أشعل قلبك من جديد وانهض، فالضعفاء لا يملكون رفاهية الاستسلام.',
    characterAr: 'كامادو تانجيرو',
    animeTitle: 'Demon Slayer',
    animeId: '38000',
    accentColor: '#10B981',
  },
  {
    id: 'q-isagi',
    quoteAr: 'البطل لا ينتظر الفرصة لتسقط أمامه، بل يلتهم الملعب ويعيد تشكيل الواقع لصالحه.',
    characterAr: 'إيساغي يويتشي',
    animeTitle: 'Blue Lock',
    animeId: '58514',
    accentColor: '#3B82F6',
  },
  {
    id: 'q-subaru',
    quoteAr: 'حتى لو نسي الجميع كم مرة سقطت ونزفت لأجلهم، سأعيد المحاولة حتى أصل للنهاية السعيدة.',
    characterAr: 'ناتسوكي سوبارو',
    animeTitle: 'Re:ZERO',
    animeId: '54857',
    accentColor: '#EC4899',
  },
  {
    id: 'q-naruto',
    quoteAr: 'أنا لا أتراجع عن كلمتي أبداً، هذه هي طريقتي في النينجا.',
    characterAr: 'أوزوماكي ناروتو',
    animeTitle: 'Naruto Shippuden',
    animeId: '1735',
    accentColor: '#F97316',
  },
  {
    id: 'q-eren',
    quoteAr: 'إذا لم تقاتل فلن تنتصر... قاتل، قاتل، قاتل!',
    characterAr: 'إيرين ييغر',
    animeTitle: 'Attack on Titan',
    animeId: '16498',
    accentColor: '#EF4444',
  },
  {
    id: 'q-levi',
    quoteAr: 'لا يوجد خيار صحيح دائماً، لذا اختر الطريق الذي تندم عليه أقل.',
    characterAr: 'ليفاي أكرمان',
    animeTitle: 'Attack on Titan',
    animeId: '16498',
    accentColor: '#64748B',
  },
  {
    id: 'q-zoro',
    quoteAr: 'الندبة على الظهر عار على السيّاف، أما الجروح في الصدر ففخر المحارب.',
    characterAr: 'رورونوا زورو',
    animeTitle: 'One Piece',
    animeId: '21',
    accentColor: '#22C55E',
  },
  {
    id: 'q-itachi',
    quoteAr: 'الناس يعيشون أسرى لما يظنون أنه الحقيقة، ولكن ربما الحقيقة نفسها مجرد وهم.',
    characterAr: 'أوتشيها إيتاتشي',
    animeTitle: 'Naruto Shippuden',
    animeId: '1735',
    accentColor: '#DC2626',
  },
  {
    id: 'q-gojo',
    quoteAr: 'بين السماء والأرض... أنا وحدي الموقّر.',
    characterAr: 'غوجو ساتورو',
    animeTitle: 'Jujutsu Kaisen',
    animeId: '40748',
    accentColor: '#38BDF8',
  },
  {
    id: 'q-edward',
    quoteAr: 'انهض وامشِ للأمام، لديك قدمان سليمتان لتصنع بهما مستقبلك بنفسك.',
    characterAr: 'إدوارد إلريك',
    animeTitle: 'Fullmetal Alchemist: Brotherhood',
    animeId: '5114',
    accentColor: '#EAB308',
  },
  {
    id: 'q-thorfinn',
    quoteAr: 'لا أحد يملك أعداء... لا يوجد أي إنسان يستحق أن يُؤذى.',
    characterAr: 'ثورفين',
    animeTitle: 'Vinland Saga',
    animeId: '37521',
    accentColor: '#14B8A6',
  },
  {
    id: 'q-rengoku',
    quoteAr: 'أشعل قلبك، وتجاوز حدودك... مهما اشتدت العتمة واصل المضي قدماً.',
    characterAr: 'رينغوكو كيوجورو',
    animeTitle: 'Demon Slayer: Mugen Train',
    animeId: '40456',
    accentColor: '#FB923C',
  },
  {
    id: 'q-frieren',
    quoteAr: 'حتى لو كانت رحلة عشر سنوات قصيرة، فإن الذكريات مع الرفاق تدوم للأبد.',
    characterAr: 'فريرين',
    animeTitle: 'Frieren: Beyond Journey’s End',
    animeId: '52991',
    accentColor: '#818CF8',
  },
  {
    id: 'q-light',
    quoteAr: 'الشخص الذي لا يثق بأحد لا يمكنه حماية أي شيء حقيقي.',
    characterAr: 'إل لاوليت',
    animeTitle: 'Death Note',
    animeId: '1535',
    accentColor: '#94A3B8',
  },
  {
    id: 'q-guts',
    quoteAr: 'إن وُلدت مقاتلاً، فتمسّك بسيفك ولا تدع القدر يكتب نهايتك بدلاً منك.',
    characterAr: 'غاتس',
    animeTitle: 'Berserk',
    animeId: '33',
    accentColor: '#B91C1C',
  },
  {
    id: 'q-deku',
    quoteAr: 'البطل الحقيقي هو من يتدخل ليساعد الآخرين حتى لو ارتجفت قدماه خوفاً.',
    characterAr: 'ميدوريا إيزوكو',
    animeTitle: 'My Hero Academia',
    animeId: '31964',
    accentColor: '#34D399',
  },
  {
    id: 'q-hinata',
    quoteAr: 'المستقبل ينتمي دائماً لمن يؤمن بجمال أحلامه ولا يملّ من القفز مجدداً.',
    characterAr: 'هيناتا شويو',
    animeTitle: 'Haikyu!!',
    animeId: '20583',
    accentColor: '#FB7185',
  },
  {
    id: 'q-gintoki',
    quoteAr: 'أفضل أن أعيش رافع الرأس وأخطئ، على أن أموت وأنا أخشى المحاولة.',
    characterAr: 'ساكاتا غينتوكي',
    animeTitle: 'Gintama',
    animeId: '918',
    accentColor: '#60A5FA',
  },
];

const DAILY_QUOTE_NOTIFIED_KEY = 'otaku_daily_quote_notified_day';
const DAILY_QUOTE_SCHEDULED_TOMORROW_KEY = 'otaku_daily_quote_scheduled_day';

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateString(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export function getDailyQuoteIndex(date: Date = new Date()): number {
  const dayKey = getLocalDateKey(date);
  return hashDateString(`otaku_quote:${dayKey}`) % LEGENDARY_ANIME_QUOTES.length;
}

export function getDailyQuote(date: Date = new Date()): LegendaryAnimeQuote {
  return LEGENDARY_ANIME_QUOTES[getDailyQuoteIndex(date)];
}

/**
 * يرسل إشعار اقتباس اليوم مرة واحدة فقط يومياً عند توفر إذن الإشعارات،
 * ويجدول اقتباس الغد تلقائياً على تطبيق Android APK الساعة 9 صباحاً.
 */
export async function maybeTriggerDailyQuoteNotification(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    const prefs = getNotificationPreferences();
    if (!prefs.systemEnabled) return;

    const today = new Date();
    const todayKey = getLocalDateKey(today);
    const isNative = Capacitor.isNativePlatform();

    // 1. Trigger today's quote notification once per calendar day (only if permission is already granted)
    const lastNotifiedDay = localStorage.getItem(DAILY_QUOTE_NOTIFIED_KEY);
    if (lastNotifiedDay !== todayKey) {
      const canNotifyWeb =
        !isNative && typeof Notification !== 'undefined' && Notification.permission === 'granted';
      if (isNative || canNotifyWeb) {
        const quote = getDailyQuote(today);
        const sent = await dispatchNativeSystemNotification({
          id: 940001,
          tag: `daily-quote-${todayKey}`,
          title: `اقتباس اليوم • ${quote.characterAr}`,
          body: `"${quote.quoteAr}" — ${quote.animeTitle}`,
          channel: 'system',
          extra: {
            linkTo: `/anime/${quote.animeId}`,
            type: 'daily_quote',
          },
        });
        if (sent) {
          localStorage.setItem(DAILY_QUOTE_NOTIFIED_KEY, todayKey);
        }
      }
    }

    // 2. Schedule tomorrow's quote at 09:00 AM local time on Capacitor Android APK
    if (isNative) {
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 9, 0, 0, 0);
      const tomorrowKey = getLocalDateKey(tomorrow);
      if (localStorage.getItem(DAILY_QUOTE_SCHEDULED_TOMORROW_KEY) !== tomorrowKey) {
        const nextQuote = getDailyQuote(tomorrow);
        const scheduled = await dispatchNativeSystemNotification({
          id: 940002,
          tag: `daily-quote-${tomorrowKey}`,
          title: `اقتباس اليوم • ${nextQuote.characterAr}`,
          body: `"${nextQuote.quoteAr}" — ${nextQuote.animeTitle}`,
          channel: 'system',
          scheduleAt: tomorrow,
          extra: {
            linkTo: `/anime/${nextQuote.animeId}`,
            type: 'daily_quote',
          },
        });
        if (scheduled) {
          localStorage.setItem(DAILY_QUOTE_SCHEDULED_TOMORROW_KEY, tomorrowKey);
        }
      }
    }
  } catch {
    // Non-critical daily notification helper — never disrupt UI
  }
}
