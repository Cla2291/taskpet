import { createClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const memoryStorage = new Map();

function createSafeStorage() {
  const testKey = '__taskpet_storage_test__';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(testKey, '1');
      const ok = window.localStorage.getItem(testKey) === '1';
      window.localStorage.removeItem(testKey);
      if (ok) return window.localStorage;
    }
  } catch { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(testKey, '1');
      const ok = window.sessionStorage.getItem(testKey) === '1';
      window.sessionStorage.removeItem(testKey);
      if (ok) return window.sessionStorage;
    }
  } catch { /* ignore */ }
  return {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => memoryStorage.set(k, String(v)),
    removeItem: (k) => memoryStorage.delete(k),
  };
}

export const safeStorage = createSafeStorage();
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: safeStorage,
        storageKey: 'taskpet-duo-auth-v3',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
