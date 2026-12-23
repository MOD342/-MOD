import React, { useEffect, useState } from "react";
import { Search, BellRing, Send, Tv, Loader2, Mail, CheckCircle2, AlertCircle, RefreshCw, Copy, Check, Eye, Code2 } from "lucide-react";

import { useAdminDashboard } from "./AdminDashboardContext";
import { useDeviceDisplay } from "../../hooks/useDeviceDisplay";
import { cleanAnimeTitle } from "../../utils/animeTitleCleaner";
import { emailClientService, type EmailServiceStatusResponse } from "../../services/emailClientService";
import { AdminUserPicker } from "./AdminUserPicker";

export const AdminBroadcastTab: React.FC = () => {
  const display = useDeviceDisplay();
  const [recentPickerOpen, setRecentPickerOpen] = useState(false);
  const [loadingRecentEps, setLoadingRecentEps] = useState(false);
  const [recentEpisodesList, setRecentEpisodesList] = useState<any[]>([]);
  const [emailStatus, setEmailStatus] = useState<EmailServiceStatusResponse | null>(null);
  const [loadingEmailStatus, setLoadingEmailStatus] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [sendingCustomEmail, setSendingCustomEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [customEmailTo, setCustomEmailTo] = useState('');
  const [customEmailCategory, setCustomEmailCategory] = useState('إشعار من الإدارة');
  const [customEmailSubject, setCustomEmailSubject] = useState('');
  const [customEmailBody, setCustomEmailBody] = useState('');
  const [customEmailImageUrl, setCustomEmailImageUrl] = useState('');
  const [previewTemplateKind, setPreviewTemplateKind] = useState<'welcome' | 'verification' | 'password_reset'>('welcome');
  const [showAppsScriptGuide, setShowAppsScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const APPS_SCRIPT_CODE = `function fetchInlineBlobSafe(url, fileName) {
  if (!url || !/^https?:\\/\\//i.test(url)) return null;
  try {
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      var blob = res.getBlob();
      var ct = String(blob.getContentType() || '').toLowerCase();
      if (ct.indexOf('image/') === 0) {
        return blob.setName(fileName);
      }
    }
  } catch (err) {}
  return null;
}

function doPost(e) {
  var data = JSON.parse(e.postData.contents || '{}');
  var expected = PropertiesService.getScriptProperties().getProperty('EMAIL_WEBHOOK_SECRET');
  if (expected && data.secret !== expected) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var htmlBody = String(data.html || '');
  var inlineImages = {};
  var iconUrl = String(data.iconUrl || 'https://mod.z-mod342.workers.dev/app_icon.png');
  var iconBlob = fetchInlineBlobSafe(iconUrl, 'otakumod-icon.png');
  if (iconBlob) {
    inlineImages.otakumod_app_icon = iconBlob;
    htmlBody = htmlBody.split(iconUrl).join('cid:otakumod_app_icon');
  }
  if (data.imageUrl) {
    var bannerBlob = fetchInlineBlobSafe(String(data.imageUrl), 'otakumod-banner.jpg');
    if (bannerBlob) {
      inlineImages.otakumod_banner = bannerBlob;
      htmlBody = htmlBody.split(String(data.imageUrl)).join('cid:otakumod_banner');
    }
  }
  var options = {
    htmlBody: htmlBody,
    name: data.senderName || 'اوتاكو MOD'
  };
  if (Object.keys(inlineImages).length > 0) {
    options.inlineImages = inlineImages;
  }
  GmailApp.sendEmail(data.to, data.subject, data.text || '', options);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {}
  };

  const {
    workspace,
    notifTitle,
    setNotifTitle,
    notifBody,
    setNotifBody,
    notifType,
    setNotifType,
    notifImageUrl,
    setNotifImageUrl,
    notifTargetChoice,
    setNotifTargetChoice,
    notifTargetUid,
    setNotifTargetUid,
    interactiveLinkChoice,
    setInteractiveLinkChoice,
    animeSearchQuery,
    setAnimeSearchQuery,
    animeSuggestions,
    setAnimeSuggestions,
    isSearchingAnime,
    selectedNotifAnime,
    setSelectedNotifAnime,
    isSendingNotif,
    handleSendNotification,
    canAccessBroadcast,
    allUsers,
  } = useAdminDashboard();

  const refreshEmailStatus = async () => {
    setLoadingEmailStatus(true);
    try {
      const status = await emailClientService.getAdminEmailStatus();
      setEmailStatus(status);
    } finally {
      setLoadingEmailStatus(false);
    }
  };

  useEffect(() => {
    if (workspace === 'broadcast' && canAccessBroadcast) {
      void refreshEmailStatus();
    }
  }, [workspace, canAccessBroadcast]);

  const handleSendTestEmail = async () => {
    setTestingEmail(true);
    setEmailFeedback(null);
    try {
      const res = await emailClientService.sendAdminTestEmail();
      setEmailFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const handleSendCustomEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customEmailTo.trim() || !customEmailSubject.trim() || !customEmailBody.trim()) {
      setEmailFeedback({ type: 'error', text: 'يرجى تعبئة البريد المستلم والموضوع ونص الرسالة.' });
      return;
    }
    setSendingCustomEmail(true);
    setEmailFeedback(null);
    try {
      const res = await emailClientService.sendAdminCustomEmail({
        to: customEmailTo.trim(),
        subject: customEmailSubject.trim(),
        title: customEmailSubject.trim(),
        body: customEmailBody.trim(),
        categoryLabel: customEmailCategory,
        imageUrl: customEmailImageUrl.trim() || undefined,
      });
      setEmailFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
      if (res.success) {
        setCustomEmailSubject('');
        setCustomEmailBody('');
        setCustomEmailImageUrl('');
      }
    } finally {
      setSendingCustomEmail(false);
    }
  };

  const handleToggleRecentPicker = async () => {
    const nextOpen = !recentPickerOpen;
    setRecentPickerOpen(nextOpen);
    if (!nextOpen || recentEpisodesList.length > 0) return;
    try {
      setLoadingRecentEps(true);
      const res = await fetch('/api/anime/recent?page=1');
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          setRecentEpisodesList(json.data.slice(0, 12));
        }
      }
    } catch {
    } finally {
      setLoadingRecentEps(false);
    }
  };

  const handleApplyRecentEpisode = (ep: any) => {
    const animeObj = typeof ep.animeId === 'object' && ep.animeId !== null ? ep.animeId : null;
    const rawTitle = animeObj?.titleAr || animeObj?.title || ep.title || 'Anime';
    const title = cleanAnimeTitle(rawTitle) || rawTitle;
    const epNumber = String(
      ep.episodeNumber || (ep.title && ep.title.match(/الحلقة\s*(\d+)/)?.[1]) || '1'
    );
    const targetId = String(
      animeObj?._id ||
        animeObj?.id ||
        animeObj?.mal_id ||
        ep.mal_id ||
        (typeof ep.animeId === 'string' ? ep.animeId : '') ||
        ep.okanimeSlug ||
        ''
    );
    const posterUrl =
      animeObj?.posterUrl || ep.posterUrl || ep.thumbnailUrl || animeObj?.thumbnailUrl || '';

    setNotifType('episode');
    setNotifTitle(`🔥 حلقة جديدة: ${title}`);
    setNotifBody(`نزلت الحلقة ${epNumber} من "${title}" الآن بجودة عالية — شاهدها قبل الحرق!`);
    if (posterUrl) setNotifImageUrl(posterUrl);
    if (targetId) {
      setInteractiveLinkChoice('anime');
      setSelectedNotifAnime({
        _id: targetId,
        id: targetId,
        title,
        posterUrl,
      });
      setAnimeSearchQuery(title);
      setAnimeSuggestions([]);
    }
    setRecentPickerOpen(false);
  };

  return (
    <>
        {workspace === 'broadcast' && canAccessBroadcast && (
          <div
            className={`grid grid-cols-1 ${display.isBookPosture ? 'md:grid-cols-2' : 'lg:grid-cols-3'} gap-5`}
            style={display.isBookPosture ? { gap: 'var(--fold-hinge-gap, 28px)' } : undefined}
          >
            {/* Composer Form */}
            <div className={`${display.isBookPosture ? '' : 'lg:col-span-2'} bg-[#121215] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-4`}>
              <div className="border-b border-zinc-800/80 pb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-white">إرسال إشعار تفاعلي</h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    بث تنبيه لجميع المستخدمين أو لعضو محدد مع إمكانية ربطه بأنمي أو صفحة داخلية
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleRecentPicker}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-amber-400 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Tv size={14} />
                  <span>تعبئة من أحدث الحلقات</span>
                </button>
              </div>

              {recentPickerOpen && (
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-zinc-300">اختر حلقة لتجهيز إشعار فوري لها:</span>
                    <button
                      type="button"
                      onClick={() => setRecentPickerOpen(false)}
                      className="text-[11px] text-zinc-500 hover:text-white font-bold cursor-pointer"
                    >
                      إغلاق
                    </button>
                  </div>
                  {loadingRecentEps ? (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 size={14} className="animate-spin text-[#FF1744]" />
                      <span>جاري جلب أحدث الحلقات...</span>
                    </div>
                  ) : recentEpisodesList.length === 0 ? (
                    <div className="py-3 text-center text-xs text-zinc-500">لا توجد حلقات حديثة متاحة حالياً</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto">
                      {recentEpisodesList.map((ep, idx) => {
                        const animeObj = typeof ep.animeId === 'object' && ep.animeId !== null ? ep.animeId : null;
                        const epTitle = cleanAnimeTitle(animeObj?.titleAr || animeObj?.title || ep.title || 'Anime');
                        const epNum = ep.episodeNumber || (ep.title && ep.title.match(/الحلقة\s*(\d+)/)?.[1]) || '1';
                        const poster = animeObj?.posterUrl || ep.posterUrl || ep.thumbnailUrl || '';
                        return (
                          <button
                            type="button"
                            key={`admin-rec-ep-${ep._id || idx}-${idx}`}
                            onClick={() => handleApplyRecentEpisode(ep)}
                            className="flex items-center gap-2.5 p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800/80 text-right transition cursor-pointer"
                          >
                            {poster && (
                              <img
                                src={poster}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{epTitle}</div>
                              <div className="text-[10px] font-bold text-[#FF1744]">الحلقة {epNum}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Target Audience */}
              <div className={`grid ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-2'} gap-2 bg-zinc-950 p-1.5 rounded-xl border border-zinc-800`}>
                <button
                  type="button"
                  onClick={() => setNotifTargetChoice('all')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    notifTargetChoice === 'all' ? 'bg-[#FF1744] text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  بث عام لجميع الأعضاء
                </button>
                <button
                  type="button"
                  onClick={() => setNotifTargetChoice('specific')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    notifTargetChoice === 'specific' ? 'bg-[#FF1744] text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  إرسال لعضو محدد
                </button>
              </div>

              {notifTargetChoice === 'specific' && (
                <AdminUserPicker
                  users={allUsers || []}
                  value={notifTargetUid}
                  onChange={(val) => setNotifTargetUid(val)}
                  label="اختر العضو المستلم (بالاسم أو @username أو البريد أو UID)"
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">عنوان الإشعار</label>
                  <input
                    type="text"
                    value={notifTitle}
                    onChange={e => setNotifTitle(e.target.value)}
                    placeholder="مثال: حلقة جديدة متوفرة الآن"
                    className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">تصنيف الإشعار</label>
                  <select
                    value={notifType}
                    onChange={e => setNotifType(e.target.value)}
                    className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-zinc-600"
                  >
                    <option value="system">تنبيه نظام</option>
                    <option value="episode">حلقة جديدة</option>
                    <option value="anime">أنمي جديد</option>
                    <option value="manga">مانجا / مانهوا جديدة</option>
                    <option value="tournament">بطولة وفعاليات</option>
                    <option value="reward">مكافآت وجوائز</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 font-bold mb-1">محتوى الإشعار</label>
                <textarea
                  rows={3}
                  value={notifBody}
                  onChange={e => setNotifBody(e.target.value)}
                  placeholder="اكتب نص الإشعار..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-zinc-600 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">وجهة الانتقال عند النقر</label>
                  <select
                    value={interactiveLinkChoice}
                    onChange={e => {
                      setInteractiveLinkChoice(e.target.value as any);
                      setSelectedNotifAnime(null);
                      setAnimeSearchQuery('');
                      setAnimeSuggestions([]);
                    }}
                    className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-zinc-600"
                  >
                    <option value="none">بدون انتقال</option>
                    <option value="anime">صفحة أنمي محدد</option>
                    <option value="recent_episodes">أحدث الحلقات</option>
                    <option value="manga_hub">قسم المانجا والمانهوا</option>
                    <option value="rewards">صفحة الجوائز والمكافآت</option>
                    <option value="games">ساحة الألعاب</option>
                    <option value="leaderboard">قائمة المتصدرين</option>
                    <option value="community">منتدى المجتمع</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">رابط صورة مرفقة (اختياري)</label>
                  <input
                    type="text"
                    value={notifImageUrl}
                    onChange={e => setNotifImageUrl(e.target.value)}
                    placeholder="https://..."
                    dir="ltr"
                    className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                  />
                </div>
              </div>

              {/* Working Anime Search Linker */}
              {interactiveLinkChoice === 'anime' && (
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                  <label className="block text-[11px] text-zinc-300 font-bold">
                    ابحث عن الأنمي لربط الإشعار به (بالعربية أو الإنجليزية)
                  </label>
                  {!selectedNotifAnime ? (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                        <input
                          type="text"
                          value={animeSearchQuery}
                          onChange={e => setAnimeSearchQuery(e.target.value)}
                          placeholder="اكتب اسم الأنمي..."
                          className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                        />
                      </div>

                      {animeSearchQuery.trim().length >= 2 && (
                        <div className="bg-zinc-900 border border-zinc-800 rounded-xl max-h-48 overflow-y-auto divide-y divide-zinc-800/60">
                          {isSearchingAnime ? (
                            <div className="py-4 text-center text-xs text-zinc-400">جاري البحث...</div>
                          ) : animeSuggestions.length > 0 ? (
                            animeSuggestions.map((a, idx) => (
                              <button
                                type="button"
                                key={`notif-sug-${a._id || idx}-${idx}`}
                                onClick={() => {
                                  setSelectedNotifAnime(a);
                                  setAnimeSearchQuery(a.title);
                                  setAnimeSuggestions([]);
                                }}
                                className="w-full min-h-[52px] p-2.5 hover:bg-zinc-800 flex items-center gap-2.5 text-right cursor-pointer transition"
                              >
                                <img
                                  src={a.posterUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                                />
                                <span className="text-xs font-bold text-white truncate">{a.title}</span>
                              </button>
                            ))
                          ) : (
                            <div className="py-4 text-center text-xs text-zinc-500">لا توجد نتائج مطابقة</div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between bg-zinc-900 border border-emerald-500/30 p-2.5 rounded-xl">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={selectedNotifAnime.posterUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-12 rounded object-cover shrink-0"
                        />
                        <span className="text-xs font-bold text-emerald-400 truncate">{selectedNotifAnime.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedNotifAnime(null);
                          setAnimeSearchQuery('');
                        }}
                        className="min-h-[44px] px-3 text-xs text-rose-400 font-bold cursor-pointer hover:text-rose-300"
                      >
                        تغيير
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleSendNotification}
                disabled={
                  isSendingNotif ||
                  !notifTitle.trim() ||
                  !notifBody.trim() ||
                  (interactiveLinkChoice === 'anime' && !selectedNotifAnime)
                }
                className="w-full min-h-[48px] bg-[#FF1744] hover:bg-rose-600 disabled:opacity-40 text-white font-black py-3 rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Send size={14} />
                <span>{isSendingNotif ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}</span>
              </button>
            </div>

            {/* Live Notification Card Preview */}
            <div className="bg-[#121215] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-4 h-fit">
              <div className="border-b border-zinc-800/80 pb-3">
                <h3 className="text-sm font-black text-white">معاينة حية للإشعار</h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">كيف سيظهر الإشعار في صفحة إشعارات العضو</p>
              </div>

              <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-3.5 flex items-start gap-3">
                {notifImageUrl || selectedNotifAnime?.posterUrl ? (
                  <img
                    src={notifImageUrl || selectedNotifAnime?.posterUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-11 h-14 rounded-xl object-cover shrink-0 bg-neutral-900 border border-neutral-800"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-[#FF1744]/10 border border-[#FF1744]/20 flex items-center justify-center text-[#FF1744] shrink-0">
                    <BellRing size={18} />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {notifTitle.trim() || 'عنوان الإشعار يظهر هنا'}
                    </span>
                    <span className="text-[10px] text-[#FF1744] font-bold shrink-0">جديد · الآن</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-relaxed line-clamp-3">
                    {notifBody.trim() || 'محتوى الرسالة التنبيهية سيظهر هنا بنفس تنسيق صفحة الإشعارات.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Dedicated App Gmail Dispatch Card */}
            <div className={`${display.isBookPosture ? '' : 'lg:col-span-3'} bg-[#121215] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-4`}>
              <div className="border-b border-zinc-800/80 pb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FF1744]/10 border border-[#FF1744]/25 text-[#FF1744] flex items-center justify-center shrink-0">
                    <Mail size={16} />
                  </div>
                  <div>
                    <h2 className="text-sm font-black text-white">بريد التطبيق الرسمي المخصص (Gmail)</h2>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      رسائل الترحيب التلقائية، التحقق، استعادة كلمة المرور، والتنبيهات البريدية المخصصة
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={refreshEmailStatus}
                    disabled={loadingEmailStatus}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={loadingEmailStatus ? 'animate-spin' : ''} />
                    <span>تحديث الحالة</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSendTestEmail}
                    disabled={testingEmail}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#FF1744]/15 hover:bg-[#FF1744]/25 border border-[#FF1744]/40 text-xs font-black text-rose-300 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Send size={13} />
                    <span>{testingEmail ? 'جاري الإرسال...' : 'إرسال بريد تجريبي لحسابي'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[11px] text-zinc-400 font-bold">حالة ربط Gmail بالخادم</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs font-black">
                    {emailStatus?.configured ? (
                      <>
                        <CheckCircle2 size={14} className="text-emerald-400" />
                        <span className="text-emerald-400">مفعل وجاهز للإرسال</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle size={14} className="text-amber-400" />
                        <span className="text-amber-300">غير مربوط على Cloudflare Workers</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[11px] text-zinc-400 font-bold">البريد المرسِل المخصص</div>
                  <div className="mt-1 text-xs font-black text-white font-mono truncate" dir="ltr">
                    {emailStatus?.senderEmail || emailStatus?.maskedSenderEmail || 'غير محدد بعد'}
                  </div>
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[11px] text-zinc-400 font-bold">رسائل التحقق واستعادة المرور</div>
                  <div className="mt-1 text-xs font-bold text-zinc-200">
                    {emailStatus?.supportsCustomAuthLinks
                      ? 'قوالب التطبيق المخصصة عبر Gmail'
                      : 'بوابة Firebase + ترحيب وتنبيهات Gmail'}
                  </div>
                </div>
              </div>

              {!emailStatus?.configured && !loadingEmailStatus && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 text-xs text-amber-100 space-y-2">
                  <div className="font-black flex items-center gap-1.5 text-amber-300">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>سبب عدم عمل البريد الإلكتروني حالياً:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-100/90">
                    المنصة تعمل على <strong>Cloudflare Workers</strong>، وهذا النوع من الاستضافة لا يدعم إرسال SMTP مباشر عبر{' '}
                    <code className="font-mono bg-black/30 px-1 rounded">GMAIL_USER</code> و{' '}
                    <code className="font-mono bg-black/30 px-1 rounded">GMAIL_APP_PASSWORD</code>.
                    لتفعيل الإرسال فوراً مجاناً: افتح كود <strong>Google Apps Script</strong> بالأسفل، انشره كـ Web App من حساب Gmail الخاص بالتطبيق، ثم أضف رابطه كسرّ باسم{' '}
                    <code className="font-mono bg-black/30 px-1 rounded">EMAIL_WEBHOOK_URL</code> في إعدادات Cloudflare Workers (أو اربط <code className="font-mono bg-black/30 px-1 rounded">BACKEND_API_URL</code> لخادم Node).
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAppsScriptGuide(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-black text-[11px] font-black cursor-pointer hover:bg-amber-300 transition"
                  >
                    <Code2 size={13} />
                    <span>عرض كود الربط وخطوات التفعيل</span>
                  </button>
                </div>
              )}

              {emailFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                    emailFeedback.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {emailFeedback.type === 'success' ? (
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  )}
                  <span>{emailFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleSendCustomEmail} className="space-y-3 pt-1">
                <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3">
                  <AdminUserPicker
                    users={allUsers || []}
                    value={customEmailTo}
                    onChange={(val) => setCustomEmailTo(val)}
                    mode="email"
                    label="اختيار المستلم من الأعضاء (اختياري) أو اكتب البريد مباشرة بالأسفل"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-bold mb-1">البريد الإلكتروني للمستلم</label>
                    <input
                      type="email"
                      dir="ltr"
                      value={customEmailTo}
                      onChange={(e) => setCustomEmailTo(e.target.value)}
                      placeholder="member@gmail.com"
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-zinc-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-bold mb-1">تصنيف الرسالة</label>
                    <select
                      value={customEmailCategory}
                      onChange={(e) => setCustomEmailCategory(e.target.value)}
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-zinc-600"
                    >
                      <option value="إشعار من الإدارة">إشعار من الإدارة</option>
                      <option value="ترحيب ومكافآت">ترحيب ومكافآت</option>
                      <option value="بطولة وفعاليات">بطولة وفعاليات</option>
                      <option value="تحديث أمني">تحديث أمني</option>
                      <option value="تنبيه إصدار جديد">تنبيه إصدار جديد</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-bold mb-1">عنوان البريد (Subject)</label>
                    <input
                      type="text"
                      value={customEmailSubject}
                      onChange={(e) => setCustomEmailSubject(e.target.value)}
                      placeholder="مثال: هديتك الخاصة في اوتاكو MOD"
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">رابط صورة مرفقة في البريد (اختياري)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={customEmailImageUrl}
                    onChange={(e) => setCustomEmailImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 font-bold mb-1">نص الرسالة البريدية</label>
                  <textarea
                    rows={3}
                    value={customEmailBody}
                    onChange={(e) => setCustomEmailBody(e.target.value)}
                    placeholder="اكتب محتوى الرسالة التي ستصل لبريد العضو بتصميم اوتاكو MOD..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-zinc-600 resize-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-500">
                    تُحفظ بيانات اعتماد Gmail (GMAIL_USER و GMAIL_APP_PASSWORD) بأمان في متغيرات الخادم فقط.
                  </span>
                  <button
                    type="submit"
                    disabled={sendingCustomEmail || !customEmailTo.trim() || !customEmailSubject.trim() || !customEmailBody.trim()}
                    className="min-h-[42px] px-5 rounded-xl bg-[#FF1744] hover:bg-rose-600 disabled:opacity-40 text-white text-xs font-black transition cursor-pointer flex items-center gap-2"
                  >
                    <Mail size={14} />
                    <span>{sendingCustomEmail ? 'جاري الإرسال...' : 'إرسال رسالة بريدية الآن'}</span>
                  </button>
                </div>
              </form>

              {/* Branded Template Preview + Cloudflare Apps Script Bridge */}
              <div className="border-t border-zinc-800/80 pt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-white">
                    <Eye size={14} className="text-sky-400" />
                    <span>معاينة قوالب هوية التطبيق (الترحيب، التحقق، والاستعادة)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'welcome', label: 'قالب الترحيب' },
                        { id: 'verification', label: 'تأكيد البريد' },
                        { id: 'password_reset', label: 'استعادة المرور' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewTemplateKind(tab.id)}
                        className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          previewTemplateKind === tab.id
                            ? 'bg-[#FF1744] text-white'
                            : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowAppsScriptGuide((prev) => !prev)}
                      className="min-h-[34px] px-3 rounded-lg text-[11px] font-bold bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Code2 size={13} />
                      <span>كود ربط Cloudflare Workers بـ Gmail</span>
                    </button>
                  </div>
                </div>

                {showAppsScriptGuide && (
                  <div className="bg-zinc-950 border border-sky-500/25 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-white">
                          ربط Cloudflare Workers مباشرة بحساب otakumod.app@gmail.com (بدون خادم Node)
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          افتح script.google.com بحساب otakumod.app@gmail.com، الصق الكود، انشره كـ Web App، ثم أضف الرابط في Cloudflare كـ EMAIL_WEBHOOK_URL.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyAppsScript}
                        className="min-h-[34px] px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedScript ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                        <span>{copiedScript ? 'تم النسخ' : 'نسخ الكود'}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="p-3 rounded-xl bg-[#07070c] border border-zinc-800 text-[11px] text-sky-200 font-mono overflow-x-auto leading-relaxed"
                    >
                      {APPS_SCRIPT_CODE}
                    </pre>
                  </div>
                )}

                {/* Visual Live Preview of the Branded Email Card */}
                <div className="bg-[#06060b] border border-zinc-800/90 rounded-2xl p-3 sm:p-5">
                  <div className="max-w-xl mx-auto bg-[#0e0e16] border border-[#232336] rounded-3xl overflow-hidden shadow-2xl">
                    <div
                      className="h-1"
                      style={{ background: 'linear-gradient(90deg, #FF1744 0%, #38bdf8 100%)' }}
                    />
                    <div
                      className="p-4 sm:p-5 border-b border-[#222234] flex items-center justify-between gap-3"
                      style={{ background: 'linear-gradient(135deg, #19101d 0%, #0f1320 55%, #0e0e16 100%)' }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src="./app_icon.png"
                          alt="شعار اوتاكو MOD"
                          className="w-12 h-12 rounded-2xl border-2 border-[#FF1744]/50 object-cover shrink-0 bg-[#151520]"
                        />
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-black text-white truncate">اوتاكو MOD</div>
                          <div className="text-[11px] text-slate-400 font-semibold truncate">
                            منصة الأنمي والمانجا والمانهوا
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-extrabold border shrink-0 ${
                          previewTemplateKind === 'verification'
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : previewTemplateKind === 'password_reset'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-[#FF1744]/15 border-[#FF1744]/40 text-rose-300'
                        }`}
                      >
                        {previewTemplateKind === 'welcome'
                          ? 'رسالة ترحيب'
                          : previewTemplateKind === 'verification'
                          ? 'توثيق البريد'
                          : 'استعادة الحساب'}
                      </span>
                    </div>

                    <div className="p-5 space-y-3.5 text-right">
                      <div>
                        <h4 className="text-base font-black text-white">
                          {previewTemplateKind === 'welcome'
                            ? 'مرحباً بك في عالم اوتاكو MOD!'
                            : previewTemplateKind === 'verification'
                            ? 'تأكيد ملكية البريد الإلكتروني'
                            : 'إعادة تعيين كلمة المرور'}
                        </h4>
                        <div className="text-[11px] font-bold text-sky-400 mt-1">
                          {previewTemplateKind === 'welcome'
                            ? 'رحلتك في عالم الأنمي والمانجا تبدأ الآن'
                            : previewTemplateKind === 'verification'
                            ? 'خطوة واحدة لتفعيل كامل حماية الحساب'
                            : 'استعد وصولك إلى حسابك بأمان'}
                        </div>
                      </div>

                      <p className="text-xs text-zinc-200 font-bold">أهلاً بك يا صديقنا الأوتاكو،</p>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {previewTemplateKind === 'welcome'
                          ? 'يسعدنا انضمامك إلى عائلة اوتاكو MOD! أصبح حسابك مفعلاً الآن لمزامنة مكتبتك المفضلة، حفظ الحلقات والفصول، والوصول إليها من أي جهاز.'
                          : previewTemplateKind === 'verification'
                          ? 'لتأكيد ملكية بريدك الإلكتروني وتفعيل ميزات الأمان الكاملة والمزامنة السحابية لحسابك في اوتاكو MOD، اضغط على الزر التالي:'
                          : 'تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في اوتاكو MOD. اضغط على الزر أدناه لاختيار كلمة مرور جديدة وقوية:'}
                      </p>

                      {previewTemplateKind === 'welcome' && (
                        <div className="space-y-2 pt-1">
                          {[
                            { n: '01', t: 'مكتبة سحابية متزامنة', d: 'حفظ الحلقات وفصول المانجا والقوائم تلقائياً.' },
                            { n: '02', t: 'ساحة التحديات والمكافآت', d: 'جمع نقاط XP والعملات وفتح الأوسمة والألقاب.' },
                          ].map((f) => (
                            <div
                              key={f.n}
                              className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#13131f] border border-[#26263b]"
                            >
                              <div className="w-7 h-7 rounded-lg bg-[#FF1744]/15 border border-[#FF1744]/35 text-rose-300 text-[11px] font-black flex items-center justify-center shrink-0">
                                {f.n}
                              </div>
                              <div>
                                <div className="text-xs font-bold text-white">{f.t}</div>
                                <div className="text-[11px] text-zinc-400">{f.d}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 text-center">
                        <span
                          className={`inline-block px-6 py-2.5 rounded-xl text-xs font-black text-white shadow-lg ${
                            previewTemplateKind === 'verification'
                              ? 'bg-emerald-600'
                              : previewTemplateKind === 'password_reset'
                              ? 'bg-amber-600'
                              : 'bg-[#FF1744]'
                          }`}
                        >
                          {previewTemplateKind === 'welcome'
                            ? 'ابدأ المشاهدة والقراءة الآن'
                            : previewTemplateKind === 'verification'
                            ? 'تأكيد البريد الإلكتروني الآن'
                            : 'تعيين كلمة مرور جديدة'}
                        </span>
                      </div>
                    </div>

                    <div className="px-5 py-3 bg-[#09090f] border-t border-[#1e1e2c] text-center text-[11px] text-zinc-500">
                      © {new Date().getFullYear()} اوتاكو MOD • جميع الحقوق محفوظة
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
    </>
  );
};
