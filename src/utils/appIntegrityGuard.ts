import { Capacitor } from '@capacitor/core';

interface IntegritySnapshot {
  ok?: boolean;
  official?: boolean;
  pkgOk?: boolean;
  certOk?: boolean;
  debuggable?: boolean;
  hooked?: boolean;
  debuggerAttached?: boolean;
  release?: boolean;
}

const BLOCK_OVERLAY_ID = '__otaku_integrity_block_overlay__';
let guardInitialized = false;
let integrityBlocked = false;

function readNativeIntegritySnapshot(): IntegritySnapshot | null {
  try {
    const bridge = (window as unknown as {
      AndroidNativeBridge?: { getIntegritySnapshot?: () => string };
    }).AndroidNativeBridge;
    if (!bridge || typeof bridge.getIntegritySnapshot !== 'function') {
      return null;
    }
    const raw = bridge.getIntegritySnapshot();
    if (!raw || typeof raw !== 'string') return null;
    const parsed = JSON.parse(raw) as IntegritySnapshot;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function renderTamperBlockOverlay(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(BLOCK_OVERLAY_ID)) return;

  const overlay = document.createElement('div');
  overlay.id = BLOCK_OVERLAY_ID;
  overlay.setAttribute('dir', 'rtl');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '2147483647';
  overlay.style.display = 'flex';
  overlay.style.flexDirection = 'column';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.padding = '24px';
  overlay.style.background = '#09090b';
  overlay.style.color = '#f4f4f5';
  overlay.style.fontFamily = 'Cairo, Tajawal, sans-serif';
  overlay.style.textAlign = 'center';

  const card = document.createElement('div');
  card.style.maxWidth = '380px';
  card.style.width = '100%';
  card.style.padding = '28px 22px';
  card.style.borderRadius = '20px';
  card.style.background = '#18181b';
  card.style.border = '1px solid rgba(255, 23, 68, 0.35)';
  card.style.boxShadow = '0 24px 60px rgba(0,0,0,0.65)';

  const badge = document.createElement('div');
  badge.textContent = 'تنبيه أمان';
  badge.style.display = 'inline-block';
  badge.style.padding = '5px 14px';
  badge.style.marginBottom = '16px';
  badge.style.borderRadius = '999px';
  badge.style.background = 'rgba(255, 23, 68, 0.14)';
  badge.style.color = '#ff4569';
  badge.style.fontSize = '13px';
  badge.style.fontWeight = '700';

  const title = document.createElement('h1');
  title.textContent = 'نسخة غير رسمية من التطبيق';
  title.style.margin = '0 0 10px';
  title.style.fontSize = '20px';
  title.style.fontWeight = '800';
  title.style.color = '#ffffff';

  const body = document.createElement('p');
  body.textContent =
    'تم اكتشاف تعديل غير مصرّح به أو توقيع غير رسمي لتطبيق اوتاكو MOD. لحماية حسابك وبياناتك، يرجى تثبيت النسخة الرسمية فقط.';
  body.style.margin = '0';
  body.style.fontSize = '14px';
  body.style.lineHeight = '1.8';
  body.style.color = '#a1a1aa';

  card.appendChild(badge);
  card.appendChild(title);
  card.appendChild(body);
  overlay.appendChild(card);

  const root = document.getElementById('root');
  if (root) {
    root.textContent = '';
  }
  document.body.appendChild(overlay);
}

function checkOnce(): void {
  if (integrityBlocked) return;
  const snapshot = readNativeIntegritySnapshot();
  if (!snapshot) return;
  if (snapshot.ok === false || snapshot.official === false) {
    integrityBlocked = true;
    renderTamperBlockOverlay();
  }
}

export function initAppIntegrityGuard(): boolean {
  if (typeof window === 'undefined') return true;
  if (!Capacitor.isNativePlatform()) return true;

  checkOnce();
  if (!guardInitialized && !integrityBlocked) {
    guardInitialized = true;
    window.setTimeout(() => {
      checkOnce();
    }, 4000);
  }
  return !integrityBlocked;
}
