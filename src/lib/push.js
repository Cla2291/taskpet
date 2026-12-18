import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true
  );
}

export function getPushStatus() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (isIosDevice() && !isStandalonePwa()) return 'ios_needs_install';
  return Notification.permission;
}

export async function subscribeDevicePush(userId) {
  if (!supabase || !userId) throw new Error('Devi essere autenticato.');
  if (isIosDevice() && !isStandalonePwa()) {
    throw new Error('Su iPhone prima aggiungi TaskPet alla schermata Home da Safari (Condividi → Aggiungi alla schermata Home).');
  }
  if (!('Notification' in window)) {
    throw new Error('Questo browser non supporta le notifiche.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permesso notifiche non concesso dal dispositivo.');
  }

  if (!VAPID_PUBLIC_KEY) {
    return { status: 'local_only' };
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { status: 'local_only' };
  }

  const reg =
    (await navigator.serviceWorker.getRegistration()) ||
    (await navigator.serviceWorker.register('./sw.js', { scope: './' }));
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent.slice(0, 200),
    },
    { onConflict: 'endpoint' }
  );
  if (error) throw error;
  return { status: 'subscribed' };
}

export async function showLocalDeviceNotification(title, body) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const icon = new URL('./icon-192.png', window.location.href).href;
    if (reg?.showNotification) {
      await reg.showNotification(title, { body, icon, badge: icon });
    } else {
      new Notification(title, { body, icon });
    }
  } catch { /* ignore */ }
}
