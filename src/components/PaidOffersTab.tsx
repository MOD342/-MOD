import React, { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  Sparkles,
  Check,
  Copy,
  MessageCircle,
  Send,
  Shield,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  CreditCard,
  Loader2,
  ExternalLink,
  Gem,
  Trash2,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ViewportPortal from './ViewportPortal';
import { openExternalUrl } from '../utils/externalNavigation';
import {
  StoreOfferRecord,
  StoreOrderRecord,
  OrderContactChannel,
  buildTelegramOrderUrl,
  buildWhatsappOrderUrl,
  cancelStoreOrder,
  createStoreOrder,
  fetchMyStoreOrders,
  redeemModPointsOffer,
  useStoreOffersConfig,
} from '../services/storeOrdersService';

interface PaidOffersTabProps {
  user: any;
  userData: any;
  onRefreshUser?: () => void;
  onShowToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onRequireSignIn?: () => void;
  onNavigate?: (view: string, params?: any) => void;
}

const OFFER_TYPE_LABELS: Record<string, string> = {
  vip_plan: 'عضوية VIP',
  bundle: 'باقة مجمّعة',
  custom_service: 'تصميم بالطلب',
  coins_pack: 'حزمة كوينز',
  exclusive_item: 'عنصر حصري',
};

const STATUS_META: Record<string, { label: string; cls: string; icon: any }> = {
  pending: {
    label: 'بانتظار التأكيد',
    cls: 'text-amber-300 bg-amber-500/15 border-amber-400/30',
    icon: Clock,
  },
  delivered: {
    label: 'تم التسليم',
    cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'مرفوض',
    cls: 'text-rose-300 bg-rose-500/15 border-rose-400/30',
    icon: XCircle,
  },
  cancelled: {
    label: 'ملغي',
    cls: 'text-zinc-400 bg-zinc-500/15 border-zinc-600/30',
    icon: AlertCircle,
  },
};

export const PaidOffersTab: React.FC<PaidOffersTabProps> = ({
  user,
  userData,
  onRefreshUser,
  onShowToast,
  onRequireSignIn,
  onNavigate,
}) => {
  const { merchant, offers } = useStoreOffersConfig();
  const [subTab, setSubTab] = useState<'paid' | 'modpoints' | 'orders'>('paid');
  const [fallbackTelegram, setFallbackTelegram] = useState('');
  const [orders, setOrders] = useState<StoreOrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Order checkout modal state
  const [selectedOffer, setSelectedOffer] = useState<StoreOfferRecord | null>(null);
  const [contactChannel, setContactChannel] = useState<OrderContactChannel>('telegram');
  const [userNote, setUserNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{
    orderCode: string;
    prefillMessage: string;
    offerTitle: string;
    priceLabel: string;
  } | null>(null);

  // Instant modPoints redemption state
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const modPoints = Number(userData?.modPoints || 0);

  // Load fallback telegram link from globalSettings/telegramLinks if merchant URL not yet set
  useEffect(() => {
    getDoc(doc(db, 'globalSettings', 'telegramLinks'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setFallbackTelegram(String(d.merchantTelegramUrl || d.donateTelegramUrl || d.helpTelegramUrl || '').trim());
        }
      })
      .catch(() => {});
  }, []);

  const effectiveTelegramUrl = merchant.merchantTelegramUrl || fallbackTelegram;
  const hasWhatsapp = Boolean(merchant.merchantWhatsappNumber && merchant.merchantWhatsappNumber.replace(/[^\d]/g, '').length >= 7);

  const loadOrders = async () => {
    if (!user?.id) {
      setOrders([]);
      return;
    }
    setLoadingOrders(true);
    try {
      const list = await fetchMyStoreOrders(user.id);
      setOrders(list);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (subTab === 'orders' && user?.id) {
      void loadOrders();
    }
  }, [subTab, user?.id]);

  const paidOffers = useMemo(
    () =>
      offers.filter((o) => {
        if (!o.active || o.paymentMode !== 'paid_contact') return false;
        if (o.expiresAt && new Date(o.expiresAt).getTime() + 86400000 < Date.now()) return false;
        return true;
      }),
    [offers],
  );

  const modPointsOffers = useMemo(
    () =>
      offers.filter((o) => {
        if (!o.active || o.paymentMode !== 'mod_points') return false;
        if (o.expiresAt && new Date(o.expiresAt).getTime() + 86400000 < Date.now()) return false;
        return true;
      }),
    [offers],
  );

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onShowToast('success', 'تم النسخ بنجاح');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onShowToast('error', 'تعذر النسخ التلقائي');
    }
  };

  const handleOpenOffer = (offer: StoreOfferRecord) => {
    if (!user?.id) {
      onRequireSignIn?.();
      return;
    }
    if (offer.stockLimit && (offer.soldCount || 0) >= offer.stockLimit) {
      onShowToast('error', 'نفدت الكمية المتاحة لهذا العرض.');
      return;
    }
    setSelectedOffer(offer);
    setCreatedOrder(null);
    setUserNote('');
    setContactChannel(effectiveTelegramUrl ? 'telegram' : hasWhatsapp ? 'whatsapp' : 'support');
  };

  const handleCreateOrder = async () => {
    if (!selectedOffer || !user?.id || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await createStoreOrder({
        userId: user.id,
        userDisplayName: userData?.displayName || userData?.username || user.displayName || 'عضو اوتاكو',
        userEmail: user.email || userData?.email || '',
        offer: selectedOffer,
        contactChannel,
        userNote,
      });
      setCreatedOrder({
        orderCode: res.orderCode,
        prefillMessage: res.prefillMessage,
        offerTitle: selectedOffer.title,
        priceLabel: selectedOffer.realPriceLabel || '',
      });
      onShowToast('success', `تم إنشاء الطلب ${res.orderCode} بنجاح`);
      void loadOrders();
    } catch (err: any) {
      onShowToast('error', err?.message || 'تعذر إنشاء الطلب حالياً.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRedeemModPoints = async (offer: StoreOfferRecord) => {
    if (!user?.id) {
      onRequireSignIn?.();
      return;
    }
    const cost = Number(offer.modPointsPrice || 0);
    if (modPoints < cost) {
      onShowToast('error', `تحتاج ${cost.toLocaleString('en-US')} نقطة هيبة للاستبدال.`);
      return;
    }
    if (redeemingId) return;
    setRedeemingId(offer.id);
    try {
      await redeemModPointsOffer(user.id, userData, offer);
      onRefreshUser?.();
      onShowToast('success', `تم استبدال "${offer.title}" وإضافة المكافآت فوراً!`);
    } catch (err: any) {
      onShowToast('error', err?.message || 'تعذر إتمام الاستبدال.');
    } finally {
      setRedeemingId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await cancelStoreOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o)));
      onShowToast('info', 'تم إلغاء الطلب.');
    } catch {
      onShowToast('error', 'تعذر إلغاء الطلب.');
    }
  };

  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Merchant Notice Banner */}
      {merchant.storeBannerNote && (
        <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-l from-amber-950/35 via-[#12100d] to-zinc-950/90 p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <Crown className="w-4.5 h-4.5 text-amber-300" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-amber-200 leading-snug">{merchant.storeBannerNote}</p>
            {merchant.paymentMethodsText && (
              <p className="text-xs text-zinc-400 mt-1 flex items-center gap-1.5 flex-wrap">
                <CreditCard className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>طرق الدفع المتاحة: {merchant.paymentMethodsText}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Sub-navigation + ModPoints Balance */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSubTab('paid')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              subTab === 'paid'
                ? 'bg-amber-500 text-black border-amber-400'
                : 'bg-zinc-900/90 text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>باقات VIP والمدفوع</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('modpoints')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              subTab === 'modpoints'
                ? 'bg-purple-600 text-white border-purple-400'
                : 'bg-zinc-900/90 text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <Gem className="w-3.5 h-3.5" />
            <span>متجر الهيبة (ModPoints)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              subTab === 'orders'
                ? 'bg-[#FF1744] text-white border-rose-400'
                : 'bg-zinc-900/90 text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>طلباتي</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] tabular-nums">
                {pendingCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-950/35 border border-purple-500/30 self-start sm:self-auto">
          <Gem className="w-4 h-4 text-purple-300" />
          <span className="text-xs text-purple-200 font-bold tabular-nums">
            {modPoints.toLocaleString('en-US')} نقطة هيبة
          </span>
        </div>
      </div>

      {/* 1. PAID OFFERS & VIP PLANS */}
      {subTab === 'paid' && (
        <div className="space-y-4">
          {paidOffers.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-8 text-center">
              <Crown className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-zinc-300">لا توجد باقات مدفوعة مفعّلة حالياً</p>
              <p className="text-xs text-zinc-500 mt-1">يمكنك التواصل مباشرة مع الدعم لأي طلب خاص.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {paidOffers.map((offer) => {
                const remaining =
                  offer.stockLimit !== undefined
                    ? Math.max(0, offer.stockLimit - (offer.soldCount || 0))
                    : null;
                const soldOut = remaining === 0;
                return (
                  <div
                    key={offer.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between transition-all ${
                      offer.featured
                        ? 'border-amber-500/45 bg-gradient-to-b from-amber-950/25 via-[#100f12] to-[#0a0a0d] shadow-[0_0_24px_rgba(245,158,11,0.12)]'
                        : 'border-zinc-800 bg-zinc-950/85 hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700">
                              {OFFER_TYPE_LABELS[offer.type] || 'عرض خاص'}
                            </span>
                            {offer.badgeLabel && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/35">
                                {offer.badgeLabel}
                              </span>
                            )}
                            {offer.discountTag && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/35">
                                {offer.discountTag}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-black text-white leading-snug">{offer.title}</h3>
                        </div>

                        <div className="text-left shrink-0">
                          {offer.originalPriceLabel && (
                            <div className="text-[11px] text-zinc-500 line-through tabular-nums">
                              {offer.originalPriceLabel}
                            </div>
                          )}
                          <div className="text-base font-black text-amber-300 tabular-nums">
                            {offer.realPriceLabel || 'حسب الاتفاق'}
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed mb-4">{offer.desc}</p>

                      {offer.perks.length > 0 && (
                        <ul className="space-y-1.5 mb-4">
                          {offer.perks.map((perk, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs text-zinc-200">
                              <Check className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                              <span>{perk}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {(remaining !== null || offer.expiresAt) && (
                        <div className="flex items-center gap-3 text-[11px] text-zinc-400 mb-4 flex-wrap">
                          {remaining !== null && (
                            <span className={remaining <= 3 ? 'text-rose-400 font-bold' : ''}>
                              المتبقي: {remaining} من {offer.stockLimit}
                            </span>
                          )}
                          {offer.expiresAt && <span>ينتهي في: {offer.expiresAt}</span>}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={soldOut}
                      onClick={() => handleOpenOffer(offer)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 ${
                        soldOut
                          ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          : offer.featured
                          ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-black hover:brightness-110 active:scale-[0.98]'
                          : 'bg-[#FF1744] text-white hover:bg-rose-600 active:scale-[0.98]'
                      }`}
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{soldOut ? 'نفدت الكمية' : 'طلب الشراء / تواصل مع التاجر'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Direct Contact Card */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-black text-white">تحتاج طلباً مخصصاً أو لديك استفسار؟</h4>
              <p className="text-xs text-zinc-400 mt-0.5">
                تواصل مباشرة مع التاجر أو فريق الدعم وسيتم الرد وتفعيل طلبك في أقرب وقت.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {effectiveTelegramUrl && (
                <button
                  type="button"
                  onClick={() =>
                    openExternalUrl(
                      buildTelegramOrderUrl(
                        effectiveTelegramUrl,
                        `مرحباً، لدي استفسار بخصوص الشراء في اوتاكو MOD.\nUID: ${user?.id || 'guest'}`,
                      ),
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-sky-500/15 text-sky-300 border border-sky-400/35 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-500/25"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>تيليجرام التاجر</span>
                </button>
              )}
              {hasWhatsapp && (
                <button
                  type="button"
                  onClick={() =>
                    openExternalUrl(
                      buildWhatsappOrderUrl(
                        merchant.merchantWhatsappNumber,
                        `مرحباً، لدي استفسار بخصوص الشراء في اوتاكو MOD.\nUID: ${user?.id || 'guest'}`,
                      ),
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-500/25"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>واتساب</span>
                </button>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('support_suggestions')}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 text-zinc-200 border border-zinc-700 text-xs font-bold flex items-center gap-1.5 hover:bg-zinc-800"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>الدعم الداخلي</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. PRESTIGE MODPOINTS SHOP */}
      {subTab === 'modpoints' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-purple-500/30 bg-purple-950/20 p-4 text-xs text-purple-100 leading-relaxed">
            <strong className="text-purple-300">متجر نقاط الهيبة (ModPoints):</strong> استبدل النقاط التي تكسبها من
            الترقيات والمواسم وسلاسل الحضور والإنجازات الكبرى بمكافآت فورية داخل حسابك بدون أي مدفوعات.
          </div>

          {modPointsOffers.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-8 text-center">
              <Gem className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-zinc-300">لا توجد عناصر متاحة بنقاط الهيبة حالياً</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {modPointsOffers.map((offer) => {
                const cost = Number(offer.modPointsPrice || 0);
                const canAfford = modPoints >= cost;
                const isRedeeming = redeemingId === offer.id;
                return (
                  <div
                    key={offer.id}
                    className="rounded-2xl border border-purple-500/25 bg-zinc-950/90 p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-400/30">
                          {offer.badgeLabel || 'هيبة'}
                        </span>
                        <span className="text-sm font-black text-purple-300 tabular-nums flex items-center gap-1">
                          <Gem className="w-3.5 h-3.5" />
                          {cost.toLocaleString('en-US')}
                        </span>
                      </div>
                      <h3 className="text-sm font-black text-white mb-1">{offer.title}</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed mb-3">{offer.desc}</p>
                      {offer.perks.length > 0 && (
                        <ul className="space-y-1 mb-4">
                          {offer.perks.map((p, i) => (
                            <li key={i} className="text-[11px] text-zinc-300 flex items-center gap-1.5">
                              <Sparkles className="w-3 h-3 text-purple-400 shrink-0" />
                              <span>{p}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!canAfford || isRedeeming}
                      onClick={() => handleRedeemModPoints(offer)}
                      className={`w-full py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                        canAfford
                          ? 'bg-purple-600 hover:bg-purple-500 text-white active:scale-[0.98]'
                          : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      {isRedeeming ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Gem className="w-3.5 h-3.5" />
                      )}
                      <span>{canAfford ? 'استبدال فوري' : `يلزم ${cost.toLocaleString('en-US')} نقطة`}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. USER ORDERS HISTORY */}
      {subTab === 'orders' && (
        <div className="space-y-3">
          {!user?.id ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-8 text-center">
              <p className="text-sm font-bold text-zinc-300 mb-3">سجّل دخولك لمتابعة طلباتك</p>
              {onRequireSignIn && (
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="px-4 py-2 rounded-xl bg-[#FF1744] text-white text-xs font-bold"
                >
                  تسجيل الدخول
                </button>
              )}
            </div>
          ) : loadingOrders ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="w-6 h-6 text-rose-400 animate-spin" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-8 text-center">
              <Package className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-zinc-300">لا توجد طلبات حتى الآن</p>
              <p className="text-xs text-zinc-500 mt-1">أي باقة أو عنصر مدفوع تطلبه سيظهر هنا مع رقم المتابعة.</p>
            </div>
          ) : (
            orders.map((ord) => {
              const meta = STATUS_META[ord.status] || STATUS_META.pending;
              const Icon = meta.icon;
              return (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-amber-300 tabular-nums">{ord.orderCode}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${meta.cls}`}>
                          <Icon className="w-3 h-3" />
                          {meta.label}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white mt-1">{ord.offerTitle}</h4>
                      <p className="text-xs text-zinc-400">{ord.priceLabel}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(ord.orderCode, ord.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-bold text-zinc-200 flex items-center gap-1"
                      >
                        {copiedKey === ord.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>نسخ الرقم</span>
                      </button>
                      {ord.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(ord.id)}
                          className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20"
                          title="إلغاء الطلب"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {ord.userNote && (
                    <p className="text-xs text-zinc-400 bg-zinc-900/70 rounded-lg px-2.5 py-1.5">
                      ملاحظتك: {ord.userNote}
                    </p>
                  )}
                  {ord.adminNote && (
                    <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                      رد الإدارة: {ord.adminNote}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ORDER & MERCHANT CONTACT MODAL */}
      {selectedOffer && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            dir="rtl"
            onClick={() => setSelectedOffer(null)}
          >
            <div
              className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0e0e12] border border-zinc-800 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-white">{selectedOffer.title}</h3>
                  <p className="text-xs text-amber-300 font-bold mt-0.5 tabular-nums">
                    {selectedOffer.realPriceLabel || 'حسب الاتفاق مع التاجر'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOffer(null)}
                  className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!createdOrder ? (
                <>
                  <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-3 text-xs text-zinc-300 space-y-1">
                    <p className="font-bold text-zinc-200">طرق الدفع المتاحة:</p>
                    <p className="text-zinc-400">{merchant.paymentMethodsText}</p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-300 block">اختر قناة التواصل المفضلة:</label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setContactChannel('telegram')}
                        className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1 ${
                          contactChannel === 'telegram'
                            ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>تيليجرام</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setContactChannel('whatsapp')}
                        className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1 ${
                          contactChannel === 'whatsapp'
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>واتساب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setContactChannel('support')}
                        className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1 ${
                          contactChannel === 'support'
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>الدعم</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300 block">
                      ملاحظة للتاجر (اختياري — مثلاً اسم الإطار أو طريقة الدفع)
                    </label>
                    <textarea
                      value={userNote}
                      onChange={(e) => setUserNote(e.target.value.slice(0, 500))}
                      rows={3}
                      placeholder="اكتب أي تفاصيل تريد إرفاقها مع الطلب..."
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleCreateOrder}
                    className="w-full py-3 rounded-xl bg-gradient-to-l from-amber-400 to-amber-500 text-black text-xs font-black flex items-center justify-center gap-2 hover:brightness-110"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>تثبيت الطلب واستخراج رسالة التواصل</span>
                  </button>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-1.5" />
                    <p className="text-xs text-emerald-200 font-bold">تم تسجيل طلبك بنجاح</p>
                    <div className="mt-2 flex items-center justify-center gap-2">
                      <span className="text-xl font-black text-white tracking-wider tabular-nums">
                        {createdOrder.orderCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(createdOrder.orderCode, 'modal_code')}
                        className="p-1.5 rounded-lg bg-black/30 text-emerald-200 hover:text-white"
                      >
                        {copiedKey === 'modal_code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-300 mt-1.5">
                      {merchant.supportNote || 'أرفق رقم الطلب عند مراسلة التاجر لضمان سرعة التفعيل.'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {effectiveTelegramUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          openExternalUrl(buildTelegramOrderUrl(effectiveTelegramUrl, createdOrder.prefillMessage))
                        }
                        className="w-full py-2.5 rounded-xl bg-sky-500 text-white text-xs font-black flex items-center justify-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        <span>إرسال الطلب عبر تيليجرام التاجر</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                      </button>
                    )}

                    {hasWhatsapp && (
                      <button
                        type="button"
                        onClick={() =>
                          openExternalUrl(
                            buildWhatsappOrderUrl(merchant.merchantWhatsappNumber, createdOrder.prefillMessage),
                          )
                        }
                        className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-2"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>إرسال الطلب عبر واتساب</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopy(createdOrder.prefillMessage, 'modal_msg')}
                      className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold flex items-center justify-center gap-2"
                    >
                      {copiedKey === 'modal_msg' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      <span>نسخ رسالة الطلب الكاملة</span>
                    </button>

                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOffer(null);
                          onNavigate('support_suggestions');
                        }}
                        className="w-full py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <Shield className="w-4 h-4" />
                        <span>فتح بوابة الدعم داخل التطبيق</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
};
export default PaidOffersTab;
