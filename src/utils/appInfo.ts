export const APP_NAME = 'اوتاكو MOD';
export const APP_VERSION = '2.7.0';
export const APP_RELEASE_DATE = '2026-12-31';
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
  title: 'تحديث الصور والتحميل والمجتمع والمظهر والسياسات',
  highlights: [
    'إصلاح صور النصف الثاني من «أحدث الحلقات» و«أحدث الفصول» عبر توسيع مطابقة الأغلفة ودعم استخراج الصور الكسولة.',
    'تفعيل زر «عرض المزيد» داخل تبويب «أحدث الفصول» مع جلب الصفحات التالية ومنع تكرار الفصول.',
    'ترقية المجتمع التفاعلي بإضافة تبويبات (عام / المتابَعون / المحفوظات)، الفرز والبحث المباشر، الردود المتداخلة والإعجابات، وحظر الأعضاء والإبلاغ عن التعليقات.',
    'مراجعة وتحسين الوضع النهاري ووضع أموليد وتغطية جميع الأسطح والنوافذ المنبثقة وحالات التمرير لتباين أوضح.',
    'تحديث سياسة الخصوصية، اتفاقية الاستخدام، أمان البيانات، وصفحة عن التطبيق لتعكس الإعلانات والمزايا الحالية بشفافية كاملة.',
  ],
};
