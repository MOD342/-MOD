export const APP_NAME = 'اوتاكو MOD';
export const APP_VERSION = '2.7.1';
export const APP_RELEASE_DATE = '2027-01-02';
export const APP_SIGNATURE = 'MOD-342';
export const PACKAGE_ID = 'com.otakuhub.app';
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
  title: 'إصلاح دقة البيانات والإشعارات ومصادر المانجا والأنمي',
  highlights: [
    'منع تداخل الأعمال القادمة وإعادات الإنتاج (مثل The One Piece) مع السلاسل الأصلية وحماية حالة العرض والتقييم وعدد الحلقات.',
    'تنظيف توسعة العلاقات المرتبطة لمنع احتساب مواسم خاطئة من الفروع البديلة.',
    'تحسين استخراج صفحات المانجا وتحديث فحص الأذونات والمرايا داخل شاشة التشخيص.',
    'إزالة الاعتماد على خادم Jikan المتوقف لتسريع الاستجابة ومنع المهل الزمنية الفاشلة.',
    'تنظيم إشعارات النظام والتطبيق وتبسيط نصوص الحلقات والفصول الجديدة.',
  ],
};
