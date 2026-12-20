import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
  Shield,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ViewportPortal from './ViewportPortal';
import { StoreItem } from '../data/storeItems';
import { openExternalUrl } from '../utils/externalNavigation';
import {
  OrderContactChannel,
  buildTelegramOrderUrl,
  buildWhatsappOrderUrl,
  createStoreOrder,
  useStoreOffersConfig,
} from '../services/storeOrdersService';

interface DirectItemOrderModalProps {
  item: StoreItem | null;
  user: any;
  userData: any;
  onClose: () => void;
  onShowToast: (type: 'success' | 'error', msg: string) => void;
  onRequireSignIn?: () => void;
  onNavigate?: (view: any, params?: any) => void;
}

export const DirectItemOrderModal: React.FC<DirectItemOrderModalProps> = ({
  item,
  user,
  userData,
  onClose,
  onShowToast,
  onRequireSignIn,
  onNavigate,
}) => {
  const { merchant } = useStoreOffersConfig();
  const [fallbackTelegram, setFallbackTelegram] = useState('');
  const [contactChannel, setContactChannel] = useState<OrderContactChannel>('telegram');
  const [userNote, setUserNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<{
    orderCode: string;
    prefillMessage: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUserNote('');
    setCreatedOrder(null);
    setCopied(false);
    setContactChannel('telegram');
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    getDoc(doc(db, 'globalSettings', 'telegramLinks'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setFallbackTelegram(
            String(d.merchantTelegramUrl || d.donateTelegramUrl || d.helpTelegramUrl || '').trim()
          );
        }
      })
      .catch(() => {});
  }, [item]);

  if (!item) return null;

  const effectiveTelegramUrl = merchant.merchantTelegramUrl || fallbackTelegram;
  const hasWhatsapp = Boolean(
    merchant.merchantWhatsappNumber && merchant.merchantWhatsappNumber.replace(/[^\d]/g, '').length >= 7
  );
  const priceLabel = item.realPriceLabel || '';

  const handleSubmit = async () => {
    if (!user?.id) {
      onRequireSignIn?.();
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await createStoreOrder({
        userId: user.id,
        userDisplayName: userData?.displayName || user?.displayName || 'مستخدم',
        userEmail: user?.email || '',
        offer: {
          id: item.id,
          title: item.name,
          desc: item.desc || '',
          type: 'exclusive_item',
          paymentMode: 'paid_contact',
          realPriceLabel: priceLabel,
          perks: [],
          grantItemIds: [item.id],
          active: true,
        },
        contactChannel,
        userNote,
      });
      setCreatedOrder({ orderCode: res.orderCode, prefillMessage: res.prefillMessage });
      onShowToast('success', `تم إنشاء الطلب ${res.orderCode} بنجاح`);
    } catch {
      onShowToast('error', 'تعذر إنشاء طلب الشراء حالياً، حاول مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onShowToast('success', 'تم نسخ رسالة الطلب.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('error', 'تعذر النسخ التلقائي.');
    }
  };

  const tgUrl = createdOrder
    ? buildTelegramOrderUrl(effectiveTelegramUrl, createdOrder.prefillMessage)
    : '';
  const waUrl = createdOrder
    ? buildWhatsappOrderUrl(merchant.merchantWhatsappNumber, createdOrder.prefillMessage)
    : '';

  return (
    <ViewportPortal>
      <div
        className="fixed inset-0 z-[130] flex items-center justify-center p-4 font-sans"
        style={{ height: 'var(--vv-height, 100dvh)' }}
        dir="rtl"
      >
        <div
          onClick={onClose}
          className="absolute inset-0 bg-black/85 backdrop-blur-sm"
        />
        <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#0e0e13] border border-emerald-500/35 shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col">
          <div className="p-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <CreditCard size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white truncate">شراء عنصر مدفوع</h3>
                <p className="text-[11px] font-bold text-emerald-300 font-mono">{priceLabel}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-4 space-y-4 overflow-y-auto">
            {/* Selected item preview */}
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07]">
              {item.img ? (
                <img
                  src={item.img}
                  alt={item.name}
                  className={
                    item.type === 'banner'
                      ? 'w-20 h-12 rounded-xl object-cover shrink-0 border border-white/10'
                      : 'w-12 h-12 rounded-xl object-cover object-[center_18%] shrink-0 border border-white/10'
                  }
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
                  <Shield size={18} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black text-white truncate">{item.name}</div>
                <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                  {item.animeOrigin || 'إصدار مميز'}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-black font-mono shrink-0">
                {priceLabel}
              </span>
            </div>

            {!createdOrder ? (
              <>
                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-3 text-[11px] text-neutral-300 leading-relaxed space-y-1">
                  <div className="font-bold text-white">طرق الدفع المتاحة:</div>
                  <p className="text-neutral-400">{merchant.paymentMethodsText}</p>
                  <p className="text-amber-300/90 font-semibold pt-1">
                    بعد تأكيد الدفع سيتم تفعيل العنصر فوراً في حقيبتك داخل التطبيق مع إشعار فوري.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-neutral-400">قناة التواصل المفضلة</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'telegram', label: 'تيليجرام', icon: Send },
                      { id: 'whatsapp', label: 'واتساب', icon: MessageCircle },
                      { id: 'support', label: 'الدعم', icon: Shield },
                    ].map((ch) => {
                      const Icon = ch.icon;
                      const active = contactChannel === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setContactChannel(ch.id as OrderContactChannel)}
                          className={`min-h-[42px] rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                              : 'bg-white/[0.03] border-white/[0.08] text-neutral-400 hover:text-white'
                          }`}
                        >
                          <Icon size={13} />
                          <span>{ch.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-[11px] font-bold text-neutral-400">ملاحظة للتاجر (اختياري)</span>
                  <textarea
                    rows={2}
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    placeholder="طريقة الدفع المناسبة لك أو أي استفسار..."
                    className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </label>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleSubmit()}
                  className="w-full min-h-[46px] rounded-2xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-black text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={15} />}
                  <span>{isSubmitting ? 'جاري تسجيل الطلب...' : `إنشاء طلب شراء (${priceLabel})`}</span>
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3.5 text-center space-y-1">
                  <div className="text-[11px] font-bold text-emerald-300">تم تسجيل طلبك بنجاح!</div>
                  <div className="text-lg font-black font-mono tracking-wider text-white">
                    {createdOrder.orderCode}
                  </div>
                  <p className="text-[11px] text-neutral-300">
                    أرسل الرسالة الجاهزة للتاجر لإتمام الدفع وتفعيل العنصر في حسابك.
                  </p>
                </div>

                <div className="space-y-2">
                  {tgUrl && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(tgUrl)}
                      className="w-full min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-black text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Send size={14} />
                      <span>متابعة الطلب عبر تيليجرام</span>
                      <ExternalLink size={13} />
                    </button>
                  )}
                  {hasWhatsapp && waUrl && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(waUrl)}
                      className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <MessageCircle size={14} />
                      <span>متابعة الطلب عبر واتساب</span>
                      <ExternalLink size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopy(createdOrder.prefillMessage)}
                    className="w-full min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                    <span>{copied ? 'تم النسخ!' : 'نسخ رسالة الطلب كاملة'}</span>
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('support_portal');
                      }}
                      className="w-full min-h-[40px] rounded-xl text-neutral-400 hover:text-white text-[11px] font-bold transition cursor-pointer"
                    >
                      أو التواصل من داخل بوابة الدعم
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};

export default DirectItemOrderModal;
