import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Download,
  Loader2,
  Search,
  Trophy,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  type AnimeEntry,
  type CustomList,
  type MainListStatus,
  getAnimeRewards,
  getCustomListColorOption,
} from '../../services/listService';
import ViewportPortal from '../ViewportPortal';
import ContainedArtwork from '../ContainedArtwork';

export interface MainListOption {
  id: MainListStatus;
  label: string;
  icon: React.ElementType;
  color: string;
}

export interface AnimeDetailsModalsProps {
  anime: any;
  animeDisplayTitle: string;
  user: any;
  selectedPhoto: string | null;
  setSelectedPhoto: (url: string | null) => void;
  downloadingPhoto: boolean;
  photoDownloadFeedback: string | null;
  handleDownloadImage: (url: string) => void;
  showAddRecModal: boolean;
  setShowAddRecModal: (open: boolean) => void;
  handleAddRec: (e: React.FormEvent) => void;
  selectedRecAnime: any;
  setSelectedRecAnime: (val: any) => void;
  recSearchQuery: string;
  setRecSearchQuery: (val: string) => void;
  recSearchResults: any[];
  setRecSearchResults: (val: any[]) => void;
  searchingRecs: boolean;
  isAnimeAlreadyRecommended: (id: any, title: string) => boolean;
  recReason: string;
  setRecReason: (val: string) => void;
  submittingRec: boolean;
  showListModal: boolean;
  setShowListModal: (open: boolean) => void;
  mainLists: MainListOption[];
  userEntry: AnimeEntry | null;
  isAnimeOngoingOrUpcoming: boolean;
  handleUpdateStatus: (status: MainListStatus) => void;
  customLists: CustomList[];
  handleToggleCustomList: (listId: string) => void;
  newListName: string;
  setNewListName: (val: string) => void;
  creatingCustomList: boolean;
  handleCreateAndToggleList: (e: React.FormEvent) => void;
  showCelebration: boolean;
  setShowCelebration: (open: boolean) => void;
  celebrationDetails: { coins: number; xp: number } | null;
  setCelebrationDetails: (val: { coins: number; xp: number } | null) => void;
  showQuizModal: boolean;
  setShowQuizModal: (open: boolean) => void;
  pendingUpdate: { status?: MainListStatus; watchedEpisodes?: number[] } | null;
  setPendingUpdate: (val: { status?: MainListStatus; watchedEpisodes?: number[] } | null) => void;
  quizLoading: boolean;
  currentSeasonNumber: number;
  quizError: string;
  fetchQuiz: () => void;
  quizData: any;
  setQuizData: (val: any) => void;
  setQuizError: (val: string) => void;
  executeStatusUpdate: (opts: any) => void;
  confirmDeleteRecId: string | null;
  setConfirmDeleteRecId: (id: string | null) => void;
  deletingRec: boolean;
  executeDeleteRec: () => void;
}

export default function AnimeDetailsModals({
  anime,
  animeDisplayTitle,
  user,
  selectedPhoto,
  setSelectedPhoto,
  downloadingPhoto,
  photoDownloadFeedback,
  handleDownloadImage,
  showAddRecModal,
  setShowAddRecModal,
  handleAddRec,
  selectedRecAnime,
  setSelectedRecAnime,
  recSearchQuery,
  setRecSearchQuery,
  recSearchResults,
  setRecSearchResults,
  searchingRecs,
  isAnimeAlreadyRecommended,
  recReason,
  setRecReason,
  submittingRec,
  showListModal,
  setShowListModal,
  mainLists,
  userEntry,
  isAnimeOngoingOrUpcoming,
  handleUpdateStatus,
  customLists,
  handleToggleCustomList,
  newListName,
  setNewListName,
  creatingCustomList,
  handleCreateAndToggleList,
  showCelebration,
  setShowCelebration,
  celebrationDetails,
  setCelebrationDetails,
  showQuizModal,
  setShowQuizModal,
  pendingUpdate,
  setPendingUpdate,
  quizLoading,
  currentSeasonNumber,
  quizError,
  fetchQuiz,
  quizData,
  setQuizData,
  setQuizError,
  executeStatusUpdate,
  confirmDeleteRecId,
  setConfirmDeleteRecId,
  deletingRec,
  executeDeleteRec,
}: AnimeDetailsModalsProps) {
  return (
    <ViewportPortal>
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedPhoto(null)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="theme-keep-dark fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-3xl w-full flex flex-col items-center gap-3 bg-transparent animate-fadeIn text-right"
              dir="rtl"
            >
              <div className="w-full flex items-center justify-between gap-3 px-1">
                <span className="text-xs sm:text-sm font-bold text-neutral-200 truncate">
                  {animeDisplayTitle || anime.title}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  aria-label="إغلاق"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-neutral-900 text-neutral-300 hover:text-white hover:bg-red-500/10 hover:border-red-500/20 transition cursor-pointer shrink-0 shadow-md"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="w-full max-h-[75vh] flex items-center justify-center rounded-2xl overflow-hidden bg-neutral-950/75 shadow-2xl relative select-none p-1">
                <img
                  src={selectedPhoto}
                  alt="Magnified Anime"
                  className="max-h-[72vh] w-auto max-w-full rounded-xl object-contain pointer-events-none shadow-2xl"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="flex flex-col items-center gap-2 w-full justify-center">
                <button
                  type="button"
                  onClick={() => handleDownloadImage(selectedPhoto)}
                  className="bg-[#FF1744] hover:bg-rose-600 active:scale-95 text-white font-black text-xs py-3 px-6 rounded-xl transition flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,23,68,0.45)] cursor-pointer select-none"
                >
                  {downloadingPhoto ? (
                    <Loader2 size={15} className="animate-spin text-white" />
                  ) : (
                    <Download size={15} />
                  )}
                  <span>تنزيل الصورة بأقصى دقة جودة</span>
                </button>
                {photoDownloadFeedback && (
                  <p
                    className={`text-xs font-bold px-3 py-1.5 rounded-lg ${
                      photoDownloadFeedback.includes('تعذر')
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {photoDownloadFeedback}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {showAddRecModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAddRecModal(false)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-app-surface rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
            >
              <div className="flex justify-between items-center p-4 border-b border-neutral-800 shrink-0">
                <h3 className="font-black text-white text-base">إضافة توصية</h3>
                <button
                  type="button"
                  onClick={() => setShowAddRecModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-neutral-800 text-neutral-400 hover:text-white hover:bg-[#FF1744] transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleAddRec} className="p-4 space-y-4 overflow-y-auto flex-1">
                <div className="bg-app-surface rounded-xl p-2.5 flex items-center gap-2.5">
                  {anime.posterUrl && (
                    <ContainedArtwork
                      src={anime.posterUrl}
                      alt={anime.title}
                      className="w-9 h-12 rounded-lg shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] text-neutral-400 font-bold block">توصية لمحبي هذا الأنمي:</span>
                    <p className="text-xs font-black text-white truncate">{anime.title}</p>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-neutral-400 font-bold mb-1.5 block">ابحث عن الأنمي المشابه الذي تقترحه</label>
                  {!selectedRecAnime ? (
                    <div className="space-y-2">
                      <div className="relative">
                        <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
                          {searchingRecs ? <Loader2 size={16} className="text-[#FF1744] animate-spin" /> : <Search size={16} className="text-neutral-500" />}
                        </div>
                        <input
                          type="text"
                          value={recSearchQuery}
                          onChange={(e) => setRecSearchQuery(e.target.value)}
                          placeholder="اكتب اسم الأنمي بالعربية أو الإنجليزية..."
                          className="w-full bg-app-surface border border-neutral-700 rounded-xl pr-10 pl-8 py-2.5 text-white text-xs font-bold focus:border-[#FF1744] outline-none transition"
                        />
                        {recSearchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecSearchQuery('');
                              setRecSearchResults([]);
                            }}
                            className="absolute inset-y-0 left-2.5 flex items-center text-neutral-500 hover:text-white"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {recSearchQuery.trim().length >= 2 && (
                        <div className="bg-app-surface rounded-xl max-h-56 overflow-y-auto overscroll-contain divide-y divide-neutral-800/60 shadow-inner">
                          {searchingRecs && recSearchResults.length === 0 ? (
                            <div className="flex items-center justify-center gap-2 py-6 text-xs text-neutral-400 font-bold">
                              <Loader2 size={15} className="animate-spin text-[#FF1744]" />
                              <span>جاري البحث عن الأنمي...</span>
                            </div>
                          ) : recSearchResults.length > 0 ? (
                            recSearchResults.map((res, sIdx) => {
                              const resId = res._id || res.id;
                              const alreadyAdded = isAnimeAlreadyRecommended(resId, res.title);
                              return (
                                <button
                                  type="button"
                                  disabled={alreadyAdded}
                                  key={`${res._id || ''}-${sIdx}`}
                                  onClick={() => {
                                    if (alreadyAdded) return;
                                    setSelectedRecAnime(res);
                                    setRecSearchResults([]);
                                    setRecSearchQuery(res.title);
                                  }}
                                  className={`w-full flex items-center gap-3 p-2.5 transition text-right ${
                                    alreadyAdded
                                      ? 'opacity-50 cursor-not-allowed bg-neutral-900/50'
                                      : 'hover:bg-neutral-800/80 active:bg-neutral-800 cursor-pointer'
                                  }`}
                                >
                                  <ContainedArtwork
                                    src={res.posterUrl}
                                    alt={res.title}
                                    className="w-9 h-12 rounded-lg shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-white line-clamp-1">{res.title}</p>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      {alreadyAdded ? (
                                        <span className="text-[10px] text-amber-400 font-bold">موصى به بالفعل</span>
                                      ) : res.status ? (
                                        <span className="text-[10px] text-neutral-400 font-semibold">{res.status}</span>
                                      ) : null}
                                    </div>
                                  </div>
                                </button>
                              );
                            })
                          ) : !searchingRecs ? (
                            <div className="py-5 text-center text-xs text-neutral-500 font-bold">
                              لم يتم العثور على نتائج مطابقة
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between bg-app-surface rounded-xl p-2.5 shrink-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <ContainedArtwork src={selectedRecAnime.posterUrl} alt={selectedRecAnime.title} className="w-10 h-14 rounded-lg shrink-0" />
                        <span className="text-xs font-bold text-white line-clamp-2">{selectedRecAnime.title}</span>
                      </div>
                      <button type="button" onClick={() => { setSelectedRecAnime(null); setRecSearchQuery(''); }} className="p-2 text-neutral-400 hover:text-white transition shrink-0 cursor-pointer">
                        <X size={16} />
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-xs text-neutral-400 font-bold mb-1.5 block">سبب التوصية</label>
                  <textarea
                    value={recReason}
                    onChange={(e) => setRecReason(e.target.value)}
                    placeholder="لماذا تنصح بمشاهدة هذا الأنمي؟"
                    className="w-full bg-app-surface border border-neutral-700 rounded-xl px-3 py-2 text-white text-xs font-medium focus:border-[#FF1744] outline-none min-h-[80px]"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingRec || !selectedRecAnime || !recReason.trim()}
                  className="w-full bg-[#FF1744] hover:bg-red-600 disabled:opacity-50 text-white font-black text-xs py-3 rounded-xl transition flex justify-center items-center cursor-pointer"
                >
                  {submittingRec ? <Loader2 size={16} className="animate-spin" /> : 'إرسال التوصية'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}

        {showListModal && user && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
            >
              <div className="flex justify-between items-center p-4 border-b border-white/5">
                <h3 className="font-black text-white text-md">إدارة القوائم والتصنيف</h3>
                <button
                  onClick={() => setShowListModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-700 transition"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 overflow-y-auto hide-scrollbar space-y-6 flex-1">
                <div>
                  <h4 className="text-xs font-bold text-neutral-500 mb-3 uppercase tracking-wider">القوائم الرئيسية</h4>
                  <div className="space-y-2">
                    {mainLists.map((list) => {
                      const isActive = userEntry?.status === list.id;
                      const isBlockedCompleted = list.id === 'completed' && isAnimeOngoingOrUpcoming;
                      const Icon = list.icon;
                      return (
                        <button
                          key={list.id}
                          disabled={isBlockedCompleted}
                          onClick={() => {
                            if (isBlockedCompleted) return;
                            handleUpdateStatus(list.id);
                          }}
                          className={`w-full flex items-center justify-between p-3 rounded-xl transition-all duration-300 ${
                            isBlockedCompleted
                              ? 'bg-app-surface/60 border-neutral-800/60 opacity-50 cursor-not-allowed'
                              : isActive
                                ? 'bg-neutral-800 border-neutral-600 shadow-md ring-1 ring-white/10 cursor-pointer'
                                : 'bg-app-surface border-neutral-800 hover:border-neutral-700 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <Icon size={18} className={isBlockedCompleted ? 'text-neutral-600' : list.color} />
                            <div className="flex flex-col items-start text-right">
                              <span className={`text-sm font-bold ${isBlockedCompleted ? 'text-neutral-500' : isActive ? 'text-white' : 'text-neutral-300'}`}>{list.label}</span>
                              {isBlockedCompleted && (
                                <span className="text-[10px] font-bold text-amber-500/90 mt-0.5">
                                  غير متاح لأن الأنمي يعرض حالياً ولم يكتمل بعد
                                </span>
                              )}
                            </div>
                          </div>
                          {isActive && !isBlockedCompleted && <div className={`w-2 h-2 rounded-full ${list.color.replace('text-', 'bg-')} shadow-[0_0_10px_currentColor] ${list.color}`} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">القوائم المخصصة</h4>
                    <span className="text-[10px] text-neutral-400 font-bold bg-white/5 px-1.5 py-0.5 rounded">{customLists.length} قوائم</span>
                  </div>

                  {customLists.length > 0 ? (
                    <div className="space-y-2 mb-4 max-h-[160px] overflow-y-auto hide-scrollbar pr-0.5">
                      {customLists.map((list) => {
                        const isActive = userEntry?.customLists?.[list.id] === true;
                        const colorOpt = getCustomListColorOption(list.color);
                        return (
                          <button
                            key={list.id}
                            onClick={() => handleToggleCustomList(list.id)}
                            className={`w-full flex items-center justify-between p-3 rounded-xl transition-all duration-300 cursor-pointer ${
                              isActive ? colorOpt.inactiveClass : 'bg-app-surface border-neutral-800 hover:border-neutral-700'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorOpt.dotClass}`} />
                              <span className={`text-sm font-bold truncate ${isActive ? 'text-white' : 'text-neutral-300'}`}>{list.name}</span>
                            </span>
                            <div className={`w-5 h-5 rounded flex items-center justify-center transition-all shrink-0 ${isActive ? 'border-white/50 bg-white/15' : 'border-neutral-700'}`}>
                              {isActive && <span className="text-white text-xs font-black">✓</span>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[10px] text-neutral-500 text-center py-2 mb-3 bg-white/2 border border-dashed border-neutral-800 rounded-xl">لا توجد قوائم مخصصة بعد</p>
                  )}

                  <div className="pt-3 border-t border-neutral-800">
                    <h5 className="text-[10px] font-bold text-neutral-400 mb-2">إنشاء قائمة مخصصة جديدة وسريعة:</h5>
                    <form onSubmit={handleCreateAndToggleList} className="flex gap-2">
                      <input
                        type="text"
                        value={newListName || ''}
                        onChange={(e) => setNewListName(e.target.value)}
                        placeholder="اكتب اسم القائمة..."
                        className="flex-1 text-xs bg-app-surface border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-red-500 transition-colors"
                        maxLength={25}
                      />
                      <button
                        type="submit"
                        disabled={creatingCustomList || !newListName.trim()}
                        className="px-3.5 py-2 bg-red-600 text-white text-xs font-black rounded-xl hover:bg-red-500 transition disabled:opacity-40"
                      >
                        {creatingCustomList ? '...' : 'إنشاء'}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showCelebration && celebrationDetails && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="theme-keep-dark fixed inset-0 bg-black/95 z-[150] flex items-center justify-center p-4 backdrop-blur-md"
          >
            <div className="bg-[#121212] w-full max-w-md rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(234,179,8,0.15)] relative text-center text-white font-sans">
              <div className="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r from-yellow-500 via-amber-400 to-orange-500" />

              <div className="p-8 space-y-6">
                <div className="flex justify-center">
                  <motion.div
                    initial={{ scale: 0.5, rotate: -20 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 200, damping: 15 }}
                    className="w-24 h-24 bg-gradient-to-tr from-yellow-500 to-amber-600 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(234,179,8,0.4)]"
                  >
                    <Trophy size={48} className="text-[#0a0a0c] -ml-0.5" />
                  </motion.div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-transparent bg-gradient-to-r from-yellow-400 to-amber-200 bg-clip-text">تم اجتياز اختبار المشاهدة!</h3>
                  <p className="text-neutral-400 text-xs text-center leading-relaxed">لقد قمت بإثبات مشاهدة أنمي <span className="text-white font-bold">"{anime?.title}"</span> بنجاح وحصلت على جوائز المشاهد الحقيقية كاملة بعد اجتياز فحص منع الغش!</p>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-white/5 p-4 rounded-2xl">
                  <div className="flex flex-col items-center p-3 bg-black/40 rounded-xl">
                    <span className="text-2xl font-black text-yellow-500">+{celebrationDetails.coins}</span>
                    <span className="text-[10px] text-neutral-400 font-bold mt-1">كوينز أوتاكو</span>
                  </div>
                  <div className="flex flex-col items-center p-3 bg-black/40 rounded-xl">
                    <span className="text-2xl font-black text-sky-400">+{celebrationDetails.xp}</span>
                    <span className="text-[10px] text-neutral-400 font-bold mt-1">خبرة (XP)</span>
                  </div>
                </div>

                <p className="text-[10px] text-yellow-500/80 bg-yellow-500/10 py-2.5 px-3 rounded-xl text-center leading-normal font-bold">
                  تمت إضافة الجوائز لرصيدك، وتم تصنيف الأنمي في قائمتك كـ "مكتمل" بنجاح!
                </p>

                <button
                  onClick={() => {
                    setShowCelebration(false);
                    setCelebrationDetails(null);
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-yellow-500 to-amber-600 hover:from-yellow-400 hover:to-amber-500 text-black rounded-xl font-black text-xs transition duration-300 shadow-lg shadow-yellow-500/10 active:scale-95"
                >
                  استلام المكافآت والمتابعة
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {showQuizModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 bg-black/90 z-[150] flex items-center justify-center p-4 backdrop-blur-sm"
          >
            <div className="bg-app-surface w-full max-w-md rounded-2xl overflow-hidden shadow-2xl relative">
              <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-red-500 to-orange-500 opacity-50" />
              <div className="p-4 border-b border-white/5 flex justify-between items-center bg-app-canvas">
                <h3 className="font-black text-white flex items-center gap-2"><ShieldCheck size={18} className="text-red-500" /> نظام منع الغش</h3>
                <button
                  onClick={() => {
                    setShowQuizModal(false);
                    setPendingUpdate(null);
                  }}
                  className="p-1.5 hover:bg-white/10 rounded-lg text-neutral-400 transition"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-6">
                {quizLoading && (
                  <div className="flex flex-col items-center py-6">
                    <div className="w-10 h-10 border-4 border-red-500/20 border-t-red-500 rounded-full animate-spin mb-4" />
                    <p className="text-sm font-bold text-neutral-400">جاري تجهيز سؤال التحقق من مشاهدة الموسم {currentSeasonNumber}...</p>
                  </div>
                )}
                {quizError && !quizLoading && (
                  <div className="text-center py-4">
                    <p className="text-red-400 mb-4 font-bold text-sm">{quizError}</p>
                    <button onClick={fetchQuiz} className="bg-red-500/20 text-red-500 px-4 py-2 flex items-center justify-center gap-2 w-full rounded-lg font-bold hover:bg-red-500/30 transition cursor-pointer">
                      حاول بسؤال آخر
                    </button>
                  </div>
                )}
                {quizData && !quizLoading && (
                  <div className="space-y-4">
                    <div className="bg-red-500/10 rounded-xl p-4">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] text-red-400 font-bold bg-red-400/10 px-2 py-0.5 rounded">
                          إثبات مشاهدة {anime?.title} {currentSeasonNumber > 1 ? `(الموسم ${currentSeasonNumber})` : ''} بالكامل
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed font-bold text-white">{String(quizData.question || '').replace(/<[^>]*>/g, '')}</p>
                    </div>
                    <div className="space-y-2">
                      {quizData.options.map((opt: string, idx: number) => (
                        <button
                          key={idx}
                          onClick={() => {
                            if (idx === quizData.correct) {
                              setShowQuizModal(false);

                              const isCompletedTransition = (pendingUpdate?.status === 'completed' || pendingUpdate === null) && userEntry?.status !== 'completed';
                              let rewardDetails = { coins: 50, xp: 250 };
                              if (user && anime) {
                                const baseEpsCount = anime.episodesCount || anime.episodes?.length || 0;
                                rewardDetails = getAnimeRewards(baseEpsCount);
                              }

                              if (isCompletedTransition && user) {
                                setCelebrationDetails(rewardDetails);
                                setShowCelebration(true);
                              }

                              const extraXp = 0;
                              const extraCoins = 0;

                              if (pendingUpdate) {
                                executeStatusUpdate({ ...pendingUpdate, extraXp, extraCoins });
                              } else {
                                executeStatusUpdate({ status: 'completed', extraXp, extraCoins });
                              }
                              setPendingUpdate(null);
                            } else {
                              setQuizData(null);
                              setQuizError('إجابة خاطئة! يبدو أنك لم تشاهد الأنمي جيداً.');
                            }
                          }}
                          className="w-full bg-app-surface hover:bg-red-500/20 hover:border-red-500/50 text-right p-3 rounded-xl transition text-sm font-bold text-neutral-300"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-4 pt-3 border-t border-white/5 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuizModal(false);
                      if (pendingUpdate) {
                        executeStatusUpdate({ ...pendingUpdate, extraXp: 0, extraCoins: 0, skipCompletionReward: true });
                      } else {
                        executeStatusUpdate({ status: 'completed', extraXp: 0, extraCoins: 0, skipCompletionReward: true });
                      }
                      setPendingUpdate(null);
                    }}
                    className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-bold text-neutral-300 hover:text-white transition cursor-pointer"
                  >
                    شاهدته سابقاً / إضافة سريعة للقائمة بدون مكافأة
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {confirmDeleteRecId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deletingRec && setConfirmDeleteRecId(null)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 bg-black/85 z-[160] flex items-center justify-center p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-app-surface rounded-2xl p-5 shadow-2xl text-right space-y-4"
            >
              <div className="flex items-center gap-2.5 text-red-400">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </div>
                <h3 className="text-sm font-black text-white">حذف التوصية</h3>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                هل أنت متأكد من رغبتك في حذف هذه التوصية نهائياً؟
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingRec}
                  onClick={executeDeleteRec}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {deletingRec ? <Loader2 size={14} className="animate-spin" /> : 'حذف التوصية'}
                </button>
                <button
                  type="button"
                  disabled={deletingRec}
                  onClick={() => setConfirmDeleteRecId(null)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-neutral-200 text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ViewportPortal>
  );
}
