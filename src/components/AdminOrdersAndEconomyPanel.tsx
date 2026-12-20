import React, { useEffect, useState } from 'react';
import {
  Package,
  Crown,
  Sliders,
  CheckCircle2,
  XCircle,
  Loader2,
  Plus,
  Trash2,
  Save,
  RefreshCw,
  Edit3,
  Eye,
  EyeOff,
  Gem,
  X,
} from 'lucide-react';
import {
  StoreOfferRecord,
  StoreOrderRecord,
  MerchantContactConfig,
  OfferType,
  OfferPaymentMode,
  deliverStoreOrder,
  fetchAllStoreOrders,
  rejectStoreOrder,
  saveStoreOffersConfig,
  useStoreOffersConfig,
} from '../services/storeOrdersService';
import {
  EconomyConfig,
  DEFAULT_ECONOMY_CONFIG,
  saveEconomyConfig,
  useEconomyConfig,
} from '../services/economyConfigService';

interface AdminOrdersAndEconomyPanelProps {
  adminUid: string;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const OFFER_TYPE_LABELS: Record<OfferType, string> = {
  vip_plan: 'عضوية VIP',
  bundle: 'باقة مجمّعة',
  custom_service: 'تصميم بالطلب',
  coins_pack: 'حزمة كوينز',
  exclusive_item: 'عنصر حصري',
};

const EMPTY_OFFER: StoreOfferRecord = {
  id: '',
  title: '',
  desc: '',
  type: 'vip_plan',
  paymentMode: 'paid_contact',
  realPriceLabel: '',
  originalPriceLabel: '',
  discountTag: '',
  badgeLabel: '',
  modPointsPrice: 200,
  perks: [],
  grantVipDays: 30,
  grantVipTier: 'vip',
  grantCoins: 0,
  grantModPoints: 0,
  grantStreakShields: 0,
  grantHints: 0,
  grantDoubleXpHours: 0,
  grantDoubleCoinsHours: 0,
  grantItemIds: [],
  stockLimit: undefined,
  soldCount: 0,
  expiresAt: '',
  featured: false,
  active: true,
};

export const AdminOrdersAndEconomyPanel: React.FC<AdminOrdersAndEconomyPanelProps> = ({
  adminUid,
  notify,
}) => {
  const [section, setSection] = useState<'orders' | 'offers' | 'economy'>('orders');

  // === Orders State ===
  const [orders, setOrders] = useState<StoreOrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'delivered' | 'rejected'>('pending');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);

  // === Offers & Merchant Config State ===
  const offersConfig = useStoreOffersConfig();
  const [merchantDraft, setMerchantDraft] = useState<MerchantContactConfig>(offersConfig.merchant);
  const [offersDraft, setOffersDraft] = useState<StoreOfferRecord[]>(offersConfig.offers);
  const [savingOffers, setSavingOffers] = useState(false);

  const [editingOffer, setEditingOffer] = useState<StoreOfferRecord | null>(null);
  const [perksText, setPerksText] = useState('');
  const [itemIdsText, setItemIdsText] = useState('');

  // === Economy Config State ===
  const economyConfig = useEconomyConfig();
  const [ecoDraft, setEcoDraft] = useState<EconomyConfig>(economyConfig);
  const [savingEco, setSavingEco] = useState(false);

  useEffect(() => {
    setMerchantDraft(offersConfig.merchant);
    setOffersDraft(offersConfig.offers);
  }, [offersConfig.updatedAt, offersConfig.offers.length]);

  useEffect(() => {
    setEcoDraft(economyConfig);
  }, [economyConfig.updatedAt]);

  const loadOrders = async () => {
    setLoadingOrders(true);
    try {
      const list = await fetchAllStoreOrders(150);
      setOrders(list);
    } catch {
      notify('تعذر تحميل الطلبات.', 'error');
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (section === 'orders') {
      void loadOrders();
    }
  }, [section]);

  const filteredOrders = orders.filter((o) =>
    orderFilter === 'all' ? true : o.status === orderFilter,
  );
  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  const handleDeliver = async (order: StoreOrderRecord) => {
    if (processingOrderId) return;
    setProcessingOrderId(order.id);
    try {
      const matchedOffer = offersDraft.find((o) => o.id === order.offerId);
      const granted = await deliverStoreOrder(
        order,
        adminUid,
        adminNotes[order.id] || '',
        matchedOffer,
      );
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: 'delivered', adminNote: adminNotes[order.id] || '' }
            : o,
        ),
      );
      notify(
        `تم تسليم الطلب ${order.orderCode}${granted.length ? ` (${granted.join(' · ')})` : ''}`,
        'success',
      );
    } catch (err: any) {
      notify(err?.message || 'فشل تسليم الطلب.', 'error');
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleReject = async (order: StoreOrderRecord) => {
    if (processingOrderId) return;
    setProcessingOrderId(order.id);
    try {
      await rejectStoreOrder(order, adminUid, adminNotes[order.id] || '');
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: 'rejected', adminNote: adminNotes[order.id] || '' }
            : o,
        ),
      );
      notify(`تم رفض الطلب ${order.orderCode}`, 'info');
    } catch (err: any) {
      notify(err?.message || 'فشل رفض الطلب.', 'error');
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleSaveMerchantAndOffers = async (nextOffers = offersDraft) => {
    setSavingOffers(true);
    try {
      await saveStoreOffersConfig({
        merchant: merchantDraft,
        offers: nextOffers,
      });
      notify('تم حفظ إعدادات التاجر والعروض بنجاح.', 'success');
    } catch (err: any) {
      const detail = err?.code === 'permission-denied'
        ? 'ليس لديك صلاحية الكتابة في إعدادات المنصة.'
        : err?.message
          ? `تعذر حفظ الإعدادات: ${String(err.message).slice(0, 140)}`
          : 'تعذر حفظ الإعدادات.';
      notify(detail, 'error');
    } finally {
      setSavingOffers(false);
    }
  };

  const openNewOffer = () => {
    setEditingOffer({ ...EMPTY_OFFER, id: `offer_${Date.now()}` });
    setPerksText('');
    setItemIdsText('');
  };

  const openEditOffer = (offer: StoreOfferRecord) => {
    setEditingOffer({ ...offer });
    setPerksText((offer.perks || []).join('\n'));
    setItemIdsText((offer.grantItemIds || []).join(', '));
  };

  const commitOfferEditor = async () => {
    if (!editingOffer || !editingOffer.title.trim()) {
      notify('يرجى إدخال عنوان العرض.', 'error');
      return;
    }
    const cleanOffer: StoreOfferRecord = {
      ...editingOffer,
      title: editingOffer.title.trim(),
      desc: editingOffer.desc.trim(),
      perks: perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      grantItemIds: itemIdsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      createdAt: editingOffer.createdAt || new Date().toISOString(),
    };
    const exists = offersDraft.some((o) => o.id === cleanOffer.id);
    const nextList = exists
      ? offersDraft.map((o) => (o.id === cleanOffer.id ? cleanOffer : o))
      : [cleanOffer, ...offersDraft];
    setOffersDraft(nextList);
    setEditingOffer(null);
    await handleSaveMerchantAndOffers(nextList);
  };

  const toggleOfferActive = async (id: string) => {
    const nextList = offersDraft.map((o) => (o.id === id ? { ...o, active: !o.active } : o));
    setOffersDraft(nextList);
    await handleSaveMerchantAndOffers(nextList);
  };

  const deleteOffer = async (id: string) => {
    const nextList = offersDraft.filter((o) => o.id !== id);
    setOffersDraft(nextList);
    await handleSaveMerchantAndOffers(nextList);
  };

  const handleSaveEconomy = async () => {
    setSavingEco(true);
    try {
      await saveEconomyConfig(ecoDraft);
      notify('تم حفظ قواعد الاقتصاد للأنمي والمانجا والإعلانات.', 'success');
    } catch (err: any) {
      const detail = err?.code === 'permission-denied'
        ? 'ليس لديك صلاحية الكتابة في قواعد الاقتصاد.'
        : err?.message
          ? `تعذر حفظ قواعد الاقتصاد: ${String(err.message).slice(0, 140)}`
          : 'تعذر حفظ قواعد الاقتصاد.';
      notify(detail, 'error');
    } finally {
      setSavingEco(false);
    }
  };

  const numField = (key: keyof EconomyConfig, label: string, step = 1) => (
    <label className="space-y-1 block">
      <span className="text-[11px] text-zinc-400 font-semibold">{label}</span>
      <input
        type="number"
        step={step}
        value={ecoDraft[key] as number}
        onChange={(e) => setEcoDraft((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
        className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500/60"
      />
    </label>
  );

  return (
    <div className="space-y-5" dir="rtl">
      {/* Inner Sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSection('orders')}
          className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
            section === 'orders'
              ? 'bg-[#FF1744] text-white border-rose-400'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>طلبات الشراء</span>
          {pendingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-black/35 text-[10px] tabular-nums">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSection('offers')}
          className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
            section === 'offers'
              ? 'bg-amber-500 text-black border-amber-400'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800'
          }`}
        >
          <Crown className="w-3.5 h-3.5" />
          <span>العروض وبيانات التاجر</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('economy')}
          className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
            section === 'economy'
              ? 'bg-purple-600 text-white border-purple-400'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>قواعد الاقتصاد</span>
        </button>
      </div>

      {/* SECTION 1: ORDERS */}
      {section === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'pending', label: 'بانتظار التسليم' },
                { id: 'delivered', label: 'تم التسليم' },
                { id: 'rejected', label: 'مرفوض' },
                { id: 'all', label: 'الكل' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                    orderFilter === f.id
                      ? 'bg-zinc-800 text-white border-zinc-600'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={loadOrders}
              disabled={loadingOrders}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>

          {loadingOrders ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 text-rose-400 animate-spin" />
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-8 text-center text-xs text-zinc-400">
              لا توجد طلبات في هذا القسم حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-black text-amber-300 tabular-nums">{ord.orderCode}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-zinc-800 text-zinc-300">
                          {ord.contactChannel}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                            ord.status === 'delivered'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : ord.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {ord.status}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-white">
                        {ord.offerTitle} <span className="text-amber-300 text-xs">({ord.priceLabel})</span>
                      </h4>
                      <p className="text-xs text-zinc-400">
                        المستخدم: <strong className="text-zinc-200">{ord.userDisplayName}</strong> ·{' '}
                        <span className="font-mono text-[11px]">{ord.userId}</span>
                        {ord.userEmail ? ` · ${ord.userEmail}` : ''}
                      </p>
                    </div>
                  </div>

                  {ord.userNote && (
                    <p className="text-xs text-zinc-300 bg-zinc-900 rounded-xl px-3 py-2">
                      ملاحظة العميل: {ord.userNote}
                    </p>
                  )}

                  {ord.status === 'pending' && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        placeholder="ملاحظة للمشتري (اختياري — تظهر في الإشعار وطلباته)"
                        value={adminNotes[ord.id] || ''}
                        onChange={(e) => setAdminNotes((prev) => ({ ...prev, [ord.id]: e.target.value }))}
                        className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={processingOrderId === ord.id}
                          onClick={() => handleDeliver(ord)}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
                        >
                          {processingOrderId === ord.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>تأكيد وتسليم تلقائي</span>
                        </button>
                        <button
                          type="button"
                          disabled={processingOrderId === ord.id}
                          onClick={() => handleReject(ord)}
                          className="px-4 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>رفض</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {ord.adminNote && ord.status !== 'pending' && (
                    <p className="text-xs text-emerald-300 bg-emerald-500/10 rounded-xl px-3 py-2">
                      رد الإدارة: {ord.adminNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: OFFERS & MERCHANT SETTINGS */}
      {section === 'offers' && (
        <div className="space-y-5">
          {/* Merchant Contact Form */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3">
            <h3 className="text-sm font-black text-white">بيانات التواصل مع التاجر وطرق الدفع</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] text-zinc-400">رابط أو يوزر تيليجرام التاجر</span>
                <input
                  type="text"
                  value={merchantDraft.merchantTelegramUrl}
                  onChange={(e) => setMerchantDraft((p) => ({ ...p, merchantTelegramUrl: e.target.value }))}
                  placeholder="https://t.me/username أو @username"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-zinc-400">رقم واتساب التاجر (مع رمز الدولة)</span>
                <input
                  type="text"
                  value={merchantDraft.merchantWhatsappNumber}
                  onChange={(e) => setMerchantDraft((p) => ({ ...p, merchantWhatsappNumber: e.target.value }))}
                  placeholder="9665XXXXXXXX"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1 block sm:col-span-2">
                <span className="text-[11px] text-zinc-400">طرق الدفع المعروضة للمشترين</span>
                <input
                  type="text"
                  value={merchantDraft.paymentMethodsText}
                  onChange={(e) => setMerchantDraft((p) => ({ ...p, paymentMethodsText: e.target.value }))}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1 block sm:col-span-2">
                <span className="text-[11px] text-zinc-400">رسالة/إعلان أعلى تبويب العروض</span>
                <input
                  type="text"
                  value={merchantDraft.storeBannerNote}
                  onChange={(e) => setMerchantDraft((p) => ({ ...p, storeBannerNote: e.target.value }))}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={savingOffers}
              onClick={() => handleSaveMerchantAndOffers()}
              className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center gap-1.5"
            >
              {savingOffers ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ بيانات التاجر</span>
            </button>
          </div>

          {/* Dynamic Offers List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-white">
                العروض والباقات ({offersDraft.length})
              </h3>
              <button
                type="button"
                onClick={openNewOffer}
                className="px-3.5 py-2 rounded-xl bg-[#FF1744] text-white text-xs font-black flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة باقة / عنصر</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {offersDraft.map((offer) => (
                <div
                  key={offer.id}
                  className={`rounded-2xl border p-4 space-y-2 ${
                    offer.active ? 'border-zinc-800 bg-zinc-950/90' : 'border-zinc-900 bg-zinc-950/40 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg flex items-center gap-1 ${
                            offer.paymentMode === 'mod_points'
                              ? 'bg-purple-500/20 text-purple-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {offer.paymentMode === 'mod_points' ? (
                            <>
                              <Gem className="w-3 h-3" /> {offer.modPointsPrice} ModPoints
                            </>
                          ) : (
                            offer.realPriceLabel || 'مدفوع'
                          )}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-zinc-800 text-zinc-300">
                          {OFFER_TYPE_LABELS[offer.type]}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-white">{offer.title}</h4>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditOffer(offer)}
                        className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleOfferActive(offer.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 hover:text-white border border-zinc-800"
                      >
                        {offer.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteOffer(offer.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/25"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-400 line-clamp-2">{offer.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Offer Editor Panel */}
          {editingOffer && (
            <div className="rounded-2xl border border-amber-500/45 bg-[#111014] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-amber-300">تعديل / إنشاء عرض</h4>
                <button
                  type="button"
                  onClick={() => setEditingOffer(null)}
                  className="p-1 rounded-lg bg-zinc-900 text-zinc-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="عنوان الباقة / العنصر"
                  value={editingOffer.title}
                  onChange={(e) => setEditingOffer((p) => (p ? { ...p, title: e.target.value } : p))}
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
                <select
                  value={editingOffer.type}
                  onChange={(e) =>
                    setEditingOffer((p) => (p ? { ...p, type: e.target.value as OfferType } : p))
                  }
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                >
                  {Object.entries(OFFER_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  value={editingOffer.paymentMode}
                  onChange={(e) =>
                    setEditingOffer((p) =>
                      p ? { ...p, paymentMode: e.target.value as OfferPaymentMode } : p,
                    )
                  }
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                >
                  <option value="paid_contact">مدفوع حقيقي (عبر التاجر)</option>
                  <option value="mod_points">متجر الهيبة (نقاط ModPoints فوري)</option>
                </select>

                {editingOffer.paymentMode === 'paid_contact' ? (
                  <input
                    type="text"
                    placeholder="السعر المعروض (مثال: $3 / شهر)"
                    value={editingOffer.realPriceLabel || ''}
                    onChange={(e) =>
                      setEditingOffer((p) => (p ? { ...p, realPriceLabel: e.target.value } : p))
                    }
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                ) : (
                  <input
                    type="number"
                    placeholder="السعر بنقاط ModPoints"
                    value={editingOffer.modPointsPrice || 0}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, modPointsPrice: Number(e.target.value) } : p,
                      )
                    }
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                )}

                <input
                  type="text"
                  placeholder="السعر قبل الخصم (اختياري)"
                  value={editingOffer.originalPriceLabel || ''}
                  onChange={(e) =>
                    setEditingOffer((p) => (p ? { ...p, originalPriceLabel: e.target.value } : p))
                  }
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="وسم العرض / الخصم (مثال: وفر 40%)"
                  value={editingOffer.discountTag || ''}
                  onChange={(e) =>
                    setEditingOffer((p) => (p ? { ...p, discountTag: e.target.value } : p))
                  }
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
                <textarea
                  rows={2}
                  placeholder="وصف مختصر للعرض"
                  value={editingOffer.desc}
                  onChange={(e) => setEditingOffer((p) => (p ? { ...p, desc: e.target.value } : p))}
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white sm:col-span-2"
                />
                <textarea
                  rows={3}
                  placeholder="المزايا (كل ميزة في سطر)"
                  value={perksText}
                  onChange={(e) => setPerksText(e.target.value)}
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white sm:col-span-2"
                />

                {/* Auto-delivery Rewards */}
                {editingOffer.paymentMode === 'paid_contact' && (
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-zinc-400">أيام VIP (-1 = دائم، 0 = بدون)</span>
                    <input
                      type="number"
                      value={editingOffer.grantVipDays ?? 0}
                      onChange={(e) =>
                        setEditingOffer((p) => (p ? { ...p, grantVipDays: Number(e.target.value) } : p))
                      }
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                    />
                  </label>
                )}
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">كوينز تُضاف تلقائياً</span>
                  <input
                    type="number"
                    value={editingOffer.grantCoins ?? 0}
                    onChange={(e) =>
                      setEditingOffer((p) => (p ? { ...p, grantCoins: Number(e.target.value) } : p))
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">نقاط هيبة ModPoints تُضاف</span>
                  <input
                    type="number"
                    value={editingOffer.grantModPoints ?? 0}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, grantModPoints: Number(e.target.value) } : p,
                      )
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">دروع ستريك</span>
                  <input
                    type="number"
                    value={editingOffer.grantStreakShields ?? 0}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, grantStreakShields: Number(e.target.value) } : p,
                      )
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">ساعات 2x XP</span>
                  <input
                    type="number"
                    value={editingOffer.grantDoubleXpHours ?? 0}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, grantDoubleXpHours: Number(e.target.value) } : p,
                      )
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">ساعات 2x Coins</span>
                  <input
                    type="number"
                    value={editingOffer.grantDoubleCoinsHours ?? 0}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, grantDoubleCoinsHours: Number(e.target.value) } : p,
                      )
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block sm:col-span-2">
                  <span className="text-[11px] text-zinc-400">معرّفات عناصر متجر تُمنح (مفصولة بفاصلة)</span>
                  <input
                    type="text"
                    placeholder="custom_frame_123, fr_s_1"
                    value={itemIdsText}
                    onChange={(e) => setItemIdsText(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">الكمية المحدودة (اختياري)</span>
                  <input
                    type="number"
                    value={editingOffer.stockLimit ?? ''}
                    onChange={(e) =>
                      setEditingOffer((p) =>
                        p ? { ...p, stockLimit: e.target.value ? Number(e.target.value) : undefined } : p,
                      )
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400">تاريخ الانتهاء (اختياري)</span>
                  <input
                    type="date"
                    value={editingOffer.expiresAt || ''}
                    onChange={(e) =>
                      setEditingOffer((p) => (p ? { ...p, expiresAt: e.target.value } : p))
                    }
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-200 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingOffer.featured)}
                    onChange={(e) =>
                      setEditingOffer((p) => (p ? { ...p, featured: e.target.checked } : p))
                    }
                  />
                  <span>تمييز العرض كـ «مميز / موصى به»</span>
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={commitOfferEditor}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 text-black text-xs font-black"
                >
                  حفظ العرض
                </button>
                <button
                  type="button"
                  onClick={() => setEditingOffer(null)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: DYNAMIC ECONOMY TUNING */}
      {section === 'economy' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3">
            <h3 className="text-sm font-black text-white">الأنمي (المشاهدة داخل التطبيق)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {numField('episodeXp', 'XP لكل حلقة')}
              {numField('episodeCoins', 'كوينز لكل حلقة')}
              {numField('episodeFullCapPerDay', 'السقف اليومي الكامل')}
              {numField('episodeOverflowFactor', 'النسبة بعد السقف (0–1)', 0.1)}
              {numField('animeCompleteXp', 'XP إكمال الأنمي')}
              {numField('animeCompleteCoins', 'كوينز إكمال الأنمي')}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3">
            <h3 className="text-sm font-black text-white">المانجا والمانهوا (القراءة داخل التطبيق)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {numField('chapterXp', 'XP لكل فصل')}
              {numField('chapterCoins', 'كوينز لكل فصل')}
              {numField('chapterFullCapPerDay', 'السقف اليومي الكامل')}
              {numField('chapterOverflowFactor', 'النسبة بعد السقف (0–1)', 0.1)}
              {numField('mangaCompleteXp', 'XP إكمال المانجا')}
              {numField('mangaCompleteCoins', 'كوينز إكمال المانجا')}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-3">
            <h3 className="text-sm font-black text-white">الإكمال اليدوي (الأنمي والمانجا معاً) + الإعلانات</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {numField('manualCompleteDailyCap', 'أعمال مكافَأة/يوم')}
              {numField('manualTier5Xp', 'سقف XP العمل الضخم')}
              {numField('manualTier5Coins', 'سقف كوينز الضخم')}
              {numField('adDailyLimit', 'حد الإعلانات اليومي')}
              {numField('adRewardCoins', 'كوينز الإعلان')}
              {numField('adRewardXp', 'XP الإعلان')}
              {numField('adStreakBonusCoins', 'بونص سلسلة الإعلانات')}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={savingEco}
              onClick={handleSaveEconomy}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-1.5"
            >
              {savingEco ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ قواعد الاقتصاد</span>
            </button>
            <button
              type="button"
              onClick={() => setEcoDraft(DEFAULT_ECONOMY_CONFIG)}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs font-bold"
            >
              استعادة القيم المتوازنة
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
export default AdminOrdersAndEconomyPanel;
