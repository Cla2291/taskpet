import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  CheckCircle2, Circle, Plus, Trash2, Calendar as CalendarIcon,
  Clock, Coins, Utensils, ShoppingBag, User, Users,
  Bell, BellRing, Sparkles, Flame, Copy, Palette,
  Camera, Image as ImageIcon, X, ChevronDown, ChevronRight,
  ChevronLeft, Repeat, ShieldCheck, Check, Ban, RefreshCw, LogOut,
  Mail, Lock, Heart, AtSign, Smartphone, AlertTriangle
} from 'lucide-react';
import { PET_SPECIES, COLOR_PALETTES, SHOP_ITEMS, BACKGROUNDS } from './data/gameData';
import {
  PixelPetSprite, PixelHabitat, PixelItemIcon, PixelPawIcon, PixelFloatingHearts
} from './components/PixelArt';
import { supabase, isSupabaseConfigured, safeStorage } from './lib/supabase';
import {
  WEEKDAYS_MON, WEEKDAY_LABELS, REPEAT_OPTIONS,
  getTodayStr, getWeekKey, formatDateIT, getMonDayIndex,
  parseLocalDate, matchesRecurrence, getRepeatSummary, getPeriodKey,
  computeEffectiveHunger
} from './lib/dates';
import { getPushStatus, subscribeDevicePush, showLocalDeviceNotification } from './lib/push';

const TAB_STORAGE_KEY = 'taskpet_active_tab_v3';
const VALID_TABS = ['today', 'plan', 'pet', 'profile', 'notifications'];
const CUDDLE_MESSAGES = ['♥ Che bello!', '♥ Purr~', '♥ Ti voglio bene!', '♥ Che coccole!', '♥ Felicissimo!'];
const PROOF_BUCKET = 'task-proofs';

const extractProofPath = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('data:') && !trimmed.startsWith('blob:')) {
    return trimmed.replace(/^\/+/, '');
  }
  const marker = `/${PROOF_BUCKET}/`;
  const idx = trimmed.indexOf(marker);
  if (idx !== -1) {
    const after = trimmed.slice(idx + marker.length).split('?')[0];
    try {
      return decodeURIComponent(after);
    } catch {
      return after;
    }
  }
  return null;
};

function PrivateProofImg({ value, alt = 'Prova', className = '' }) {
  const [src, setSrc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = null;

    if (!value || !supabase) {
      setSrc(null);
      setError(false);
      setLoading(false);
      return undefined;
    }

    if (value.startsWith('data:') || value.startsWith('blob:')) {
      setSrc(value);
      setError(false);
      setLoading(false);
      return undefined;
    }

    const path = extractProofPath(value);
    if (!path) {
      setSrc(null);
      setError(true);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError(false);
    setSrc(null);

    supabase.storage
      .from(PROOF_BUCKET)
      .download(path)
      .then(({ data, error: dlErr }) => {
        if (!active) return;
        if (dlErr || !data) {
          setError(true);
          return;
        }
        objectUrl = URL.createObjectURL(data);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [value]);

  if (loading) {
    return (
      <div className={`p-4 border-2 border-dashed border-[var(--border-color)] text-center text-xs text-[var(--text-secondary)] ${className}`}>
        Caricamento foto privata...
      </div>
    );
  }
  if (error || !src) {
    return (
      <div className={`p-4 border-2 border-dashed border-[var(--border-color)] text-center text-xs text-red-700 ${className}`}>
        Impossibile caricare la foto privata.
      </div>
    );
  }
  return <img src={src} alt={alt} className={className} />;
}

const makeFriendCode = (name) => {
  const clean = (name || 'PET').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || 'PET';
  return `${clean}-${String(Math.floor(1000 + Math.random() * 9000))}`;
};

const getReward = (scope, urgent = false) => {
  if (scope === 'week_urgent') return { type: 'food', amount: 2 };
  if (scope === 'week_generic') return { type: 'coins', amount: 25 };
  if (scope === 'day_urgent' || (scope === 'scheduled' && urgent)) return { type: 'food', amount: 1 };
  return { type: 'coins', amount: 15 };
};

const compressImage = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Errore lettura file'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Immagine non valida'));
      img.onload = () => {
        const maxSide = 720;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width > height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        canvas.toBlob((blob) => resolve({ dataUrl, blob }), 'image/jpeg', 0.65);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

const getInitialTab = () => {
  try {
    const hash = window.location.hash.replace('#', '').trim();
    if (VALID_TABS.includes(hash)) return hash;
    const saved = safeStorage.getItem(TAB_STORAGE_KEY);
    if (saved && VALID_TABS.includes(saved)) return saved;
  } catch { /* ignore */ }
  return 'today';
};

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [tasks, setTasks] = useState([]);
  const [countdowns, setCountdowns] = useState([]);
  const [friends, setFriends] = useState([]);
  const [sharedTasks, setSharedTasks] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [nudges, setNudges] = useState([]);

  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [petSubView, setPetSubView] = useState('habitat');
  const [selectedPetView, setSelectedPetView] = useState('mine');
  const [petMood, setPetMood] = useState('idle');
  const [heartBursts, setHeartBursts] = useState([]);
  const [cuddleBubble, setCuddleBubble] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [toast, setToast] = useState(null);
  const [nudgeBanner, setNudgeBanner] = useState(null);
  const [proofModal, setProofModal] = useState(null);
  const [viewProofModal, setViewProofModal] = useState(null);
  const [pushStatus, setPushStatus] = useState(getPushStatus);

  const toastTimerRef = useRef(null);
  const userId = session?.user?.id || null;

  const showToast = useCallback((msg, icon = '✨') => {
    clearTimeout(toastTimerRef.current);
    setToast({ msg, icon });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  // Gestione sessione Auth
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data?.session || null);
      setAuthLoading(false);
    }).catch(() => {
      if (mounted) setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setProfile(null);
        setTasks([]);
        setCountdowns([]);
        setFriends([]);
        setSharedTasks([]);
        setVerifications([]);
        setNudges([]);
      } else {
        setSession(next);
      }
      setAuthLoading(false);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Salvataggio tab attiva
  useEffect(() => {
    try {
      safeStorage.setItem(TAB_STORAGE_KEY, activeTab);
      window.history.replaceState(null, '', `#${activeTab}`);
    } catch { /* ignore */ }
  }, [activeTab]);

  // Tema e colori dinamici
  useEffect(() => {
    const theme = profile?.theme || 'light';
    const colorId = profile?.color_id || 'emerald';
    document.documentElement.setAttribute('data-theme', theme);
    const palette = COLOR_PALETTES.find((c) => c.id === colorId) || COLOR_PALETTES[0];
    document.documentElement.style.setProperty('--accent', palette.accent);
    if (theme === 'dark') {
      document.documentElement.style.setProperty('--accent-soft', '#1e293b');
      document.documentElement.style.setProperty('--accent-text', '#f8fafc');
    } else {
      document.documentElement.style.setProperty('--accent-soft', palette.soft);
      document.documentElement.style.setProperty('--accent-text', palette.text);
    }
  }, [profile?.theme, profile?.color_id]);

  // Riscossione atomica delle verifiche approvate/rifiutate
  const claimRewards = useCallback(async () => {
    if (!supabase || !userId) return false;
    const { data, error } = await supabase.rpc('claim_verification_results');
    if (error || !data) return false;
    if (data.approved_count > 0) {
      const parts = [];
      if (data.added_food > 0) parts.push(`+${data.added_food} Cibo`);
      if (data.added_coins > 0) parts.push(`+${data.added_coins} Monete`);
      showToast(`Verifica approvata! ${parts.join(' ')}`, '🎉');
      return true;
    }
    if (data.rejected_count > 0) {
      showToast('Una prova è stata rifiutata. Puoi riprovare!', '⚠️');
      return true;
    }
    return false;
  }, [userId, showToast]);

  // Caricamento completo da Supabase
  const loadAll = useCallback(async (uid = userId) => {
    if (!supabase || !uid) return;
    setIsSyncing(true);
    setLoadError(null);
    try {
      let { data: prof, error: pErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle();
      if (pErr) throw pErr;

      if (!prof) {
        const meta = session?.user?.user_metadata || {};
        const fallbackName = meta.username || session?.user?.email?.split('@')[0] || 'Utente';
        const { data: created, error: insErr } = await supabase
          .from('profiles')
          .upsert({
            id: uid,
            username: fallbackName,
            friend_code: makeFriendCode(fallbackName),
            pet_species: meta.pet_species || 'guinea_pig',
            pet_name: meta.pet_name || 'Nocciolina',
          })
          .select()
          .single();
        if (insErr) throw insErr;
        prof = created;
      }

      // Applica decadimento naturale fame se necessario
      const effHunger = computeEffectiveHunger(prof);
      if (prof.hardcore_mode && effHunger === 0 && !prof.is_dead) {
        const { data: deadProf } = await supabase
          .from('profiles')
          .update({ hunger: 0, is_dead: true, updated_at: new Date().toISOString() })
          .eq('id', uid)
          .select()
          .single();
        if (deadProf) prof = deadProf;
      }
      setProfile(prof);

      const [tRes, cRes, fRes, sRes, vRes, nRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('user_id', uid).order('created_at', { ascending: true }),
        supabase.from('countdowns').select('*').eq('user_id', uid).order('target_date', { ascending: true }),
        supabase.from('friendships').select('*').or(`user_id.eq.${uid},friend_id.eq.${uid}`),
        supabase.from('shared_tasks').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order('created_at', { ascending: false }).limit(50),
        supabase.from('task_verifications').select('*').or(`sender_id.eq.${uid},verifier_id.eq.${uid}`).order('created_at', { ascending: false }).limit(50),
        supabase.from('nudges').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order('created_at', { ascending: false }).limit(30),
      ]);

      if (tRes.data) setTasks(tRes.data);
      if (cRes.data) setCountdowns(cRes.data);
      if (sRes.data) setSharedTasks(sRes.data);
      if (vRes.data) setVerifications(vRes.data);
      if (nRes.data) setNudges(nRes.data);

      const friendRows = fRes.data || [];
      const friendIds = Array.from(
        new Set(friendRows.map((r) => (r.user_id === uid ? r.friend_id : r.user_id)))
      ).filter((id) => id !== uid);
      if (friendIds.length > 0) {
        const { data: fp } = await supabase.from('profiles').select('*').in('id', friendIds);
        setFriends(fp || []);
      } else {
        setFriends([]);
      }

      const claimedAny = await claimRewards();
      if (claimedAny) {
        const [pAgain, tAgain, vAgain] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', uid).single(),
          supabase.from('tasks').select('*').eq('user_id', uid).order('created_at', { ascending: true }),
          supabase.from('task_verifications').select('*').or(`sender_id.eq.${uid},verifier_id.eq.${uid}`).order('created_at', { ascending: false }).limit(50),
        ]);
        if (pAgain.data) setProfile(pAgain.data);
        if (tAgain.data) setTasks(tAgain.data);
        if (vAgain.data) setVerifications(vAgain.data);
      }
    } catch (err) {
      setLoadError(err?.message || 'Errore di connessione a Supabase.');
    } finally {
      setIsSyncing(false);
    }
  }, [userId, session?.user, claimRewards]);

  useEffect(() => {
    if (userId) loadAll(userId);
  }, [userId, loadAll]);

  // Realtime + sync al ritorno in primo piano
  useEffect(() => {
    if (!supabase || !userId) return;
    const channel = supabase
      .channel(`taskpet-duo-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${userId}` }, () => loadAll(userId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'countdowns', filter: `user_id=eq.${userId}` }, () => loadAll(userId))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        if (payload.new.id === userId) setProfile(payload.new);
        else setFriends((prev) => prev.map((f) => (f.id === payload.new.id ? payload.new : f)));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_tasks' }, (payload) => {
        const row = payload.new;
        if (!row || (row.sender_id !== userId && row.receiver_id !== userId)) return;
        if (payload.eventType === 'INSERT' && row.receiver_id === userId) {
          showToast(`Nuova task proposta: "${row.task_title}"`, '📌');
          showLocalDeviceNotification('TaskPet — Nuova Task', row.task_title);
        }
        loadAll(userId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_verifications' }, (payload) => {
        const row = payload.new;
        if (!row || (row.sender_id !== userId && row.verifier_id !== userId)) return;
        if (payload.eventType === 'INSERT' && row.verifier_id === userId) {
          showToast(`Verifica richiesta: "${row.task_title}"`, '🛡️');
          showLocalDeviceNotification('TaskPet — Verifica Richiesta', row.task_title);
        }
        loadAll(userId);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'nudges' }, (payload) => {
        const row = payload.new;
        if (!row || (row.sender_id !== userId && row.receiver_id !== userId)) return;
        if (row.receiver_id === userId) {
          setPetMood('nudge');
          setTimeout(() => setPetMood('idle'), 900);
          setNudgeBanner({ id: row.id, message: row.message });
          showLocalDeviceNotification('TaskPet — Nudge!', row.message);
        }
        setNudges((prev) => [row, ...prev.filter((n) => n.id !== row.id)].slice(0, 30));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => loadAll(userId))
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') loadAll(userId);
    };
    document.addEventListener('visibilitychange', onVisible);
    const fallbackTimer = setInterval(() => {
      if (document.visibilityState === 'visible') loadAll(userId);
    }, 60000);

    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(fallbackTimer);
    };
  }, [userId, loadAll, showToast]);

  // Azione: aggiorna profilo subito su Supabase
  const patchProfile = async (patch, successMsg = null) => {
    if (!supabase || !userId || !profile) return false;
    const { data, error } = await supabase
      .from('profiles')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select()
      .single();
    if (error) {
      showToast('Errore salvataggio: ' + error.message, '⚠️');
      return false;
    }
    setProfile(data);
    if (successMsg) showToast(successMsg, '✅');
    return true;
  };

  // Segna notifiche come viste quando apri la tab
  useEffect(() => {
    if (activeTab === 'notifications' && profile && userId && supabase) {
      const now = new Date().toISOString();
      supabase.from('profiles').update({ last_seen_notif_at: now }).eq('id', userId).then(() => {
        setProfile((prev) => (prev ? { ...prev, last_seen_notif_at: now } : prev));
      });
    }
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Azione: abilita notifiche push
  const handleEnablePush = async () => {
    try {
      const res = await subscribeDevicePush(userId);
      setPushStatus(getPushStatus());
      if (res.status === 'subscribed') {
        showToast('Notifiche push attivate anche ad app chiusa!', '🔔');
      } else {
        showToast('Notifiche browser attive (manca VITE_VAPID_PUBLIC_KEY per il push a schermo spento).', '🔔');
      }
    } catch (err) {
      setPushStatus(getPushStatus());
      showToast(err.message, '📱');
    }
  };

  // Azione: aggiungi task (e opzionalmente condividi con amico via shared_tasks pending)
  const addTask = async ({ title, scope, scheduledDate, repeatType = 'none', repeatDays = [], urgent = false, shareWithIds = [] }) => {
    const clean = title.trim();
    if (!clean || !supabase || !userId) return;

    const { data: inserted, error } = await supabase
      .from('tasks')
      .insert({
        user_id: userId,
        title: clean,
        scope,
        scheduled_date: scheduledDate || getTodayStr(),
        urgent: scope === 'day_urgent' || scope === 'week_urgent' || urgent,
        repeat_type: repeatType,
        repeat_days: repeatType === 'specific_days' ? repeatDays : [],
      })
      .select()
      .single();

    if (error) {
      showToast('Errore creazione task: ' + error.message, '⚠️');
      return;
    }
    setTasks((prev) => [...prev, inserted]);

    // Condividi tramite tag @amico o pulsanti selezionati
    const targetFriends = friends.filter(
      (f) =>
        shareWithIds.includes(f.id) ||
        clean.toLowerCase().includes(`@${f.username.toLowerCase().replace(/\s+/g, '')}`)
    );

    if (targetFriends.length > 0) {
      const payloads = targetFriends.map((f) => ({
        sender_id: userId,
        receiver_id: f.id,
        category: scope,
        task_title: clean,
        scheduled_date: scheduledDate || getTodayStr(),
        urgent: scope === 'day_urgent' || scope === 'week_urgent' || urgent,
        repeat_type: repeatType,
        repeat_days: repeatType === 'specific_days' ? repeatDays : [],
        status: 'pending',
      }));
      const { error: sErr } = await supabase.from('shared_tasks').insert(payloads);
      if (sErr) {
        showToast('Task creata, ma errore invio all’amico: ' + sErr.message, '⚠️');
      } else {
        showToast(`Proposta inviata a ${targetFriends.map((f) => '@' + f.username).join(', ')}!`, '📤');
      }
    }
  };

  // Azione: accetta o rifiuta proposta condivisa
  const respondSharedTask = async (st, accept) => {
    if (!supabase || !userId) return;
    const { data: updated, error } = await supabase
      .from('shared_tasks')
      .update({ status: accept ? 'accepted' : 'rejected' })
      .eq('id', st.id)
      .eq('receiver_id', userId)
      .eq('status', 'pending')
      .select()
      .maybeSingle();

    if (error) {
      showToast('Errore: ' + error.message, '⚠️');
      return;
    }
    if (!updated) {
      loadAll(userId);
      return;
    }

    if (accept) {
      const { error: insErr } = await supabase.from('tasks').insert({
        user_id: userId,
        title: st.task_title,
        scope: st.category,
        scheduled_date: st.scheduled_date,
        urgent: st.urgent,
        repeat_type: st.repeat_type || 'none',
        repeat_days: st.repeat_days || [],
        shared_from_id: st.sender_id,
      });
      if (insErr) showToast('Errore aggiunta task: ' + insErr.message, '⚠️');
      else showToast(`Task "${st.task_title}" aggiunta alla tua lista!`, '✅');
    } else {
      showToast('Task rifiutata.', 'ℹ️');
    }
    loadAll(userId);
  };

  // Azione: click sulla spunta di una task
  const onToggleTask = async (task, periodKey) => {
    const info = task.completed_dates?.[periodKey];
    const reward = getReward(task.scope, task.urgent);

    if (info?.done || info?.pending) {
      const nextDates = { ...(task.completed_dates || {}) };
      delete nextDates[periodKey];
      const { error } = await supabase
        .from('tasks')
        .update({ completed_dates: nextDates, updated_at: new Date().toISOString() })
        .eq('id', task.id);
      if (error) {
        showToast('Errore aggiornamento: ' + error.message, '⚠️');
        return;
      }
      if (info.done && profile) {
        const patch =
          reward.type === 'food'
            ? { food: Math.max(0, profile.food - reward.amount) }
            : { coins: Math.max(0, profile.coins - reward.amount) };
        await patchProfile(patch);
      } else if (info.pending) {
        showToast('Spunta rimossa (la richiesta già inviata resta nella casella dell’amico).', 'ℹ️');
      }
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed_dates: nextDates } : t)));
      return;
    }

    setProofModal({ task, periodKey, reward });
  };

  // Azione: conferma completamento con eventuale foto privata e verifica amico
  const confirmProof = async ({ photoBlob, note, verifierFriendId }) => {
    if (!proofModal || !supabase || !userId || !profile) return;
    const { task, periodKey, reward } = proofModal;
    let photoPath = null;

    if (photoBlob) {
      const uniqueSuffix = Math.random().toString(36).slice(2, 8);
      const path = `${userId}/${Date.now()}-${uniqueSuffix}.jpg`;
      const { error: upErr } = await supabase.storage
        .from(PROOF_BUCKET)
        .upload(path, photoBlob, { contentType: 'image/jpeg', upsert: false });
      if (upErr) {
        showToast('Errore upload foto (controlla bucket task-proofs): ' + upErr.message, '⚠️');
        return;
      }
      photoPath = path;
    }

    const nowIso = new Date().toISOString();

    if (verifierFriendId) {
      const verifier = friends.find((f) => f.id === verifierFriendId);
      const { error: vErr } = await supabase.from('task_verifications').insert({
        task_id: task.id,
        target_date: periodKey,
        sender_id: userId,
        verifier_id: verifierFriendId,
        task_title: task.title,
        reward_type: reward.type,
        reward_amount: reward.amount,
        proof_photo_url: photoPath,
        proof_note: note,
        status: 'pending',
        reward_claimed: false,
      });
      if (vErr) {
        showToast('Errore invio verifica: ' + vErr.message, '⚠️');
        return;
      }
      const nextDates = {
        ...(task.completed_dates || {}),
        [periodKey]: { done: false, pending: true, verifier_name: verifier?.username || 'Amico', proof_url: photoPath, proof_note: note, completed_at: nowIso },
      };
      await supabase.from('tasks').update({ completed_dates: nextDates, updated_at: nowIso }).eq('id', task.id);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed_dates: nextDates } : t)));
      showToast(`Prova inviata a ${verifier?.username || 'Amico'}!`, '📩');
      setProofModal(null);
      loadAll(userId);
      return;
    }

    const nextDates = {
      ...(task.completed_dates || {}),
      [periodKey]: { done: true, pending: false, proof_url: photoPath, proof_note: note, completed_at: nowIso },
    };
    const { error: tErr } = await supabase
      .from('tasks')
      .update({ completed_dates: nextDates, updated_at: nowIso })
      .eq('id', task.id);
    if (tErr) {
      showToast('Errore salvataggio task: ' + tErr.message, '⚠️');
      return;
    }
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed_dates: nextDates } : t)));

    const patch =
      reward.type === 'food'
        ? { food: profile.food + reward.amount }
        : { coins: profile.coins + reward.amount };
    await patchProfile(patch);
    showToast(
      reward.type === 'food' ? `Completata! +${reward.amount} Cibo` : `Completata! +${reward.amount} Monete`,
      reward.type === 'food' ? '🥕' : '🪙'
    );
    setProofModal(null);
  };

  // Azione: elimina task
  const deleteTask = async (taskId) => {
    const { error } = await supabase.from('tasks').delete().eq('id', taskId);
    if (error) {
      showToast('Errore eliminazione: ' + error.message, '⚠️');
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  // Azione: approva/rifiuta verifica amico
  const decideVerification = async (id, approve) => {
    const { error } = await supabase
      .from('task_verifications')
      .update({ status: approve ? 'approved' : 'rejected' })
      .eq('id', id)
      .eq('verifier_id', userId)
      .eq('status', 'pending');
    if (error) {
      showToast('Errore verifica: ' + error.message, '⚠️');
      return;
    }
    showToast(approve ? 'Task approvata!' : 'Prova rifiutata.', approve ? '✅' : '❌');
    loadAll(userId);
  };

  // Azioni Pet
  const effectiveHunger = computeEffectiveHunger(profile);

  const handlePetMine = async () => {
    if (!profile || profile.is_dead) return;
    setPetMood('happy');
    setTimeout(() => setPetMood('idle'), 900);
    setCuddleBubble(CUDDLE_MESSAGES[Math.floor(Math.random() * CUDDLE_MESSAGES.length)]);
    setTimeout(() => setCuddleBubble(null), 1500);

    const baseId = Date.now() + Math.random();
    const hearts = [
      { id: `${baseId}-1`, x: 50, y: 35, size: 30 },
      { id: `${baseId}-2`, x: 32, y: 42, size: 24 },
      { id: `${baseId}-3`, x: 68, y: 42, size: 24 },
    ];
    setHeartBursts((prev) => [...prev, ...hearts]);
    setTimeout(() => {
      const rem = new Set(hearts.map((h) => h.id));
      setHeartBursts((prev) => prev.filter((h) => !rem.has(h.id)));
    }, 1200);

    const today = getTodayStr();
    const nextCount = profile.cuddles_date === today ? (profile.cuddles_count || 0) + 1 : 1;
    await patchProfile({ cuddles_date: today, cuddles_count: nextCount });
  };

  const handleFeedPet = async () => {
    if (!profile) return;
    if (profile.food <= 0) {
      showToast('Nessun cibo! Completa una task urgente.', '⚠️');
      return;
    }
    setPetMood('happy');
    setTimeout(() => setPetMood('idle'), 900);

    if (profile.is_dead) {
      await patchProfile(
        {
          food: profile.food - 1,
          hunger: 50,
          last_fed_at: new Date().toISOString(),
          is_dead: false,
          generation: (profile.generation || 1) + 1,
          owned_items: ['plant'],
          equipped_items: [],
        },
        `${profile.pet_name} è rinato! Accessori azzerati.`
      );
      return;
    }

    await patchProfile(
      {
        food: profile.food - 1,
        hunger: Math.min(100, effectiveHunger + 25),
        last_fed_at: new Date().toISOString(),
      },
      `${profile.pet_name} ha mangiato! (+25% Sazietà)`
    );
  };

  const handleBuyOrEquip = async (item) => {
    if (!profile || profile.is_dead) {
      showToast('Fai prima rinascere il tuo animale!', '💀');
      return;
    }
    const owned = profile.owned_items || [];
    const equipped = profile.equipped_items || [];
    if (owned.includes(item.id)) {
      const nextEq = equipped.includes(item.id)
        ? equipped.filter((i) => i !== item.id)
        : [...equipped, item.id];
      await patchProfile({ equipped_items: nextEq });
      return;
    }
    if (profile.coins < item.price) {
      showToast('Monete insufficienti!', '🪙');
      return;
    }
    await patchProfile(
      {
        coins: profile.coins - item.price,
        owned_items: [...owned, item.id],
        equipped_items: [...equipped, item.id],
      },
      `Acquistato: ${item.name}!`
    );
  };

  const handleBuyOrSelectBg = async (bg) => {
    if (!profile || profile.is_dead) {
      showToast('Fai prima rinascere il tuo animale!', '💀');
      return;
    }
    const unlocked = profile.unlocked_backgrounds || ['meadow', 'cozy_room'];
    if (unlocked.includes(bg.id)) {
      await patchProfile({ background: bg.id });
      return;
    }
    if (profile.coins < bg.price) {
      showToast('Monete insufficienti!', '🪙');
      return;
    }
    await patchProfile(
      {
        coins: profile.coins - bg.price,
        background: bg.id,
        unlocked_backgrounds: [...unlocked, bg.id],
      },
      `Sbloccato: ${bg.name}!`
    );
  };

  // Azioni Social
  const handleSendNudge = async (friend) => {
    if (!supabase || !userId || !profile) return;
    setPetMood('nudge');
    setTimeout(() => setPetMood('idle'), 600);
    const { data, error } = await supabase
      .from('nudges')
      .insert({
        sender_id: userId,
        receiver_id: friend.id,
        message: `${profile.username} ti ha mandato un nudge!`,
      })
      .select()
      .single();
    if (error) {
      showToast('Errore invio nudge: ' + error.message, '⚠️');
      return;
    }
    setNudges((prev) => [data, ...prev].slice(0, 30));
    showToast(`Nudge inviato a ${friend.username}!`, '👋');
  };

  const handleConnectFriend = async (codeRaw) => {
    const clean = codeRaw.trim().toUpperCase();
    if (!clean || !profile) return;
    if (clean === profile.friend_code) {
      showToast('Non puoi aggiungere te stesso!', '⚠️');
      return;
    }
    const { data: target, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('friend_code', clean)
      .maybeSingle();
    if (error || !target) {
      showToast('Nessun utente trovato con quel codice.', '🔍');
      return;
    }
    if (friends.some((f) => f.id === target.id)) {
      showToast(`${target.username} è già collegato!`, 'ℹ️');
      return;
    }
    const { error: insErr } = await supabase.from('friendships').insert({
      user_id: userId,
      friend_id: target.id,
    });
    if (insErr) {
      showToast('Errore collegamento: ' + insErr.message, '⚠️');
      return;
    }
    showToast(`Collegato con ${target.username}!`, '🎉');
    loadAll(userId);
  };

  const handleRemoveFriend = async (friendId) => {
    const { error } = await supabase
      .from('friendships')
      .delete()
      .or(`and(user_id.eq.${userId},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${userId})`);
    if (error) {
      showToast('Errore rimozione: ' + error.message, '⚠️');
      return;
    }
    setFriends((prev) => prev.filter((f) => f.id !== friendId));
    if (selectedPetView === friendId) setSelectedPetView('mine');
    showToast('Collegamento rimosso.', 'ℹ️');
  };

  // Configurazione mancante
  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-slate-900">
        <div className="max-w-md w-full bg-white pixel-box p-6 space-y-3">
          <h1 className="pixel-font text-sm text-red-700">CONFIGURAZIONE MANCANTE</h1>
          <p className="text-base">
            Mancano i Secrets <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> nelle GitHub Actions (oppure nel file <code>.env</code> locale).
          </p>
        </div>
      </div>
    );
  }

  if (authLoading || (session && !profile && !loadError)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="pixel-box bg-[var(--bg-card)] p-6 text-center space-y-3">
          <div className="pixel-font text-xs">CARICAMENTO...</div>
          {session && (
            <button onClick={() => supabase.auth.signOut()} className="px-3 py-1.5 pixel-btn bg-[var(--bg-primary)] text-xs font-bold">
              Esci
            </button>
          )}
        </div>
      </div>
    );
  }

  if (session && loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-slate-900">
        <div className="max-w-md w-full bg-white pixel-box p-6 space-y-4">
          <h2 className="pixel-font text-sm text-red-700">ERRORE DATABASE</h2>
          <p className="text-sm font-bold break-words">{loadError}</p>
          <p className="text-xs text-slate-600">
            Assicurati di aver eseguito <code>supabase/schema.sql</code> nel SQL Editor del tuo progetto Supabase.
          </p>
          <div className="flex gap-2">
            <button onClick={() => loadAll(userId)} className="flex-1 py-2 pixel-btn bg-emerald-700 text-white text-xs font-bold">Riprova</button>
            <button onClick={() => supabase.auth.signOut()} className="flex-1 py-2 pixel-btn bg-slate-200 text-xs font-bold">Esci</button>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthScreen onError={(m) => showToast(m, '⚠️')} />;
  }

  const todayIso = getTodayStr();
  const weekKey = getWeekKey();

  const pendingIncomingShared = sharedTasks.filter((s) => s.receiver_id === userId && s.status === 'pending');
  const pendingIncomingVerif = verifications.filter((v) => v.verifier_id === userId && v.status === 'pending');
  const unreadNudges = nudges.filter((n) => n.receiver_id === userId && n.created_at > (profile?.last_seen_notif_at || '1970-01-01'));
  const badgeCount = pendingIncomingVerif.length + pendingIncomingShared.length + (activeTab === 'notifications' ? 0 : unreadNudges.length);

  const upcomingCountdowns = [...countdowns].filter((c) => c.target_date >= todayIso);
  const nextCountdown = upcomingCountdowns[0] || null;

  return (
    <div className="min-h-screen safe-bottom">
      {nudgeBanner && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-md px-4 py-3 pixel-box bg-amber-300 text-slate-950 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-2xl">👋</span>
            <p className="font-bold leading-tight break-words">{nudgeBanner.message}</p>
          </div>
          <button onClick={() => setNudgeBanner(null)} className="p-1 pixel-btn bg-white text-slate-900 shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-50 flex items-center gap-2.5 px-4 py-3 pixel-box bg-[var(--bg-card)]">
          <span className="text-xl shrink-0">{toast.icon}</span>
          <span className="text-base font-bold break-words">{toast.msg}</span>
        </div>
      )}

      {proofModal && (
        <ProofModal
          modalData={proofModal}
          friends={friends}
          onClose={() => setProofModal(null)}
          onConfirm={confirmProof}
        />
      )}

      {viewProofModal && (
        <ViewProofModal data={viewProofModal} onClose={() => setViewProofModal(null)} />
      )}

      <header className="sticky top-0 z-30 safe-top border-b-4 border-[var(--border-color)] bg-[var(--bg-card)]">
        <div className="max-w-5xl mx-auto px-4 pt-3 pb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1 pixel-box-sm bg-[var(--accent-soft)] shrink-0">
              <PixelPetSprite species={profile.pet_species} size={40} isDead={profile.is_dead} />
            </div>
            <div className="min-w-0">
              <h1 className="pixel-font text-xs sm:text-sm truncate">TASKPET</h1>
              <p className="text-sm text-[var(--text-secondary)] truncate">
                {profile.username} • {profile.pet_name} (Gen.{profile.generation || 1})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 px-2.5 py-1 pixel-box-sm bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 font-bold">
              <Utensils className="w-4 h-4" />
              <span>{profile.food}</span>
            </div>
            <div className="flex items-center gap-1 px-2.5 py-1 pixel-box-sm bg-yellow-100 dark:bg-yellow-950 text-yellow-900 dark:text-yellow-200 font-bold">
              <Coins className="w-4 h-4" />
              <span>{profile.coins}</span>
            </div>
            <button onClick={() => loadAll(userId)} className="p-2 pixel-btn bg-[var(--bg-primary)]" title="Aggiorna">
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setActiveTab('notifications')}
              className={`relative p-2 pixel-btn ${activeTab === 'notifications' ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-primary)]'}`}
              title="Notifiche"
            >
              <Bell className="w-4 h-4" />
              {badgeCount > 0 && (
                <span className="absolute -top-2 -right-2 min-w-[20px] px-1 bg-red-700 text-white text-[11px] font-bold border-2 border-[var(--border-color)] text-center leading-tight">
                  {badgeCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <nav className="max-w-5xl mx-auto px-4 flex justify-around sm:justify-start gap-2 pt-1">
          {[
            { id: 'today', label: 'Oggi', icon: (a) => <Flame className={`w-5 h-5 ${a ? 'text-white' : ''}`} /> },
            { id: 'plan', label: 'Calendario', icon: (a) => <CalendarIcon className={`w-5 h-5 ${a ? 'text-white' : ''}`} /> },
            { id: 'pet', label: 'Animale', icon: (a) => <PixelPawIcon size={20} color={a ? '#fff' : 'currentColor'} /> },
            { id: 'profile', label: 'Profilo', icon: (a) => <User className={`w-5 h-5 ${a ? 'text-white' : ''}`} /> },
          ].map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setActiveTab(t.id);
                  if (t.id === 'pet') setPetSubView('habitat');
                }}
                aria-label={t.label}
                title={t.label}
                className={`px-5 py-2 border-t-3 border-x-3 border-[var(--border-color)] flex items-center justify-center ${
                  active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-primary)] text-[var(--text-secondary)]'
                }`}
              >
                {t.icon(active)}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5">
        {activeTab === 'today' && (
          <TodayView
            tasks={tasks}
            friends={friends}
            todayIso={todayIso}
            weekKey={weekKey}
            nextCountdown={nextCountdown}
            pendingShared={pendingIncomingShared}
            onRespondShared={respondSharedTask}
            onAdd={addTask}
            onToggle={onToggleTask}
            onDelete={deleteTask}
            onViewProof={(task, pk) => {
              const info = task.completed_dates?.[pk];
              if (!info) return;
              setViewProofModal({ title: task.title, photo: info.proof_url, note: info.proof_note, pending: info.pending, verifierName: info.verifier_name });
            }}
          />
        )}

        {activeTab === 'plan' && (
          <PlanView
            tasks={tasks}
            countdowns={countdowns}
            friends={friends}
            todayIso={todayIso}
            onAddTask={addTask}
            onToggle={onToggleTask}
            onDeleteTask={deleteTask}
            onAddCountdown={async (title, targetDate) => {
              const { error } = await supabase.from('countdowns').insert({ user_id: userId, title, target_date: targetDate });
              if (error) showToast('Errore: ' + error.message, '⚠️');
              else loadAll(userId);
            }}
            onDeleteCountdown={async (id) => {
              await supabase.from('countdowns').delete().eq('id', id);
              setCountdowns((prev) => prev.filter((c) => c.id !== id));
            }}
            onViewProof={(task, pk) => {
              const info = task.completed_dates?.[pk];
              if (!info) return;
              setViewProofModal({ title: `${task.title} (${formatDateIT(pk)})`, photo: info.proof_url, note: info.proof_note, pending: info.pending, verifierName: info.verifier_name });
            }}
          />
        )}

        {activeTab === 'pet' && (
          <PetView
            profile={profile}
            hunger={effectiveHunger}
            friends={friends}
            subView={petSubView}
            setSubView={setPetSubView}
            selectedPetView={selectedPetView}
            setSelectedPetView={setSelectedPetView}
            petMood={petMood}
            heartBursts={heartBursts}
            cuddleBubble={cuddleBubble}
            onFeed={handleFeedPet}
            onPetMine={handlePetMine}
            onBuyOrEquip={handleBuyOrEquip}
            onBuyOrSelectBg={handleBuyOrSelectBg}
            onNudge={handleSendNudge}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsView
            myUserId={userId}
            friends={friends}
            sharedTasks={sharedTasks}
            verifications={verifications}
            nudges={nudges}
            pushStatus={pushStatus}
            onEnablePush={handleEnablePush}
            onRespondShared={respondSharedTask}
            onDecideVerification={decideVerification}
            onRefresh={() => loadAll(userId)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            profile={profile}
            friends={friends}
            pushStatus={pushStatus}
            onEnablePush={handleEnablePush}
            onSaveProfile={(patch) => patchProfile(patch, 'Profilo aggiornato!')}
            onConnectFriend={handleConnectFriend}
            onRemoveFriend={handleRemoveFriend}
            onCopyCode={() => {
              navigator.clipboard?.writeText(profile.friend_code);
              showToast('Codice copiato!', '📋');
            }}
            onLogout={() => supabase.auth.signOut()}
          />
        )}
      </main>
    </div>
  );
}

/* ========================= OGGI ========================= */
function TodayView({ tasks, friends, todayIso, weekKey, nextCountdown, pendingShared, onRespondShared, onAdd, onToggle, onDelete, onViewProof }) {
  const [openDay, setOpenDay] = useState(true);
  const [openWeek, setOpenWeek] = useState(true);
  const [openOverdue, setOpenOverdue] = useState(true);

  const getFriendName = (id) => friends.find((f) => f.id === id)?.username || 'Amico';

  const dayUrgent = tasks.filter(
    (t) => (t.scope === 'day_urgent' && matchesRecurrence(t, todayIso)) || (t.scope === 'scheduled' && t.urgent && matchesRecurrence(t, todayIso))
  );
  const dayGeneric = tasks.filter(
    (t) => (t.scope === 'day_generic' && matchesRecurrence(t, todayIso)) || (t.scope === 'scheduled' && !t.urgent && matchesRecurrence(t, todayIso))
  );
  const weekUrgent = tasks.filter(
    (t) => t.scope === 'week_urgent' && ((t.repeat_type !== 'none' && t.scheduled_date <= todayIso) || getWeekKey(parseLocalDate(t.scheduled_date)) === weekKey)
  );
  const weekGeneric = tasks.filter(
    (t) => t.scope === 'week_generic' && ((t.repeat_type !== 'none' && t.scheduled_date <= todayIso) || getWeekKey(parseLocalDate(t.scheduled_date)) === weekKey)
  );

  // Task giornaliere non ripetute rimaste indietro
  const overdue = tasks.filter(
    (t) =>
      (t.scope === 'day_urgent' || t.scope === 'day_generic') &&
      t.repeat_type === 'none' &&
      t.scheduled_date < todayIso &&
      !t.completed_dates?.[t.scheduled_date]?.done
  );

  const dayTotal = dayUrgent.length + dayGeneric.length;
  const dayDone = [...dayUrgent, ...dayGeneric].filter((t) => t.completed_dates?.[getPeriodKey(t, todayIso, weekKey)]?.done).length;
  const weekTotal = weekUrgent.length + weekGeneric.length;
  const weekDone = [...weekUrgent, ...weekGeneric].filter((t) => t.completed_dates?.[getPeriodKey(t, todayIso, weekKey)]?.done).length;

  const daysDiff = (iso) => Math.ceil((parseLocalDate(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);

  return (
    <div className="space-y-5">
      {nextCountdown && (
        <div className="p-4 pixel-box flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}>
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase block opacity-80">Prossima scadenza</span>
              <p className="text-lg font-bold break-words">{nextCountdown.title} — {formatDateIT(nextCountdown.target_date)}</p>
            </div>
          </div>
          <span className="px-3 py-1.5 pixel-box-sm bg-[var(--bg-card)] text-[var(--text-primary)] pixel-font text-xs">
            {daysDiff(nextCountdown.target_date) === 0 ? 'OGGI!' : `-${daysDiff(nextCountdown.target_date)} GG`}
          </span>
        </div>
      )}

      {/* Proposte condivise in attesa di accettazione */}
      {pendingShared.length > 0 && (
        <div className="p-4 pixel-box bg-fuchsia-100 dark:bg-fuchsia-950 text-slate-950 dark:text-fuchsia-50 space-y-2.5">
          <h3 className="pixel-font text-xs flex items-center gap-2">
            <AtSign className="w-4 h-4" /> TASK PROPOSTE IN ATTESA ({pendingShared.length})
          </h3>
          {pendingShared.map((st) => (
            <div key={st.id} className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-base break-words">{st.task_title}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Da @{getFriendName(st.sender_id)} • {formatDateIT(st.scheduled_date)} • {st.urgent ? 'Urgente (+Cibo)' : 'Generica (+Monete)'}
                </p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button onClick={() => onRespondShared(st, true)} className="px-3 py-1 pixel-btn bg-emerald-700 text-white text-xs font-bold flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Accetta
                </button>
                <button onClick={() => onRespondShared(st, false)} className="px-3 py-1 pixel-btn bg-red-700 text-white text-xs font-bold flex items-center gap-1">
                  <Ban className="w-3.5 h-3.5" /> Rifiuta
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Arretrate */}
      {overdue.length > 0 && (
        <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
          <button onClick={() => setOpenOverdue(!openOverdue)} className="w-full px-4 py-3 flex items-center justify-between bg-amber-600 text-white">
            <span className="pixel-font text-xs flex items-center gap-2">
              {openOverdue ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
              <AlertTriangle className="w-4 h-4" /> ARRETRATE ({overdue.length})
            </span>
          </button>
          {openOverdue && (
            <div className="p-3 space-y-2 bg-[var(--bg-primary)]">
              {overdue.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  periodKey={t.scheduled_date}
                  showDate
                  friends={friends}
                  onToggle={() => onToggle(t, t.scheduled_date)}
                  onDelete={() => onDelete(t.id)}
                  onViewProof={() => onViewProof(t, t.scheduled_date)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Obiettivi del giorno */}
      <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
        <button onClick={() => setOpenDay(!openDay)} className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-white" style={{ backgroundColor: '#b91c1c' }}>
          <span className="pixel-font text-xs sm:text-sm flex items-center gap-2">
            {openDay ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
            OBIETTIVI DEL GIORNO ({formatDateIT(todayIso)})
          </span>
          <span className="px-2.5 py-0.5 bg-black/30 border-2 border-white/70 text-sm font-bold">{dayDone}/{dayTotal}</span>
        </button>
        {openDay && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-primary)]">
            <TaskQuadrant title="Fondamentali del giorno" subtitle="+1 Cibo" badge="URGENTE" badgeClass="bg-red-700 text-white" scope="day_urgent" items={dayUrgent} friends={friends} todayIso={todayIso} weekKey={weekKey} onAdd={onAdd} onToggle={onToggle} onDelete={onDelete} onViewProof={onViewProof} />
            <TaskQuadrant title="Generici del giorno" subtitle="+15 Monete" badge="GIORNALIERA" badgeClass="bg-amber-700 text-white" scope="day_generic" items={dayGeneric} friends={friends} todayIso={todayIso} weekKey={weekKey} onAdd={onAdd} onToggle={onToggle} onDelete={onDelete} onViewProof={onViewProof} />
          </div>
        )}
      </div>

      {/* Obiettivi della settimana */}
      <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
        <button onClick={() => setOpenWeek(!openWeek)} className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-white" style={{ backgroundColor: '#3730a3' }}>
          <span className="pixel-font text-xs sm:text-sm flex items-center gap-2">
            {openWeek ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
            OBIETTIVI DELLA SETTIMANA
          </span>
          <span className="px-2.5 py-0.5 bg-black/30 border-2 border-white/70 text-sm font-bold">{weekDone}/{weekTotal}</span>
        </button>
        {openWeek && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-primary)]">
            <TaskQuadrant title="Fondamentali settimana" subtitle="+2 Cibo" badge="URGENTE" badgeClass="bg-orange-700 text-white" scope="week_urgent" items={weekUrgent} friends={friends} todayIso={todayIso} weekKey={weekKey} onAdd={onAdd} onToggle={onToggle} onDelete={onDelete} onViewProof={onViewProof} />
            <TaskQuadrant title="Generici settimana" subtitle="+25 Monete" badge="SETTIMANALE" badgeClass="bg-cyan-800 text-white" scope="week_generic" items={weekGeneric} friends={friends} todayIso={todayIso} weekKey={weekKey} onAdd={onAdd} onToggle={onToggle} onDelete={onDelete} onViewProof={onViewProof} />
          </div>
        )}
      </div>
    </div>
  );
}

function TaskRow({ task, periodKey, showDate = false, friends = [], onToggle, onDelete, onViewProof }) {
  const info = task.completed_dates?.[periodKey] || {};
  const rep = getRepeatSummary(task.repeat_type, task.repeat_days);
  const fromName = task.shared_from_id ? friends.find((f) => f.id === task.shared_from_id)?.username : null;

  return (
    <div className="flex items-start justify-between gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)]">
      <button onClick={onToggle} className="flex items-start gap-2.5 text-left flex-1 min-w-0">
        {info.done ? (
          <CheckCircle2 className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
        ) : info.pending ? (
          <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        ) : (
          <Circle className="w-5 h-5 text-[var(--text-secondary)] shrink-0 mt-0.5" />
        )}
        <div className="min-w-0 flex-1">
          <span className={`text-base block break-words ${info.done ? 'line-through opacity-60' : ''}`}>{task.title}</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {showDate && <span className="text-xs px-1.5 bg-amber-700 text-white font-bold">{formatDateIT(task.scheduled_date)}</span>}
            {task.scope === 'scheduled' && <span className="text-xs px-1.5 bg-cyan-800 text-white font-bold inline-flex items-center gap-0.5"><CalendarIcon className="w-3 h-3" /> Cal.</span>}
            {fromName && <span className="text-xs px-1.5 bg-fuchsia-800 text-white font-bold">Da @{fromName}</span>}
            {rep && <span className="text-xs px-1.5 bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-color)] font-bold inline-flex items-center gap-0.5"><Repeat className="w-3 h-3" /> {rep}</span>}
            {info.pending && <span className="text-xs px-1.5 bg-amber-700 text-white font-bold">In attesa di {info.verifier_name || 'Amico'}</span>}
          </div>
        </div>
      </button>
      <div className="flex items-center gap-1 shrink-0">
        {(info.proof_url || info.proof_note) && (
          <button onClick={onViewProof} className="p-1.5 text-[var(--accent)]" title="Vedi prova"><Camera className="w-4 h-4" /></button>
        )}
        <button onClick={onDelete} className="p-1 text-[var(--text-secondary)] hover:text-red-600" title="Elimina"><Trash2 className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

function TaskQuadrant({ title, subtitle, badge, badgeClass, scope, items, friends, todayIso, weekKey, onAdd, onToggle, onDelete, onViewProof }) {
  const [input, setInput] = useState('');
  const [repeatType, setRepeatType] = useState('none');
  const [repeatDays, setRepeatDays] = useState([]);
  const [shareIds, setShareIds] = useState([]);
  const [showRep, setShowRep] = useState(false);
  const [showTag, setShowTag] = useState(false);

  const toggleArr = (arr, setArr, val) => setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    await onAdd({ title: input, scope, scheduledDate: todayIso, repeatType, repeatDays, shareWithIds: shareIds });
    setInput('');
    setRepeatType('none');
    setRepeatDays([]);
    setShareIds([]);
    setShowRep(false);
    setShowTag(false);
  };

  return (
    <div className="p-4 pixel-box-sm bg-[var(--bg-card)] flex flex-col justify-between min-w-0">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
          <h4 className="font-bold text-lg leading-snug">{title}</h4>
          <span className={`text-xs font-bold px-2 py-0.5 border-2 border-[var(--border-color)] shrink-0 ${badgeClass}`}>{badge}</span>
        </div>
        <p className="text-sm text-[var(--text-secondary)] mb-3">Ricompensa: {subtitle}</p>
        <div className="space-y-2 mb-3 max-h-64 overflow-y-auto">
          {items.length === 0 && (
            <div className="text-sm text-[var(--text-secondary)] py-3 text-center border-2 border-dashed border-[var(--border-color)]">Nessuna task</div>
          )}
          {items.map((t) => {
            const pk = getPeriodKey(t, todayIso, weekKey);
            return (
              <TaskRow
                key={t.id}
                task={t}
                periodKey={pk}
                friends={friends}
                onToggle={() => onToggle(t, pk)}
                onDelete={() => onDelete(t.id)}
                onViewProof={() => onViewProof(t, pk)}
              />
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Nuova task..." className="flex-1 min-w-0 px-3 py-1.5 pixel-input" />
          <button
            type="button"
            onClick={() => {
              if (friends.length === 1) toggleArr(shareIds, setShareIds, friends[0].id);
              else { setShowTag(!showTag); setShowRep(false); }
            }}
            className={`px-2.5 py-1.5 pixel-btn shrink-0 ${shareIds.length ? 'bg-fuchsia-800 text-white' : 'bg-[var(--bg-primary)]'}`}
            title={friends.length === 1 ? `Invia anche a @${friends[0].username}` : 'Condividi'}
          >
            <AtSign className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => { setShowRep(!showRep); setShowTag(false); }} className={`px-2.5 py-1.5 pixel-btn shrink-0 ${repeatType !== 'none' ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-primary)]'}`} title="Ripeti">
            <Repeat className="w-4 h-4" />
          </button>
          <button type="submit" className="px-3 py-1.5 pixel-btn text-white shrink-0" style={{ backgroundColor: 'var(--accent)' }}><Plus className="w-5 h-5" /></button>
        </div>

        {showTag && (
          <div className="p-2 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-wrap gap-1.5">
            {friends.length === 0 ? <span className="text-xs">Collega un amico nel Profilo!</span> : friends.map((f) => (
              <button type="button" key={f.id} onClick={() => toggleArr(shareIds, setShareIds, f.id)} className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${shareIds.includes(f.id) ? 'bg-fuchsia-800 text-white' : 'bg-[var(--bg-card)]'}`}>
                @{f.username}
              </button>
            ))}
          </div>
        )}

        {showRep && (
          <div className="p-2 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-2">
            <select
              value={repeatType}
              onChange={(e) => {
                const v = e.target.value;
                setRepeatType(v);
                if (v === 'specific_days' && !repeatDays.length) setRepeatDays([getMonDayIndex(new Date())]);
              }}
              className="w-full px-2 py-1 pixel-input"
            >
              {REPEAT_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            {repeatType === 'specific_days' && (
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_LABELS.map((lbl, idx) => (
                  <button type="button" key={lbl} onClick={() => toggleArr(repeatDays, setRepeatDays, idx)} className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${repeatDays.includes(idx) ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-card)]'}`}>
                    {lbl}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

/* ========================= CALENDARIO & COUNTDOWN ========================= */
function PlanView({ tasks, countdowns, friends, todayIso, onAddTask, onToggle, onDeleteTask, onAddCountdown, onDeleteCountdown, onViewProof }) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [repeatType, setRepeatType] = useState('none');
  const [repeatDays, setRepeatDays] = useState([]);
  const [shareIds, setShareIds] = useState([]);
  const [cdTitle, setCdTitle] = useState('');
  const [cdDate, setCdDate] = useState('');

  const scheduled = tasks.filter((t) => t.scope === 'scheduled');
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const offset = getMonDayIndex(new Date(viewYear, viewMonth, 1));
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const dayTasks = scheduled.filter((t) => matchesRecurrence(t, selectedDate));

  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ d, iso, count: scheduled.filter((t) => matchesRecurrence(t, iso)).length });
  }

  const handleSchedule = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAddTask({ title, scope: 'scheduled', scheduledDate: selectedDate, urgent, repeatType, repeatDays, shareWithIds: shareIds });
    setTitle(''); setRepeatType('none'); setRepeatDays([]); setShareIds([]);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 p-4 sm:p-5 pixel-box bg-[var(--bg-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button onClick={() => viewMonth === 0 ? (setViewMonth(11), setViewYear((y) => y - 1)) : setViewMonth((m) => m - 1)} className="p-1.5 pixel-btn bg-[var(--bg-primary)]"><ChevronLeft className="w-4 h-4" /></button>
            <h2 className="pixel-font text-xs sm:text-sm capitalize px-1">{monthLabel}</h2>
            <button onClick={() => viewMonth === 11 ? (setViewMonth(0), setViewYear((y) => y + 1)) : setViewMonth((m) => m + 1)} className="p-1.5 pixel-btn bg-[var(--bg-primary)]"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button onClick={() => { setViewYear(now.getFullYear()); setViewMonth(now.getMonth()); setSelectedDate(todayIso); }} className="px-3 py-1 pixel-btn bg-[var(--accent)] text-white text-xs font-bold">OGGI</button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-[var(--text-secondary)]">
          {WEEKDAYS_MON.map((w) => <div key={w}>{w}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((c, idx) =>
            !c ? <div key={`e-${idx}`} /> : (
              <button
                key={c.iso}
                onClick={() => setSelectedDate(c.iso)}
                className={`p-1.5 border-2 text-center ${
                  c.iso === selectedDate
                    ? 'border-[var(--border-color)] bg-[var(--accent)] text-white font-bold'
                    : c.iso === todayIso
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold'
                    : 'border-[var(--border-color)]'
                }`}
              >
                <div>{c.d}</div>
                {c.count > 0 && <div className="text-[11px] font-bold">[{c.count}]</div>}
              </button>
            )
          )}
        </div>

        <div className="p-3.5 border-3 border-[var(--accent)] bg-[var(--bg-primary)] space-y-3">
          <h3 className="pixel-font text-xs text-[var(--accent)]">TASK DEL {formatDateIT(selectedDate)}</h3>
          <div className="space-y-2">
            {dayTasks.length === 0 && <p className="text-sm text-[var(--text-secondary)]">Nessuna task in questa data.</p>}
            {dayTasks.map((t) => (
              <TaskRow key={t.id} task={t} periodKey={selectedDate} friends={friends} onToggle={() => onToggle(t, selectedDate)} onDelete={() => onDeleteTask(t.id)} onViewProof={() => onViewProof(t, selectedDate)} />
            ))}
          </div>
          <form onSubmit={handleSchedule} className="space-y-2 pt-2 border-t-2 border-[var(--border-color)]">
            <div className="flex flex-wrap gap-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Task dal ${formatDateIT(selectedDate)}...`} className="flex-1 min-w-[160px] px-3 py-1.5 pixel-input" />
              <label className="flex items-center gap-1.5 text-sm font-bold px-2.5 py-1.5 border-2 border-[var(--border-color)] bg-[var(--bg-card)]">
                <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgente
              </label>
            </div>
            {friends.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold">Condividi:</span>
                {friends.map((f) => (
                  <button type="button" key={f.id} onClick={() => setShareIds((p) => p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id])} className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${shareIds.includes(f.id) ? 'bg-fuchsia-800 text-white' : 'bg-[var(--bg-card)]'}`}>
                    @{f.username}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <select value={repeatType} onChange={(e) => { setRepeatType(e.target.value); if (e.target.value === 'specific_days' && !repeatDays.length) setRepeatDays([getMonDayIndex(parseLocalDate(selectedDate))]); }} className="flex-1 px-2 py-1.5 pixel-input">
                {REPEAT_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <button type="submit" className="px-4 py-1.5 pixel-btn text-white text-sm font-bold" style={{ backgroundColor: 'var(--accent)' }}>+ Aggiungi</button>
            </div>
            {repeatType === 'specific_days' && (
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_LABELS.map((lbl, idx) => (
                  <button type="button" key={lbl} onClick={() => setRepeatDays((p) => p.includes(idx) ? p.filter((x) => x !== idx) : [...p, idx])} className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${repeatDays.includes(idx) ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-card)]'}`}>{lbl}</button>
                ))}
              </div>
            )}
          </form>
        </div>
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)] h-fit space-y-3">
        <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2"><Clock className="w-5 h-5 text-[var(--accent)]" /> COUNTDOWN</h2>
        <form onSubmit={(e) => { e.preventDefault(); if (cdTitle.trim() && cdDate) { onAddCountdown(cdTitle.trim(), cdDate); setCdTitle(''); setCdDate(''); } }} className="space-y-2">
          <input value={cdTitle} onChange={(e) => setCdTitle(e.target.value)} placeholder="Nome evento..." className="w-full px-3 py-1.5 pixel-input" />
          <div className="flex gap-2">
            <input type="date" value={cdDate} onChange={(e) => setCdDate(e.target.value)} className="flex-1 min-w-0 px-2 py-1.5 pixel-input" />
            <button type="submit" className="px-4 py-1.5 pixel-btn text-white font-bold" style={{ backgroundColor: 'var(--accent)' }}>+</button>
          </div>
        </form>
        <div className="space-y-2 pt-2">
          {countdowns.map((c) => {
            const diff = Math.ceil((parseLocalDate(c.target_date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
            return (
              <div key={c.id} className="p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold break-words">{c.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{formatDateIT(c.target_date)}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 bg-[var(--accent)] text-white text-xs font-bold">{diff > 0 ? `-${diff} gg` : diff === 0 ? 'OGGI!' : 'Passato'}</span>
                  <button onClick={() => onDeleteCountdown(c.id)} className="p-1 text-[var(--text-secondary)] hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ========================= ANIMALE & NEGOZIO ========================= */
function PetView({ profile, hunger, friends, subView, setSubView, selectedPetView, setSelectedPetView, petMood, heartBursts, cuddleBubble, onFeed, onPetMine, onBuyOrEquip, onBuyOrSelectBg, onNudge }) {
  const isMine = selectedPetView === 'mine';
  const friend = !isMine ? friends.find((f) => f.id === selectedPetView) : null;
  const shown = isMine ? profile : friend;
  if (!shown) return null;

  const shownHunger = isMine ? hunger : computeEffectiveHunger(friend);
  const species = PET_SPECIES.find((p) => p.id === shown.pet_species) || PET_SPECIES[0];
  const cuddles = profile.cuddles_date === getTodayStr() ? profile.cuddles_count || 0 : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[var(--accent)]" />
          <select value={selectedPetView} onChange={(e) => { setSelectedPetView(e.target.value); setSubView('habitat'); }} className="px-3 py-1.5 pixel-input font-bold">
            <option value="mine">Il mio ({profile.pet_name})</option>
            {friends.map((f) => <option key={f.id} value={f.id}>{f.pet_name} (di {f.username})</option>)}
          </select>
        </div>
        {isMine && (
          <button onClick={() => setSubView(subView === 'habitat' ? 'shop' : 'habitat')} className={`px-4 py-2 pixel-btn text-sm font-bold flex items-center gap-1.5 ${subView === 'shop' ? 'bg-[var(--accent)] text-white' : 'bg-amber-400 text-slate-950'}`}>
            {subView === 'shop' ? <><Sparkles className="w-4 h-4" /> Habitat</> : <><ShoppingBag className="w-4 h-4" /> Negozio</>}
          </button>
        )}
      </div>

      {subView === 'habitat' || !isMine ? (
        <div className="p-4 sm:p-6 pixel-box bg-[var(--bg-card)] space-y-4">
          <div onClick={() => (isMine ? onPetMine() : onNudge(friend))} role="button" tabIndex={0} className="relative border-4 border-[var(--border-color)] cursor-pointer select-none">
            <PixelHabitat
              backgroundId={shown.background || 'meadow'}
              equippedIds={shown.equipped_items || []}
              topLeftBadge={!shown.is_dead && <span className={`px-2 py-1 pixel-box-sm text-white text-xs font-bold ${isMine ? 'bg-red-700' : 'bg-[var(--accent)]'}`}>{isMine ? 'TOCCA PER COCCOLARE ♥' : 'CLICCA PER NUDGE!'}</span>}
              topRightBadge={isMine && cuddles > 0 && <span className="px-2 py-1 pixel-box-sm bg-white text-red-700 text-xs font-bold inline-flex items-center gap-1"><Heart className="w-3 h-3 fill-red-600" /> {cuddles}</span>}
            >
              <div className="flex flex-col items-center">
                {isMine && cuddleBubble && !shown.is_dead && <div className="mb-1 px-3 py-1 pixel-box-sm bg-white text-red-700 text-xs font-bold animate-bounce">{cuddleBubble}</div>}
                <PixelPetSprite species={shown.pet_species} equippedIds={shown.equipped_items || []} mood={petMood} isDead={shown.is_dead} size={140} />
                <div className="mt-2 px-4 py-1.5 pixel-box-sm bg-white text-slate-950 text-center">
                  <span className="pixel-font text-xs block">{shown.pet_name}</span>
                  <span className="text-xs font-bold text-slate-700">{shown.is_dead ? 'DECEDUTO' : `${species.name} • ${isMine ? `Gen.${profile.generation}` : friend.username}`}</span>
                </div>
              </div>
            </PixelHabitat>
            {isMine && <PixelFloatingHearts hearts={heartBursts} />}
          </div>

          <div className="max-w-md mx-auto">
            <div className="flex justify-between text-sm font-bold mb-1"><span>SAZIETÀ</span><span>{shownHunger}%</span></div>
            <div className="grid grid-cols-10 gap-1 p-1.5 border-3 border-[var(--border-color)] bg-[var(--bg-primary)]">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-3.5" style={{ backgroundColor: i < Math.round(shownHunger / 10) ? (shownHunger <= 30 ? '#b91c1c' : 'var(--accent)') : 'rgba(148,163,184,0.28)' }} />
              ))}
            </div>
          </div>

          {isMine ? (
            <button onClick={onFeed} disabled={profile.food <= 0} className="w-full py-2.5 pixel-btn text-white font-bold flex items-center justify-center gap-2 disabled:opacity-40" style={{ backgroundColor: profile.is_dead ? '#b91c1c' : 'var(--accent)' }}>
              <Utensils className="w-4 h-4" />
              {profile.is_dead ? 'Fai Rinascere (-1 Cibo)' : `Nutri (-1 Cibo • Disponibili: ${profile.food})`}
            </button>
          ) : (
            <button onClick={() => onNudge(friend)} className="w-full py-2.5 pixel-btn text-white font-bold flex items-center justify-center gap-2" style={{ backgroundColor: 'var(--accent)' }}>
              <Bell className="w-4 h-4" /> Invia Nudge a {friend.username}
            </button>
          )}
        </div>
      ) : (
        <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-5">
          <div>
            <h3 className="text-sm font-bold uppercase text-[var(--text-secondary)] mb-2">Ambienti</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BACKGROUNDS.map((bg) => {
                const unlocked = (profile.unlocked_backgrounds || []).includes(bg.id);
                const active = profile.background === bg.id;
                return (
                  <div key={bg.id} className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
                    <div><p className="font-bold">{bg.name}</p><p className="text-xs text-[var(--text-secondary)]">{bg.desc}</p></div>
                    <button onClick={() => onBuyOrSelectBg(bg)} className={`px-3 py-1 pixel-btn text-xs font-bold shrink-0 ${active ? 'bg-[var(--accent)] text-white' : unlocked ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'bg-[var(--bg-card)]'}`}>
                      {active ? 'ATTIVO' : unlocked ? 'USA' : `${bg.price} Monete`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase text-[var(--text-secondary)] mb-2">Accessori & Giochi</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {SHOP_ITEMS.map((item) => {
                const owned = (profile.owned_items || []).includes(item.id);
                const eq = (profile.equipped_items || []).includes(item.id);
                return (
                  <div key={item.id} className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-col items-center text-center gap-2">
                    <PixelItemIcon itemId={item.id} size={40} />
                    <p className="font-bold text-sm leading-tight">{item.name}</p>
                    <button onClick={() => onBuyOrEquip(item)} className={`w-full py-1 pixel-btn text-xs font-bold ${eq ? 'bg-[var(--accent)] text-white' : owned ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'bg-[var(--bg-card)]'}`}>
                      {eq ? 'INDOSSATO' : owned ? 'USA' : `${item.price} Monete`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================= NOTIFICHE ========================= */
function NotificationsView({ myUserId, friends, sharedTasks, verifications, nudges, pushStatus, onEnablePush, onRespondShared, onDecideVerification, onRefresh }) {
  const nameOf = (uid) => (uid === myUserId ? 'Tu' : friends.find((f) => f.id === uid)?.username || 'Amico');
  const incomingVer = verifications.filter((v) => v.verifier_id === myUserId);
  const incomingShared = sharedTasks.filter((s) => s.receiver_id === myUserId && s.status === 'pending');

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="p-4 pixel-box bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {pushStatus === 'ios_needs_install' ? <Smartphone className="w-6 h-6 text-[var(--accent)] shrink-0" /> : <BellRing className="w-6 h-6 text-[var(--accent)] shrink-0" />}
          <div className="min-w-0">
            <h3 className="font-bold">Notifiche Push sul Dispositivo</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {pushStatus === 'granted'
                ? 'Attive! Riceverai avvisi per Nudge, task condivise e verifiche.'
                : pushStatus === 'ios_needs_install'
                ? 'Su iPhone: tocca Condividi → Aggiungi alla schermata Home in Safari, apri dall’icona e premi Attiva Notifiche.'
                : pushStatus === 'denied'
                ? 'Bloccate dal browser: riabilitale nelle impostazioni del sito.'
                : 'Attivale per ricevere notifiche su iPhone, Android e Windows anche ad app chiusa.'}
            </p>
          </div>
        </div>
        {pushStatus !== 'granted' && (
          <button onClick={onEnablePush} className="px-3.5 py-2 pixel-btn text-white text-xs font-bold shrink-0" style={{ backgroundColor: 'var(--accent)' }}>Attiva Notifiche</button>
        )}
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="pixel-font text-xs sm:text-sm">CENTRO NOTIFICHE</h2>
          <button onClick={onRefresh} className="px-2.5 py-1 pixel-btn bg-[var(--bg-primary)] text-xs font-bold">Aggiorna</button>
        </div>

        {incomingShared.map((st) => (
          <div key={st.id} className="p-3.5 border-2 border-[var(--border-color)] bg-fuchsia-50 dark:bg-fuchsia-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold px-2 py-0.5 bg-fuchsia-800 text-white">PROPOSTA DA @{nameOf(st.sender_id)}</span>
              <p className="font-bold text-base mt-1">{st.task_title}</p>
            </div>
            <div className="flex gap-1.5">
              <button onClick={() => onRespondShared(st, true)} className="px-3 py-1 pixel-btn bg-emerald-700 text-white text-xs font-bold">Accetta Task</button>
              <button onClick={() => onRespondShared(st, false)} className="px-3 py-1 pixel-btn bg-red-700 text-white text-xs font-bold">Rifiuta</button>
            </div>
          </div>
        ))}

        {incomingVer.map((v) => (
          <div key={v.id} className="p-3.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="text-xs font-bold px-2 py-0.5 bg-amber-700 text-white">VERIFICA DA @{nameOf(v.sender_id)}</span>
                <p className="font-bold text-lg mt-1">{v.task_title}</p>
                <p className="text-xs text-[var(--text-secondary)]">+{v.reward_amount} {v.reward_type === 'food' ? 'Cibo' : 'Monete'}</p>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 border-2 border-[var(--border-color)] uppercase">{v.status === 'pending' ? 'In attesa' : v.status === 'approved' ? 'Approvata' : 'Rifiutata'}</span>
            </div>
            {v.proof_photo_url && <PrivateProofImg value={v.proof_photo_url} alt="Prova" className="max-h-52 border-2 border-[var(--border-color)] object-contain" />}
            {v.proof_note && <p className="text-sm p-2 border border-[var(--border-color)] bg-[var(--bg-card)]">Nota: {v.proof_note}</p>}
            {v.status === 'pending' && (
              <div className="flex gap-2">
                <button onClick={() => onDecideVerification(v.id, true)} className="px-3 py-1 pixel-btn bg-emerald-700 text-white text-xs font-bold">Approva</button>
                <button onClick={() => onDecideVerification(v.id, false)} className="px-3 py-1 pixel-btn bg-red-700 text-white text-xs font-bold">Rifiuta</button>
              </div>
            )}
          </div>
        ))}

        {nudges.map((n) => (
          <div key={n.id} className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex justify-between gap-2">
            <span className="font-bold">{n.sender_id === myUserId ? `📤 Hai inviato un nudge a ${nameOf(n.receiver_id)}` : `👋 ${n.message}`}</span>
            <span className="text-xs text-[var(--text-secondary)] shrink-0">{formatDateIT(n.created_at)}</span>
          </div>
        ))}

        {!incomingShared.length && !incomingVer.length && !nudges.length && (
          <p className="text-center text-[var(--text-secondary)] py-6">Nessuna notifica.</p>
        )}
      </div>
    </div>
  );
}

/* ========================= PROFILO & AMICI ========================= */
function ProfileView({ profile, friends, pushStatus, onEnablePush, onSaveProfile, onConnectFriend, onRemoveFriend, onCopyCode, onLogout }) {
  const [username, setUsername] = useState(profile.username);
  const [petName, setPetName] = useState(profile.pet_name);
  const [petSpecies, setPetSpecies] = useState(profile.pet_species);
  const [hardcore, setHardcore] = useState(Boolean(profile.hardcore_mode));
  const [codeInput, setCodeInput] = useState('');

  useEffect(() => {
    setUsername(profile.username);
    setPetName(profile.pet_name);
    setPetSpecies(profile.pet_species);
    setHardcore(Boolean(profile.hardcore_mode));
  }, [profile.username, profile.pet_name, profile.pet_species, profile.hardcore_mode]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="space-y-5">
        <form onSubmit={(e) => { e.preventDefault(); onSaveProfile({ username: username.trim() || profile.username, pet_name: petName.trim() || profile.pet_name, pet_species: petSpecies, hardcore_mode: hardcore }); }} className="p-5 pixel-box bg-[var(--bg-card)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="pixel-font text-xs sm:text-sm">PROFILO</h2>
            <button type="button" onClick={onLogout} className="px-2.5 py-1 pixel-btn bg-red-700 text-white text-xs font-bold flex items-center gap-1"><LogOut className="w-3.5 h-3.5" /> Esci</button>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Nickname</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Nome dell&apos;animale</label>
            <input value={petName} onChange={(e) => setPetName(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {PET_SPECIES.map((p) => (
              <button type="button" key={p.id} onClick={() => setPetSpecies(p.id)} className={`p-2 border-2 flex flex-col items-center ${petSpecies === p.id ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold' : 'border-[var(--border-color)]'}`}>
                <PixelPetSprite species={p.id} size={42} />
                <span className="text-xs mt-1">{p.name}</span>
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] text-sm font-bold cursor-pointer">
            <input type="checkbox" checked={hardcore} onChange={(e) => setHardcore(e.target.checked)} />
            Modalità Sfida (il pet può morire se la sazietà arriva a 0%)
          </label>
          <button type="submit" className="w-full py-2.5 pixel-btn text-white font-bold" style={{ backgroundColor: 'var(--accent)' }}>Salva Profilo</button>
          <button type="button" onClick={onEnablePush} className="w-full py-2 pixel-btn bg-[var(--bg-primary)] text-sm font-bold flex items-center justify-center gap-1.5">
            <BellRing className="w-4 h-4 text-[var(--accent)]" /> {pushStatus === 'granted' ? 'Notifiche Attive ✓' : 'Attiva Notifiche Push'}
          </button>
        </form>

        <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-3">
          <h3 className="pixel-font text-xs flex items-center gap-2"><Palette className="w-4 h-4 text-[var(--accent)]" /> TEMA E COLORI</h3>
          <div className="grid grid-cols-3 gap-2">
            {[{ id: 'light', label: 'Chiaro' }, { id: 'pastel', label: 'Pastello' }, { id: 'dark', label: 'Scuro' }].map((t) => (
              <button key={t.id} onClick={() => onSaveProfile({ theme: t.id })} className={`py-2 pixel-btn text-sm font-bold ${profile.theme === t.id ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-primary)]'}`}>{t.label}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {COLOR_PALETTES.map((c) => (
              <button key={c.id} onClick={() => onSaveProfile({ color_id: c.id })} className={`flex items-center gap-1.5 px-3 py-1 pixel-btn text-sm font-bold ${profile.color_id === c.id ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-primary)]'}`}>
                <span className="w-3.5 h-3.5 border border-white" style={{ backgroundColor: c.accent }} /> {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-4 h-fit">
        <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2"><Users className="w-5 h-5 text-[var(--accent)]" /> PARTNER / AMICO</h2>
        <div className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Il tuo Codice Amico:</span>
            <strong className="pixel-font text-xs">{profile.friend_code}</strong>
          </div>
          <button onClick={onCopyCode} className="px-3 py-1.5 pixel-btn bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1"><Copy className="w-3.5 h-3.5" /> Copia</button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (codeInput.trim()) { onConnectFriend(codeInput); setCodeInput(''); } }} className="flex gap-2">
          <input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder="Es. MARCO-1234" className="flex-1 min-w-0 px-3 py-1.5 pixel-input uppercase" />
          <button type="submit" className="px-4 py-1.5 pixel-btn text-white text-sm font-bold" style={{ backgroundColor: 'var(--accent)' }}>Collega</button>
        </form>
        <div className="space-y-2">
          {friends.length === 0 && <p className="text-sm text-[var(--text-secondary)] italic">Nessun collegamento ancora.</p>}
          {friends.map((f) => (
            <div key={f.id} className="p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PixelPetSprite species={f.pet_species} size={36} isDead={f.is_dead} />
                <div className="min-w-0">
                  <p className="font-bold truncate">{f.username}</p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">{f.pet_name} • {f.friend_code}</p>
                </div>
              </div>
              <button onClick={() => onRemoveFriend(f.id)} className="p-1.5 text-[var(--text-secondary)] hover:text-red-600" title="Rimuovi"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ========================= MODALI PROVA ========================= */
function ProofModal({ modalData, friends, onClose, onConfirm }) {
  const [preview, setPreview] = useState(null);
  const [blob, setBlob] = useState(null);
  const [note, setNote] = useState('');
  const [verifierId, setVerifierId] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const res = await compressImage(file);
      setPreview(res.dataUrl);
      setBlob(res.blob);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClick = async () => {
    if (busy || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm({ photoBlob: blob, note: note.trim(), verifierFriendId: verifierId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="max-w-md w-full pixel-box bg-[var(--bg-card)] p-5 space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="pixel-font text-xs text-[var(--accent)]">PROVA TASK</span>
            <h3 className="text-lg font-bold break-words">{modalData.task.title}</h3>
          </div>
          <button onClick={onClose} className="p-1 pixel-btn bg-[var(--bg-primary)]"><X className="w-4 h-4" /></button>
        </div>
        <label className="flex flex-col items-center justify-center p-4 border-3 border-dashed border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer">
          {busy ? <span>Elaborazione...</span> : preview ? <img src={preview} alt="Prova" className="max-h-40 object-contain" /> : (
            <div className="text-center"><Camera className="w-7 h-7 mx-auto text-[var(--accent)]" /><span className="text-sm font-bold">Foto opzionale</span></div>
          )}
          <input type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />
        </label>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota opzionale..." className="w-full px-3 py-1.5 pixel-input" />
        <div className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-1.5">
          <label className="text-sm font-bold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-[var(--accent)]" /> Verifica da amico (opzionale)</label>
          <select value={verifierId} onChange={(e) => setVerifierId(e.target.value)} className="w-full px-2 py-1.5 pixel-input">
            <option value="">Conferma subito</option>
            {friends.map((f) => <option key={f.id} value={f.id}>Invia a @{f.username}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button onClick={onClose} disabled={submitting} className="flex-1 py-2 pixel-btn bg-[var(--bg-primary)] text-sm font-bold disabled:opacity-50">Annulla</button>
          <button onClick={handleConfirmClick} disabled={busy || submitting} className="flex-1 py-2 pixel-btn text-white text-sm font-bold disabled:opacity-50" style={{ backgroundColor: 'var(--accent)' }}>
            {submitting ? 'Invio...' : verifierId ? 'Invia ad Amico' : 'Conferma'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ViewProofModal({ data, onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="max-w-md w-full pixel-box bg-[var(--bg-card)] p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-bold break-words">{data.title}</h3>
          <button onClick={onClose} className="p-1 pixel-btn bg-[var(--bg-primary)]"><X className="w-4 h-4" /></button>
        </div>
        {data.photo ? <PrivateProofImg value={data.photo} alt="Prova" className="w-full max-h-72 object-contain border-2 border-[var(--border-color)]" /> : (
          <div className="p-6 border-2 border-dashed border-[var(--border-color)] text-center text-sm"><ImageIcon className="w-7 h-7 mx-auto opacity-50" /> Nessuna foto.</div>
        )}
        {data.note && <p className="p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)]"><strong>Nota:</strong> {data.note}</p>}
        <button onClick={onClose} className="w-full py-2 pixel-btn text-white text-sm font-bold" style={{ backgroundColor: 'var(--accent)' }}>Chiudi</button>
      </div>
    </div>
  );
}

/* ========================= LOGIN / REGISTRAZIONE ========================= */
function AuthScreen({ onError }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [petName, setPetName] = useState('Nocciolina');
  const [petSpecies, setPetSpecies] = useState('guinea_pig');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg('');
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const cleanUser = username.trim() || 'Esploratore';
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: cleanUser, pet_species: petSpecies, pet_name: petName.trim() || 'Nocciolina' } },
        });
        if (error) throw error;
        if (!data.session) {
          setMode('login');
          setMsg('Account creato! Conferma email (o se la conferma email è disattivata su Supabase, accedi subito).');
        }
      }
    } catch (err) {
      onError(err?.message || 'Errore di accesso.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-slate-900">
      <div className="max-w-md w-full bg-white pixel-box p-6 space-y-4">
        <div className="text-center space-y-2">
          <div className="flex justify-center"><PixelPetSprite species={petSpecies} size={76} mood="happy" /></div>
          <h1 className="pixel-font text-base">TASKPET</h1>
          <p className="text-sm text-slate-600">App condivisa per due persone.</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setMode('login')} className={`py-2 pixel-btn text-xs font-bold ${mode === 'login' ? 'bg-emerald-700 text-white' : 'bg-slate-100'}`}>Accedi</button>
          <button type="button" onClick={() => setMode('signup')} className={`py-2 pixel-btn text-xs font-bold ${mode === 'signup' ? 'bg-emerald-700 text-white' : 'bg-slate-100'}`}>Registrati</button>
        </div>
        {msg && <div className="p-2.5 border-2 border-emerald-700 bg-emerald-50 text-emerald-900 text-xs font-bold">{msg}</div>}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-bold flex items-center gap-1 mb-1"><Mail className="w-3.5 h-3.5" /> Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
          </div>
          <div>
            <label className="text-xs font-bold flex items-center gap-1 mb-1"><Lock className="w-3.5 h-3.5" /> Password (min. 6 caratteri)</label>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
          </div>
          {mode === 'signup' && (
            <>
              <div>
                <label className="text-xs font-bold block mb-1">Il tuo Nickname</label>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Nome dell&apos;animale</label>
                <input value={petName} onChange={(e) => setPetName(e.target.value)} className="w-full px-3 py-1.5 pixel-input" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PET_SPECIES.map((p) => (
                  <button type="button" key={p.id} onClick={() => setPetSpecies(p.id)} className={`p-2 border-2 flex flex-col items-center ${petSpecies === p.id ? 'border-emerald-700 bg-emerald-50 font-bold' : 'border-slate-300'}`}>
                    <PixelPetSprite species={p.id} size={40} />
                    <span className="text-xs mt-1">{p.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <button type="submit" disabled={busy} className="w-full py-2.5 pixel-btn bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            <Sparkles className="w-4 h-4" /> {busy ? 'Attendere...' : mode === 'login' ? 'Accedi' : 'Crea Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
