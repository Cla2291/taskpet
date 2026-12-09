import { createClient } from '@supabase/supabase-js';

const rawUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://jxzinivmcezdckreucbv.supabase.co';
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_MqvpUUJrmYuwZviTJQO1LQ_QDv0skek'
).trim();

const memoryStorage = new Map();

function createSafeStorage() {
  const testKey = '__taskpet_storage_test__';

  // 1. Verifica reale di scrittura + lettura su localStorage
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(testKey, '1');
      const readBack = window.localStorage.getItem(testKey);
      window.localStorage.removeItem(testKey);
      if (readBack === '1') {
        return window.localStorage;
      }
    }
  } catch {
    // localStorage non disponibile o bloccato
  }

  // 2. Fallback su sessionStorage (mantiene la sessione almeno finché la scheda resta aperta)
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(testKey, '1');
      const readBack = window.sessionStorage.getItem(testKey);
      window.sessionStorage.removeItem(testKey);
      if (readBack === '1') {
        return window.sessionStorage;
      }
    }
  } catch {
    // sessionStorage non disponibile o bloccato
  }

  // 3. Fallback coerente in memoria RAM (getItem e setItem usano lo stesso Map)
  return {
    getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
    setItem: (key, value) => {
      memoryStorage.set(key, String(value));
    },
    removeItem: (key) => {
      memoryStorage.delete(key);
    },
  };
}

export const safeStorage = createSafeStorage();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: safeStorage,
        storageKey: 'taskpet-cloud-auth-v2',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
