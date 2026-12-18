export const APP_NAME = 'اوتاكو MOD';
export const APP_VERSION = '2.7.0';
export const APP_RELEASE_DATE = '2026-12-18';
export const APP_SIGNATURE = 'MOD-342';
export const PACKAGE_ID = 'com.otakumod.app';
export const DEVELOPER_EMAIL = '342.mod@gmail.com';

export interface AppReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export const APP_LATEST_RELEASE: AppReleaseNote = {
  version: APP_VERSION,
  date: APP_RELEASE_DATE,
  title: 'تحديث الاستقرار وتطوير العرض والتفاصيل',
  highlights: [
    'إصلاح أسماء وصور قسم أحدث الحلقات وإلغاء بطاقات «Anime» والمطابقات الخاطئة في الخادم والبديل السريع.',
    'تحسين استقرار تحميل تفاصيل الأنمي والمانجا وتسريع التحويل بين المصادر مع حماية ضد الانقطاع أو بطء الخادم.',
    'إعادة ضبط حجم بوستر العمل على الشاشات الكبيرة ليبقى داخل حدود الغلاف بتوازن بصري أنيق، وتمديده بسلاسة على الهواتف.',
    'تطوير قسم أحدث الفصول للمانجا والمانهو والمانها مع منع التكرار وعرض أحدث الفصول العربية.',
    'إزالة ترتيب المشاهدة/القراءة المكرر من تفاصيل العمل وتوحيد جودة البوسترات عالية الدقة.',
  ],
};
