import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  CheckCircle2, Circle, Plus, Trash2, Calendar as CalendarIcon,
  Clock, Coins, Utensils, ShoppingBag, User, Users,
  Bell, Sparkles, Flame, ArrowRight, Copy, Palette,
  Camera, Image as ImageIcon, X, ChevronDown, ChevronRight,
  ChevronLeft, Repeat, ShieldCheck, Check, Ban, RefreshCw, LogOut, Mail, Lock, Heart,
  AtSign, BellRing
} from 'lucide-react';
import {
  PET_SPECIES, COLOR_PALETTES, SHOP_ITEMS, BACKGROUNDS
} from './data/gameData';
import {
  PixelPetSprite, PixelHabitat, PixelItemIcon, PixelPawIcon,
  PixelFloatingHearts
} from './components/PixelArt';
import { supabase, safeStorage } from './lib/supabase';

const STORAGE_KEY_PREFIX = 'taskpet_cloud_cache_v2_';
const TAB_STORAGE_KEY = 'taskpet_active_tab_v2';
const PET_SUBVIEW_STORAGE_KEY = 'taskpet_pet_subview_v2';
const LAST_ALERTED_NUDGE_PREFIX = 'taskpet_last_nudge_alert_';

const VALID_TABS = ['today', 'plan', 'pet', 'profile', 'notifications'];

const WEEKDAYS_MON = ['LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB', 'DOM'];
const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

const REPEAT_OPTIONS = [
  { id: 'none', label: 'Non ripetere' },
  { id: 'daily', label: 'Ogni giorno' },
  { id: 'weekly', label: 'Una volta a settimana' },
  { id: 'specific_days', label: 'Giorni specifici (Lun-Dom)' },
  { id: 'monthly', label: 'Una volta al mese' },
  { id: 'yearly', label: "Una volta all'anno" },
];

const CUDDLE_MESSAGES = [
  '♥ Che bello!',
  '♥ Purr~',
  '♥ Ti voglio bene!',
  '♥ Che coccole!',
  '♥ Felicissimo!',
];

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const getWeekKey = (dateObj = new Date()) => {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatDateIT = (isoStr) => {
  if (!isoStr || !isoStr.includes('-')) return isoStr || '';
  const [y, m, d] = isoStr.split('-');
  return `${d}/${m}/${y}`;
};

const getMonDayIndex = (dateObj) => (dateObj.getDay() + 6) % 7;

const parseLocalDate = (isoStr) => {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const matchesRecurrence = (task, targetIso) => {
  if (!task?.date) return false;
  if (task.date === targetIso) return true;
  if (!task.repeat || task.repeat === 'none') return false;
  if (targetIso < task.date) return false;

  const start = parseLocalDate(task.date);
  const target = parseLocalDate(targetIso);

  switch (task.repeat) {
    case 'daily':
      return true;
    case 'weekly':
      return getMonDayIndex(start) === getMonDayIndex(target);
    case 'specific_days':
      return Array.isArray(task.repeatDays) && task.repeatDays.includes(getMonDayIndex(target));
    case 'monthly':
      return start.getDate() === target.getDate();
    case 'yearly':
      return start.getDate() === target.getDate() && start.getMonth() === target.getMonth();
    default:
      return false;
  }
};

const getRepeatSummary = (task) => {
  if (!task.repeat || task.repeat === 'none') return null;
  if (task.repeat === 'specific_days' && task.repeatDays?.length) {
    return task.repeatDays.map((i) => WEEKDAY_LABELS[i]).join(', ');
  }
  return REPEAT_OPTIONS.find((r) => r.id === task.repeat)?.label || null;
};

const getInitialActiveTab = () => {
  try {
    if (typeof window !== 'undefined' && window.location.hash) {
      const fromHash = window.location.hash.replace('#', '').trim();
      if (VALID_TABS.includes(fromHash)) return fromHash;
    }
    const saved = safeStorage.getItem(TAB_STORAGE_KEY);
    if (saved && VALID_TABS.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return 'today';
};

const compressImageFile = (file) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 420;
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
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        canvas.toBlob(
          (blob) => resolve({ dataUrl, blob }),
          'image/jpeg',
          0.65
        );
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

const generateFriendCode = (name, existingCode = null) => {
  const clean = (name || 'PET').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || 'PET';
  const existingDigits = existingCode && existingCode.includes('-') ? existingCode.split('-')[1] : null;
  const suffix =
    existingDigits && /^\d{4}$/.test(existingDigits)
      ? existingDigits
      : String(Math.floor(1000 + Math.random() * 9000));
  return `${clean}-${suffix}`;
};

// Estrae eventuali @nickname dal testo e li unisce agli amici selezionati dal menu tag
const extractTaggedFriends = (rawText, selectedIds = [], friendsList = []) => {
  const byId = new Map();
  selectedIds.forEach((id) => {
    const f = friendsList.find((item) => item.id === id);
    if (f) byId.set(f.id, f);
  });

  const mentionMatches = rawText.match(/@([a-zA-Z0-9._-]+)/g) || [];
  mentionMatches.forEach((token) => {
    const cleanHandle = token.slice(1).toLowerCase();
    const matched = friendsList.find(
      (f) => f.username && f.username.toLowerCase().replace(/\s+/g, '') === cleanHandle
    );
    if (matched) byId.set(matched.id, matched);
  });

  return Array.from(byId.values());
};

// Invia una notifica di sistema sul dispositivo se l'utente ha concesso i permessi
const sendDeviceNotification = async (title, body) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: './icon-192.png',
    });
  } catch {
    // ignore on restricted environments
  }
};

const createDefaultLocalData = () => ({
  updatedAt: 0,
  theme: 'light',
  colorId: 'emerald',
  generation: 1,
  lastActiveDate: getTodayStr(),
  lastActiveWeek: getWeekKey(),
  cuddlesDate: getTodayStr(),
  cuddlesCount: 0,
  lastSeenNudgeAt: new Date(0).toISOString(),
  ownedItems: ['plant'],
  unlockedBackgrounds: ['meadow', 'cozy_room'],
  tasks: {
    dayUrgent: [],
    dayGeneric: [],
    weekUrgent: [],
    weekGeneric: [],
  },
  scheduledTasks: [],
  countdowns: [],
  claimedVerificationIds: [],
  importedSharedTaskIds: [],
  localNotifications: [],
});

const hasMeaningfulLocalContent = (data) => {
  if (!data) return false;
  const t = data.tasks || {};
  return (
    (t.dayUrgent?.length || 0) > 0 ||
    (t.dayGeneric?.length || 0) > 0 ||
    (t.weekUrgent?.length || 0) > 0 ||
    (t.weekGeneric?.length || 0) > 0 ||
    (data.scheduledTasks?.length || 0) > 0 ||
    (data.countdowns?.length || 0) > 0 ||
    (data.ownedItems?.length || 0) > 1
  );
};

const applyRolloverIfNeeded = (data) => {
  const todayStr = getTodayStr();
  const currentWeek = getWeekKey();
  const prevDate = data.lastActiveDate || '1970-01-01';
  const prevWeek = data.lastActiveWeek || '1970-01-01';

  if (prevDate === todayStr && prevWeek === currentWeek && data.cuddlesDate === todayStr) {
    return data;
  }

  const resetTaskForNewPeriod = (t) => ({
    ...t,
    done: false,
    pendingVerification: false,
    verifierName: null,
    proofPhoto: null,
    proofNote: '',
    completedAt: null,
  });

  const filterAndResetDaily = (list = []) => {
    if (prevDate === todayStr) return list;
    return list
      .filter((t) => {
        if (!t.repeat || t.repeat === 'none') return false;
        const baseTask = { ...t, date: t.createdDate || prevDate };
        return matchesRecurrence(baseTask, todayStr);
      })
      .map(resetTaskForNewPeriod);
  };

  const filterAndResetWeekly = (list = []) => {
    if (prevWeek === currentWeek) return list;
    return list
      .filter((t) => t.repeat && t.repeat !== 'none')
      .map(resetTaskForNewPeriod);
  };

  return {
    ...data,
    updatedAt: Date.now(),
    lastActiveDate: todayStr,
    lastActiveWeek: currentWeek,
    cuddlesDate: todayStr,
    cuddlesCount: data.cuddlesDate === todayStr ? (data.cuddlesCount || 0) : 0,
    tasks: {
      dayUrgent: filterAndResetDaily(data.tasks?.dayUrgent),
      dayGeneric: filterAndResetDaily(data.tasks?.dayGeneric),
      weekUrgent: filterAndResetWeekly(data.tasks?.weekUrgent),
      weekGeneric: filterAndResetWeekly(data.tasks?.weekGeneric),
    },
  };
};

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [hasStateColumn, setHasStateColumn] = useState(true);
  const [hasSharedTable, setHasSharedTable] = useState(true);
  const [localData, setLocalData] = useState(createDefaultLocalData);
  const [friends, setFriends] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [nudges, setNudges] = useState([]);
  const [sharedTasksFeed, setSharedTasksFeed] = useState([]);
  const [nudgeBanner, setNudgeBanner] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const [activeTab, setActiveTab] = useState(getInitialActiveTab);

  const [petSubView, setPetSubView] = useState(() => {
    try {
      const saved = safeStorage.getItem(PET_SUBVIEW_STORAGE_KEY);
      return saved === 'shop' ? 'shop' : 'habitat';
    } catch {
      return 'habitat';
    }
  });

  const [toast, setToast] = useState(null);
  const [selectedPetView, setSelectedPetView] = useState('mine');
  const [petMood, setPetMood] = useState('idle');
  const [heartBursts, setHeartBursts] = useState([]);
  const [cuddleBubble, setCuddleBubble] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [proofModal, setProofModal] = useState(null);
  const [viewProofModal, setViewProofModal] = useState(null);

  const syncTimeoutRef = useRef(null);
  const stateSyncTimeoutRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const localDataRef = useRef(localData);
  const hasStateColumnRef = useRef(hasStateColumn);
  const friendsRef = useRef(friends);

  useEffect(() => {
    localDataRef.current = localData;
  }, [localData]);

  useEffect(() => {
    hasStateColumnRef.current = hasStateColumn;
  }, [hasStateColumn]);

  useEffect(() => {
    friendsRef.current = friends;
  }, [friends]);

  const showToast = useCallback((msg, icon = '✨') => {
    setToast({ msg, icon });
    setTimeout(() => setToast(null), 3800);
  }, []);

  const handleRequestDeviceNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      showToast('Su iPhone aggiungi prima TaskPet alla schermata Home da Safari.', '📱');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        await sendDeviceNotification('TaskPet Notifiche Attive!', 'Riceverai avvisi per Nudge, task condivise e verifiche.');
        showToast('Notifiche dispositivo attivate!', '🔔');
      } else {
        showToast('Permesso notifiche non concesso dal browser.', '⚠️');
      }
    } catch {
      showToast('Impossibile richiedere il permesso notifiche.', '⚠️');
    }
  }, [showToast]);

  // Invio stato task/calendario/impostazioni su Supabase (profiles.state_data)
  const pushStateDataToCloud = useCallback(
    (nextState) => {
      const userId = session?.user?.id;
      if (!supabase || !userId || !hasStateColumnRef.current) return;

      clearTimeout(stateSyncTimeoutRef.current);
      stateSyncTimeoutRef.current = setTimeout(async () => {
        const sanitizeTasks = (list = []) =>
          list.map((t) => (t.done ? { ...t, proofPhoto: null } : t));

        const compactState = {
          ...nextState,
          tasks: {
            dayUrgent: sanitizeTasks(nextState.tasks?.dayUrgent),
            dayGeneric: sanitizeTasks(nextState.tasks?.dayGeneric),
            weekUrgent: sanitizeTasks(nextState.tasks?.weekUrgent),
            weekGeneric: sanitizeTasks(nextState.tasks?.weekGeneric),
          },
        };

        await supabase
          .from('profiles')
          .update({
            state_data: compactState,
            updated_at: new Date().toISOString(),
          })
          .eq('id', userId);
      }, 300);
    },
    [session?.user?.id]
  );

  // Wrapper per modifiche locali che devono sincronizzarsi anche su cloud
  const updateLocalAndCloud = useCallback(
    (updater) => {
      setLocalData((prev) => {
        const draft = typeof updater === 'function' ? updater(prev) : updater;
        if (draft === prev) return prev;
        const stamped = { ...draft, updatedAt: Date.now() };
        localDataRef.current = stamped;
        pushStateDataToCloud(stamped);
        return stamped;
      });
    },
    [pushStateDataToCloud]
  );

  useEffect(() => {
    activeTabRef.current = activeTab;
    try {
      safeStorage.setItem(TAB_STORAGE_KEY, activeTab);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#${activeTab}`);
      }
    } catch {
      // ignore
    }
    if (activeTab === 'notifications') {
      updateLocalAndCloud((prev) => ({
        ...prev,
        lastSeenNudgeAt: new Date().toISOString(),
      }));
    }
  }, [activeTab, updateLocalAndCloud]);

  useEffect(() => {
    try {
      safeStorage.setItem(PET_SUBVIEW_STORAGE_KEY, petSubView);
    } catch {
      // ignore
    }
  }, [petSubView]);

  const triggerIncomingNudgeAlert = useCallback((nudgeObj, userId) => {
    const messageText = typeof nudgeObj === 'string' ? nudgeObj : nudgeObj?.message;
    const nudgeId = typeof nudgeObj === 'object' ? nudgeObj?.id : null;
    const nudgeCreatedAt = typeof nudgeObj === 'object' ? nudgeObj?.created_at : null;
    const receiverId = typeof nudgeObj === 'object' ? nudgeObj?.receiver_id : userId;

    if (!messageText) return;
    if (receiverId && userId && receiverId !== userId) return;

    const lastSeen = localDataRef.current?.lastSeenNudgeAt;
    if (nudgeCreatedAt && lastSeen && nudgeCreatedAt <= lastSeen) {
      return;
    }

    if (userId && nudgeId) {
      try {
        const alreadyAlerted = safeStorage.getItem(LAST_ALERTED_NUDGE_PREFIX + userId);
        if (String(alreadyAlerted) === String(nudgeId)) return;
        safeStorage.setItem(LAST_ALERTED_NUDGE_PREFIX + userId, String(nudgeId));
      } catch {
        // ignore
      }
    }

    setPetMood('nudge');
    setTimeout(() => setPetMood('idle'), 900);
    setNudgeBanner({
      id: nudgeId || Date.now() + Math.random(),
      message: messageText,
    });
    sendDeviceNotification('TaskPet — Nudge!', messageText);
  }, []);

  // Importa automaticamente nella memoria dell'utente le task condivise dove è stato taggato
  const ingestIncomingSharedTasks = useCallback(
    async (rows = [], userId, knownFriends = []) => {
      if (!Array.isArray(rows) || rows.length === 0 || !userId) return;
      const alreadyImported = new Set(localDataRef.current?.importedSharedTaskIds || []);

      const newIncoming = rows.filter(
        (r) =>
          r.receiver_id === userId &&
          r.status === 'pending' &&
          !alreadyImported.has(r.id)
      );

      if (newIncoming.length === 0) return;

      const acceptedIds = [];
      updateLocalAndCloud((prev) => {
        const nextTasks = {
          dayUrgent: [...(prev.tasks?.dayUrgent || [])],
          dayGeneric: [...(prev.tasks?.dayGeneric || [])],
          weekUrgent: [...(prev.tasks?.weekUrgent || [])],
          weekGeneric: [...(prev.tasks?.weekGeneric || [])],
        };
        const nextScheduled = [...(prev.scheduledTasks || [])];
        const nextImported = [...(prev.importedSharedTaskIds || [])];

        newIncoming.forEach((row) => {
          if (nextImported.includes(row.id)) return;
          nextImported.push(row.id);
          acceptedIds.push(row.id);

          const senderName =
            knownFriends.find((f) => f.id === row.sender_id)?.username || 'Amico';

          if (row.category === 'scheduled') {
            nextScheduled.push({
              id: `shared-s-${row.id}`,
              title: row.task_title,
              date: row.scheduled_date || getTodayStr(),
              urgent: Boolean(row.urgent),
              repeat: row.repeat_type || 'none',
              repeatDays: Array.isArray(row.repeat_days) ? row.repeat_days : [],
              sharedFrom: senderName,
              completedDates: {},
            });
          } else {
            const targetCat = nextTasks[row.category] ? row.category : 'dayGeneric';
            nextTasks[targetCat].push({
              id: `shared-t-${row.id}`,
              text: row.task_title,
              done: false,
              repeat: row.repeat_type || 'none',
              repeatDays: Array.isArray(row.repeat_days) ? row.repeat_days : [],
              createdDate: getTodayStr(),
              sharedFrom: senderName,
              proofPhoto: null,
              proofNote: '',
              completedAt: null,
              pendingVerification: false,
              verifierName: null,
            });
          }
        });

        return {
          ...prev,
          tasks: nextTasks,
          scheduledTasks: nextScheduled,
          importedSharedTaskIds: nextImported,
        };
      });

      if (acceptedIds.length > 0 && supabase) {
        await supabase
          .from('shared_tasks')
          .update({ status: 'accepted' })
          .in('id', acceptedIds);

        const first = newIncoming[0];
        const senderName =
          knownFriends.find((f) => f.id === first.sender_id)?.username || 'Un amico';
        const alertText =
          newIncoming.length === 1
            ? `@${senderName} ti ha taggato nella task: "${first.task_title}"`
            : `${newIncoming.length} nuove task condivise aggiunte alla tua lista!`;
        showToast(alertText, '📌');
        sendDeviceNotification('TaskPet — Nuova Task Condivisa', alertText);
      }
    },
    [showToast, updateLocalAndCloud]
  );

  // Applica lo stato cloud se più recente di quello locale, oppure carica su cloud quello locale
  const reconcileCloudStateData = useCallback(
    (profData) => {
      if (!profData || !Object.prototype.hasOwnProperty.call(profData, 'state_data')) {
        setHasStateColumn(false);
        return;
      }
      setHasStateColumn(true);
      hasStateColumnRef.current = true;

      const rawCloud = profData.state_data;
      const cloudState =
        rawCloud && typeof rawCloud === 'object' && Object.keys(rawCloud).length > 0
          ? { ...createDefaultLocalData(), ...rawCloud }
          : null;

      const currentLocal = localDataRef.current;
      const cloudTs = Number(cloudState?.updatedAt || 0);
      const localTs = Number(currentLocal?.updatedAt || 0);

      if (cloudState && cloudTs > localTs) {
        const rolled = applyRolloverIfNeeded(cloudState);
        localDataRef.current = rolled;
        setLocalData(rolled);
        if (rolled.updatedAt > cloudTs) {
          pushStateDataToCloud(rolled);
        }
      } else if (localTs > cloudTs) {
        pushStateDataToCloud(currentLocal);
      }
    },
    [pushStateDataToCloud]
  );

  // 1. Gestione Sessione Supabase Auth
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: currentSession } }) => {
        if (!isMounted) return;
        if (currentSession) {
          setSession(currentSession);
        }
        setAuthLoading(false);
      })
      .catch(() => {
        if (isMounted) setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!isMounted) return;

      if (event === 'SIGNED_OUT') {
        setSession(null);
        setProfile(null);
        setProfileError(null);
        try {
          safeStorage.removeItem(TAB_STORAGE_KEY);
          safeStorage.removeItem(PET_SUBVIEW_STORAGE_KEY);
          if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', window.location.pathname);
          }
        } catch {
          // ignore
        }
        setAuthLoading(false);
        return;
      }

      if (newSession) {
        setSession(newSession);
      }
      setAuthLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // 2. Caricamento cache locale iniziale + Rollover giornaliero
  useEffect(() => {
    if (!session?.user?.id) return;
    try {
      const saved = safeStorage.getItem(STORAGE_KEY_PREFIX + session.user.id);
      if (saved) {
        const parsed = JSON.parse(saved);
        const merged = { ...createDefaultLocalData(), ...parsed };
        if (!merged.updatedAt && hasMeaningfulLocalContent(merged)) {
          merged.updatedAt = Date.now();
        }
        const rolled = applyRolloverIfNeeded(merged);
        localDataRef.current = rolled;
        setLocalData(rolled);
      } else {
        const fresh = createDefaultLocalData();
        localDataRef.current = fresh;
        setLocalData(fresh);
      }
    } catch {
      const fresh = createDefaultLocalData();
      localDataRef.current = fresh;
      setLocalData(fresh);
    }
  }, [session?.user?.id]);

  // Controllo periodico cambio mezzanotte mentre l'app resta aperta
  useEffect(() => {
    if (!session?.user?.id) return;
    const interval = setInterval(() => {
      setLocalData((prev) => {
        const rolled = applyRolloverIfNeeded(prev);
        if (rolled !== prev) {
          localDataRef.current = rolled;
          pushStateDataToCloud(rolled);
        }
        return rolled;
      });
    }, 30000);
    return () => clearInterval(interval);
  }, [session?.user?.id, pushStateDataToCloud]);

  // Salvataggio automatico nella cache locale del dispositivo
  useEffect(() => {
    if (!session?.user?.id) return;
    try {
      safeStorage.setItem(STORAGE_KEY_PREFIX + session.user.id, JSON.stringify(localData));
    } catch {
      const cleaned = {
        ...localData,
        tasks: Object.fromEntries(
          Object.entries(localData.tasks).map(([k, list]) => [
            k,
            list.map((t) => (t.done ? { ...t, proofPhoto: null } : t)),
          ])
        ),
      };
      try {
        safeStorage.setItem(STORAGE_KEY_PREFIX + session.user.id, JSON.stringify(cleaned));
      } catch {
        // ignore
      }
    }
  }, [localData, session?.user?.id]);

  // 3. Applica tema e colori
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', localData.theme);
    const palette = COLOR_PALETTES.find((c) => c.id === localData.colorId) || COLOR_PALETTES[0];
    document.documentElement.style.setProperty('--accent', palette.accent);
    if (localData.theme !== 'dark') {
      document.documentElement.style.setProperty('--accent-soft', palette.soft);
      document.documentElement.style.setProperty('--accent-text', palette.text);
    } else {
      document.documentElement.style.setProperty('--accent-soft', '#1e293b');
      document.documentElement.style.setProperty('--accent-text', '#f8fafc');
    }
  }, [localData.theme, localData.colorId]);

  // Helper per aggiornare il profilo su Supabase (aggiorna anche friend_code se cambia il nickname)
  const updateProfileCloud = useCallback(
    (patch) => {
      setProfile((prev) => {
        if (!prev) return prev;
        const nextUsername = patch.username !== undefined ? patch.username.trim() || prev.username : prev.username;
        const nextFriendCode =
          patch.username !== undefined && nextUsername !== prev.username
            ? generateFriendCode(nextUsername, prev.friend_code)
            : patch.friend_code || prev.friend_code;

        const updated = {
          ...prev,
          ...patch,
          username: nextUsername,
          friend_code: nextFriendCode,
          updated_at: new Date().toISOString(),
        };

        if (supabase && session?.user?.id) {
          clearTimeout(syncTimeoutRef.current);
          syncTimeoutRef.current = setTimeout(async () => {
            await supabase
              .from('profiles')
              .update({
                username: updated.username,
                friend_code: updated.friend_code,
                pet_species: updated.pet_species,
                pet_name: updated.pet_name,
                background: updated.background,
                hunger: updated.hunger,
                is_dead: updated.is_dead,
                food: updated.food,
                coins: updated.coins,
                equipped_items: updated.equipped_items,
                updated_at: updated.updated_at,
              })
              .eq('id', session.user.id);
          }, 250);
        }
        return updated;
      });
    },
    [session?.user?.id]
  );

  // Sync rapido tra PC e cellulare (profilo + state_data + verifiche + nudges + task condivise)
  const syncCloudLight = useCallback(
    async (userId) => {
      if (!supabase || !userId) return;
      const [
        { data: profRow },
        { data: vRows },
        { data: nRows, error: nErr },
        { data: sRows, error: sErr },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('task_verifications')
          .select('*')
          .or(`sender_id.eq.${userId},verifier_id.eq.${userId}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('nudges')
          .select('*')
          .or(`receiver_id.eq.${userId},sender_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(35),
        supabase
          .from('shared_tasks')
          .select('*')
          .or(`receiver_id.eq.${userId},sender_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(40),
      ]);

      if (profRow) {
        setProfile((prev) => (prev ? { ...prev, ...profRow } : profRow));
        reconcileCloudStateData(profRow);
      }

      if (vRows) setVerifications(vRows);
      if (!nErr && nRows) {
        setNudges(nRows);
        const latestIncoming = nRows.find((n) => n.receiver_id === userId);
        if (latestIncoming) {
          triggerIncomingNudgeAlert(latestIncoming, userId);
        }
      }
      if (!sErr && sRows) {
        setHasSharedTable(true);
        setSharedTasksFeed(sRows);
        await ingestIncomingSharedTasks(sRows, userId, friendsRef.current);
      } else if (sErr) {
        setHasSharedTable(false);
      }
    },
    [reconcileCloudStateData, triggerIncomingNudgeAlert, ingestIncomingSharedTasks]
  );

  // 4. Carica Profilo, Stato Task, Amici, Verifiche, Task Condivise e Nudge da Supabase
  const syncFromSupabase = useCallback(
    async (userObj) => {
      const userId = typeof userObj === 'string' ? userObj : userObj?.id;
      if (!supabase || !userId) return;
      setIsSyncing(true);
      setProfileError(null);
      try {
        let { data: profData, error: profErr } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (profErr) {
          setProfileError('Errore lettura profiles: ' + profErr.message);
          return;
        }

        if (!profData) {
          const meta = (typeof userObj === 'object' ? userObj?.user_metadata : null) || {};
          const emailStr = typeof userObj === 'object' ? userObj?.email : '';
          const username = meta.username || emailStr?.split('@')[0] || 'Avventuriero';
          const newProf = {
            id: userId,
            username,
            friend_code: generateFriendCode(username),
            pet_species: meta.pet_species || 'guinea_pig',
            pet_name: meta.pet_name || 'Nocciolina',
            background: 'meadow',
            hunger: 65,
            is_dead: false,
            food: 2,
            coins: 50,
            equipped_items: ['plant'],
          };
          const { data: inserted, error: insErr } = await supabase
            .from('profiles')
            .upsert(newProf, { onConflict: 'id' })
            .select()
            .single();

          if (insErr) {
            setProfileError('Errore creazione profilo: ' + insErr.message);
            return;
          }
          profData = inserted || newProf;
        }

        if (profData) {
          setProfile(profData);
          reconcileCloudStateData(profData);
        }

        // Amicizie (bidirezionali)
        let loadedFriends = [];
        const { data: fRows } = await supabase
          .from('friendships')
          .select('user_id, friend_id')
          .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

        if (fRows && fRows.length > 0) {
          const friendIds = Array.from(
            new Set(fRows.map((r) => (r.user_id === userId ? r.friend_id : r.user_id)))
          ).filter((id) => id !== userId);

          if (friendIds.length > 0) {
            const { data: friendProfiles } = await supabase
              .from('profiles')
              .select('*')
              .in('id', friendIds);
            loadedFriends = friendProfiles || [];
          }
        }
        setFriends(loadedFriends);
        friendsRef.current = loadedFriends;

        // Richieste di verifica
        const { data: vRows } = await supabase
          .from('task_verifications')
          .select('*')
          .or(`sender_id.eq.${userId},verifier_id.eq.${userId}`)
          .order('created_at', { ascending: false });

        if (vRows) {
          setVerifications(vRows);
        }

        // Nudge inviati e ricevuti
        const { data: nRows, error: nErr } = await supabase
          .from('nudges')
          .select('*')
          .or(`receiver_id.eq.${userId},sender_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(35);

        if (!nErr && nRows) {
          setNudges(nRows);
          const latestIncoming = nRows.find((n) => n.receiver_id === userId);
          if (latestIncoming) {
            triggerIncomingNudgeAlert(latestIncoming, userId);
          }
        }

        // Task condivise tramite tag
        const { data: sRows, error: sErr } = await supabase
          .from('shared_tasks')
          .select('*')
          .or(`receiver_id.eq.${userId},sender_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(40);

        if (!sErr && sRows) {
          setHasSharedTable(true);
          setSharedTasksFeed(sRows);
          await ingestIncomingSharedTasks(sRows, userId, loadedFriends);
        } else if (sErr) {
          setHasSharedTable(false);
        }
      } catch (err) {
        setProfileError(err?.message || 'Errore imprevisto di connessione al database.');
      } finally {
        setIsSyncing(false);
      }
    },
    [reconcileCloudStateData, triggerIncomingNudgeAlert, ingestIncomingSharedTasks]
  );

  useEffect(() => {
    if (session?.user?.id) {
      syncFromSupabase(session.user);
    }
  }, [session?.user?.id, syncFromSupabase]);

  // 4b. SUPABASE REALTIME + SYNC AUTOMATICO TRA PC E CELLULARE
  useEffect(() => {
    const userId = session?.user?.id;
    if (!supabase || !userId) return;

    const channel = supabase
      .channel(`taskpet-realtime-${userId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'incoming_nudge' }, ({ payload }) => {
        if (!payload?.message) return;
        const incomingRow = {
          id: payload.id || Date.now(),
          sender_id: payload.sender_id || null,
          receiver_id: userId,
          message: payload.message,
          created_at: payload.created_at || new Date().toISOString(),
        };
        setNudges((prev) => {
          if (prev.some((n) => n.id === incomingRow.id)) return prev;
          return [incomingRow, ...prev].slice(0, 35);
        });
        triggerIncomingNudgeAlert(incomingRow, userId);
        syncCloudLight(userId);
      })
      .on('broadcast', { event: 'incoming_shared_task' }, () => {
        syncCloudLight(userId);
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          const updatedProf = payload.new;
          if (!updatedProf) return;
          setProfile((prev) => (prev ? { ...prev, ...updatedProf } : updatedProf));
          reconcileCloudStateData(updatedProf);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'nudges',
        },
        (payload) => {
          const newNudge = payload.new;
          if (!newNudge) return;
          if (newNudge.receiver_id !== userId && newNudge.sender_id !== userId) return;

          setNudges((prev) => {
            if (prev.some((n) => n.id === newNudge.id)) return prev;
            return [newNudge, ...prev].slice(0, 35);
          });
          if (newNudge.receiver_id === userId) {
            triggerIncomingNudgeAlert(newNudge, userId);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task_verifications',
        },
        (payload) => {
          const row = payload.new;
          if (!row) return;
          if (row.verifier_id !== userId && row.sender_id !== userId) return;
          setVerifications((prev) => {
            const exists = prev.some((v) => v.id === row.id);
            if (exists) {
              return prev.map((v) => (v.id === row.id ? row : v));
            }
            if (row.verifier_id === userId) {
              const msg = `Nuova verifica richiesta: "${row.task_title}"`;
              showToast(msg, '🛡️');
              sendDeviceNotification('TaskPet — Verifica Richiesta', msg);
            }
            return [row, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'shared_tasks',
        },
        (payload) => {
          const row = payload.new;
          if (!row) return;
          if (row.receiver_id !== userId && row.sender_id !== userId) return;
          setSharedTasksFeed((prev) => {
            if (prev.some((s) => s.id === row.id)) return prev;
            return [row, ...prev].slice(0, 40);
          });
          if (row.receiver_id === userId) {
            ingestIncomingSharedTasks([row], userId, friendsRef.current);
          }
        }
      )
      .subscribe();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setLocalData((prev) => applyRolloverIfNeeded(prev));
        syncCloudLight(userId);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const fastSyncInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncCloudLight(userId);
      }
    }, 4000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(fastSyncInterval);
    };
  }, [session?.user?.id, showToast, syncCloudLight, reconcileCloudStateData, triggerIncomingNudgeAlert, ingestIncomingSharedTasks]);

  // 5. Accredita automaticamente le ricompense delle verifiche approvate dagli amici
  useEffect(() => {
    if (!profile || !session?.user?.id || verifications.length === 0) return;

    const myApprovedUnclaimed = verifications.filter(
      (v) =>
        v.sender_id === session.user.id &&
        v.status === 'approved' &&
        !localData.claimedVerificationIds.includes(v.id)
    );

    const myRejectedUnclaimed = verifications.filter(
      (v) =>
        v.sender_id === session.user.id &&
        v.status === 'rejected' &&
        !localData.claimedVerificationIds.includes(v.id)
    );

    if (myApprovedUnclaimed.length === 0 && myRejectedUnclaimed.length === 0) return;

    let addedFood = 0;
    let addedCoins = 0;
    const processedIds = [];

    myApprovedUnclaimed.forEach((v) => {
      if (v.reward_type === 'food') addedFood += v.reward_amount;
      else addedCoins += v.reward_amount;
      processedIds.push(v.id);
    });

    myRejectedUnclaimed.forEach((v) => {
      processedIds.push(v.id);
    });

    const todayStr = getTodayStr();

    updateLocalAndCloud((prev) => ({
      ...prev,
      claimedVerificationIds: [...prev.claimedVerificationIds, ...processedIds],
      tasks: Object.fromEntries(
        Object.entries(prev.tasks).map(([cat, list]) => [
          cat,
          list.map((t) => {
            const approvedMatch = myApprovedUnclaimed.find((v) => v.task_title === t.text && t.pendingVerification);
            if (approvedMatch) {
              return { ...t, done: true, pendingVerification: false, verifiedBy: 'Amico' };
            }
            const rejectedMatch = myRejectedUnclaimed.find((v) => v.task_title === t.text && t.pendingVerification);
            if (rejectedMatch) {
              return { ...t, done: false, pendingVerification: false };
            }
            return t;
          }),
        ])
      ),
      scheduledTasks: prev.scheduledTasks.map((s) => {
        const info = s.completedDates?.[todayStr];
        if (!info?.pendingVerification) return s;
        const approvedMatch = myApprovedUnclaimed.find((v) => v.task_title === s.title);
        if (approvedMatch) {
          return {
            ...s,
            completedDates: {
              ...(s.completedDates || {}),
              [todayStr]: { ...info, done: true, pendingVerification: false, verifiedBy: 'Amico' },
            },
          };
        }
        const rejectedMatch = myRejectedUnclaimed.find((v) => v.task_title === s.title);
        if (rejectedMatch) {
          const updatedDates = { ...(s.completedDates || {}) };
          delete updatedDates[todayStr];
          return { ...s, completedDates: updatedDates };
        }
        return s;
      }),
    }));

    if (addedFood > 0 || addedCoins > 0) {
      updateProfileCloud({
        food: (profile.food || 0) + addedFood,
        coins: (profile.coins || 0) + addedCoins,
      });
      showToast(
        `Verifica approvata! ${addedFood > 0 ? `+${addedFood} Cibo ` : ''}${addedCoins > 0 ? `+${addedCoins} Monete` : ''}`,
        '🎉'
      );
    } else if (myRejectedUnclaimed.length > 0) {
      showToast('Un amico ha rifiutato una prova. Puoi riprovare!', '⚠️');
    }
  }, [verifications, profile, session?.user?.id, localData.claimedVerificationIds, showToast, updateProfileCloud, updateLocalAndCloud]);

  // --- INVIO TASK CONDIVISA TRAMITE TAG ---
  const dispatchSharedTaskToFriends = async ({
    taggedFriends,
    category,
    taskTitle,
    scheduledDate = null,
    urgent = false,
    repeat = 'none',
    repeatDays = [],
  }) => {
    if (!supabase || !session?.user?.id || !taggedFriends.length) return;

    const payloads = taggedFriends.map((friend) => ({
      sender_id: session.user.id,
      receiver_id: friend.id,
      category,
      task_title: taskTitle,
      scheduled_date: scheduledDate,
      urgent,
      repeat_type: repeat,
      repeat_days: repeatDays,
      status: 'pending',
    }));

    const { data: insertedRows, error } = await supabase
      .from('shared_tasks')
      .insert(payloads)
      .select();

    if (error) {
      showToast('Task salvata localmente, ma crea la tabella shared_tasks su Supabase per inviarla.', '⚠️');
      return;
    }

    if (insertedRows) {
      setSharedTasksFeed((prev) => [...insertedRows, ...prev].slice(0, 40));
    }

    taggedFriends.forEach((friend) => {
      const tempChannelName = `taskpet-realtime-${friend.id}`;
      const existing = supabase.getChannels().find((c) => c.topic === `realtime:${tempChannelName}`);
      const targetChannel = existing || supabase.channel(tempChannelName);

      const sendPing = async () => {
        await targetChannel.send({
          type: 'broadcast',
          event: 'incoming_shared_task',
          payload: { sender_id: session.user.id },
        });
        if (!existing) {
          setTimeout(() => supabase.removeChannel(targetChannel), 2000);
        }
      };

      if (targetChannel.state === 'joined') {
        sendPing();
      } else {
        targetChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') sendPing();
        });
      }
    });

    const names = taggedFriends.map((f) => `@${f.username}`).join(', ');
    showToast(`Task condivisa con ${names}!`, '📤');
  };

  // --- LOGICA TASK GIORNO / SETTIMANA ---
  const addDailyTask = (category, text, repeat = 'none', repeatDays = [], taggedFriendIds = []) => {
    if (!text.trim()) return;
    const taggedFriends = extractTaggedFriends(text, taggedFriendIds, friends);
    const isUrgent = category === 'dayUrgent' || category === 'weekUrgent';

    const newTask = {
      id: 'task-' + Date.now(),
      text: text.trim(),
      done: false,
      repeat,
      repeatDays,
      createdDate: getTodayStr(),
      sharedWith: taggedFriends.map((f) => f.username),
      proofPhoto: null,
      proofNote: '',
      completedAt: null,
      pendingVerification: false,
      verifierName: null,
    };

    updateLocalAndCloud((prev) => ({
      ...prev,
      tasks: { ...prev.tasks, [category]: [...prev.tasks[category], newTask] },
    }));

    if (taggedFriends.length > 0) {
      dispatchSharedTaskToFriends({
        taggedFriends,
        category,
        taskTitle: text.trim(),
        scheduledDate: getTodayStr(),
        urgent: isUrgent,
        repeat,
        repeatDays,
      });
    }
  };

  const handleTaskCheckboxClick = (category, task) => {
    if (task.done || task.pendingVerification) {
      const isUrgent = category === 'dayUrgent' || category === 'weekUrgent';
      const rewardAmount = category === 'weekUrgent' ? 2 : category === 'dayUrgent' ? 1 : category === 'weekGeneric' ? 25 : 15;

      if (task.done && profile) {
        updateProfileCloud({
          food: isUrgent ? Math.max(0, (profile.food || 0) - rewardAmount) : profile.food,
          coins: !isUrgent ? Math.max(0, (profile.coins || 0) - rewardAmount) : profile.coins,
        });
      }

      updateLocalAndCloud((prev) => ({
        ...prev,
        tasks: {
          ...prev.tasks,
          [category]: prev.tasks[category].map((t) =>
            t.id === task.id
              ? { ...t, done: false, pendingVerification: false, proofPhoto: null, proofNote: '', completedAt: null }
              : t
          ),
        },
      }));
      return;
    }

    setProofModal({
      type: 'daily',
      category,
      taskId: task.id,
      title: task.text,
      isUrgent: category === 'dayUrgent' || category === 'weekUrgent',
      rewardAmount: category === 'weekUrgent' ? 2 : category === 'dayUrgent' ? 1 : category === 'weekGeneric' ? 25 : 15,
    });
  };

  // --- LOGICA TASK PROGRAMMATE (CALENDARIO) ---
  const handleScheduledCheckboxClick = (task, dateStr) => {
    const info = task.completedDates?.[dateStr];
    const isCompletedOrPending = Boolean(info?.done || info?.pendingVerification);

    if (isCompletedOrPending) {
      const rewardAmount = task.urgent ? 1 : 15;
      if (info?.done && profile) {
        updateProfileCloud({
          food: task.urgent ? Math.max(0, (profile.food || 0) - rewardAmount) : profile.food,
          coins: !task.urgent ? Math.max(0, (profile.coins || 0) - rewardAmount) : profile.coins,
        });
      }

      updateLocalAndCloud((prev) => ({
        ...prev,
        scheduledTasks: prev.scheduledTasks.map((s) => {
          if (s.id !== task.id) return s;
          const updatedDates = { ...(s.completedDates || {}) };
          delete updatedDates[dateStr];
          return { ...s, completedDates: updatedDates };
        }),
      }));
      return;
    }

    setProofModal({
      type: 'scheduled',
      taskId: task.id,
      dateStr,
      title: task.title,
      isUrgent: task.urgent,
      rewardAmount: task.urgent ? 1 : 15,
    });
  };

  // --- CONFERMA PROVA ---
  const handleConfirmProof = async ({ photoDataUrl, photoBlob, note, verifierFriendId }) => {
    if (!proofModal || !profile || !session?.user?.id) return;
    const nowTime = `${formatDateIT(getTodayStr())} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const verifier = verifierFriendId ? friends.find((f) => f.id === verifierFriendId) : null;

    if (verifier && supabase) {
      let uploadedUrl = photoDataUrl || null;

      if (photoBlob) {
        const filePath = `${session.user.id}/${Date.now()}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('task-proofs')
          .upload(filePath, photoBlob, { contentType: 'image/jpeg', upsert: true });

        if (!upErr) {
          const { data: pub } = supabase.storage.from('task-proofs').getPublicUrl(filePath);
          if (pub?.publicUrl) uploadedUrl = pub.publicUrl;
        }
      }

      const { data: insertedVer, error: verErr } = await supabase
        .from('task_verifications')
        .insert({
          sender_id: session.user.id,
          verifier_id: verifier.id,
          task_title: proofModal.title,
          reward_type: proofModal.isUrgent ? 'food' : 'coins',
          reward_amount: proofModal.rewardAmount,
          proof_photo_url: uploadedUrl,
          proof_note: note,
          status: 'pending',
        })
        .select()
        .single();

      if (verErr) {
        showToast('Errore invio verifica: ' + verErr.message, '⚠️');
        return;
      }

      if (insertedVer) {
        setVerifications((prev) => [insertedVer, ...prev]);
      }

      if (proofModal.type === 'daily') {
        updateLocalAndCloud((prev) => ({
          ...prev,
          tasks: {
            ...prev.tasks,
            [proofModal.category]: prev.tasks[proofModal.category].map((t) =>
              t.id === proofModal.taskId
                ? {
                    ...t,
                    done: false,
                    pendingVerification: true,
                    verifierName: verifier.username,
                    proofPhoto: uploadedUrl,
                    proofNote: note,
                    completedAt: nowTime,
                  }
                : t
            ),
          },
        }));
      } else if (proofModal.type === 'scheduled') {
        updateLocalAndCloud((prev) => ({
          ...prev,
          scheduledTasks: prev.scheduledTasks.map((s) =>
            s.id === proofModal.taskId
              ? {
                  ...s,
                  completedDates: {
                    ...(s.completedDates || {}),
                    [proofModal.dateStr]: {
                      done: false,
                      pendingVerification: true,
                      verifierName: verifier.username,
                      proofPhoto: uploadedUrl,
                      proofNote: note,
                      completedAt: nowTime,
                    },
                  },
                }
              : s
          ),
        }));
      }

      showToast(`Prova inviata a ${verifier.username}! Attendi la sua conferma.`, '📩');
      setProofModal(null);
      return;
    }

    const { isUrgent, rewardAmount } = proofModal;
    updateProfileCloud({
      food: isUrgent ? (profile.food || 0) + rewardAmount : profile.food,
      coins: !isUrgent ? (profile.coins || 0) + rewardAmount : profile.coins,
    });

    if (proofModal.type === 'daily') {
      updateLocalAndCloud((prev) => ({
        ...prev,
        tasks: {
          ...prev.tasks,
          [proofModal.category]: prev.tasks[proofModal.category].map((t) =>
            t.id === proofModal.taskId
              ? { ...t, done: true, pendingVerification: false, proofPhoto: photoDataUrl, proofNote: note, completedAt: nowTime }
              : t
          ),
        },
      }));
    } else if (proofModal.type === 'scheduled') {
      updateLocalAndCloud((prev) => ({
        ...prev,
        scheduledTasks: prev.scheduledTasks.map((s) =>
          s.id === proofModal.taskId
            ? {
                ...s,
                completedDates: {
                  ...(s.completedDates || {}),
                  [proofModal.dateStr]: { done: true, proofPhoto: photoDataUrl, proofNote: note, completedAt: nowTime },
                },
              }
            : s
        ),
      }));
    }

    showToast(
      isUrgent
        ? `Task urgente completata! +${rewardAmount} Cibo`
        : `Task completata! +${rewardAmount} Monete`,
      isUrgent ? '🥕' : '🪙'
    );
    setProofModal(null);
  };

  // --- APPROVA / RIFIUTA RICHIESTA DI UN AMICO ---
  const handleDecideVerification = async (verificationId, approve) => {
    if (!supabase) return;
    const newStatus = approve ? 'approved' : 'rejected';

    const { error } = await supabase
      .from('task_verifications')
      .update({ status: newStatus })
      .eq('id', verificationId);

    if (error) {
      showToast('Errore aggiornamento verifica: ' + error.message, '⚠️');
      return;
    }

    setVerifications((prev) =>
      prev.map((v) => (v.id === verificationId ? { ...v, status: newStatus } : v))
    );

    showToast(
      approve ? 'Task approvata! Il tuo amico riceverà la ricompensa.' : 'Prova rifiutata.',
      approve ? '✅' : '❌'
    );
  };

  // --- COCCOLA IL PROPRIO ANIMALE ---
  const handlePetMyPet = () => {
    if (!profile || profile.is_dead) return;

    setPetMood('happy');
    setTimeout(() => setPetMood('idle'), 900);

    const randomMsg = CUDDLE_MESSAGES[Math.floor(Math.random() * CUDDLE_MESSAGES.length)];
    setCuddleBubble(randomMsg);
    setTimeout(() => setCuddleBubble(null), 1600);

    const todayStr = getTodayStr();
    updateLocalAndCloud((prev) => ({
      ...prev,
      cuddlesDate: todayStr,
      cuddlesCount: (prev.cuddlesDate === todayStr ? (prev.cuddlesCount || 0) : 0) + 1,
    }));

    const baseId = Date.now() + Math.random();
    const newHearts = [
      { id: `${baseId}-1`, x: 50, y: 34, size: 32 },
      { id: `${baseId}-2`, x: 32, y: 42, size: 26 },
      { id: `${baseId}-3`, x: 68, y: 40, size: 26 },
      { id: `${baseId}-4`, x: 40, y: 26, size: 22 },
      { id: `${baseId}-5`, x: 60, y: 28, size: 22 },
    ];

    setHeartBursts((prev) => [...prev, ...newHearts]);
    setTimeout(() => {
      const idsToRemove = new Set(newHearts.map((h) => h.id));
      setHeartBursts((prev) => prev.filter((h) => !idsToRemove.has(h.id)));
    }, 1200);
  };

  // --- NUTRIMENTO, MORTE & RINASCITA ---
  const feedMyPet = () => {
    if (!profile) return;
    if ((profile.food || 0) <= 0) {
      showToast('Nessun cibo! Completa una task urgente.', '⚠️');
      return;
    }

    setPetMood('happy');
    setTimeout(() => setPetMood('idle'), 900);

    if (profile.is_dead) {
      updateProfileCloud({
        food: profile.food - 1,
        hunger: 50,
        is_dead: false,
        equipped_items: [],
      });
      updateLocalAndCloud((prev) => ({
        ...prev,
        generation: (prev.generation || 1) + 1,
        ownedItems: [],
      }));
      showToast(`${profile.pet_name} è rinato! Accessori azzerati.`, '💫');
      return;
    }

    updateProfileCloud({
      food: profile.food - 1,
      hunger: Math.min(100, (profile.hunger || 0) + 25),
    });
    showToast(`${profile.pet_name} ha mangiato! (+25% Sazietà)`, '❤️');
  };

  const simulateHungerDrop = () => {
    if (!profile) return;
    const nextHunger = Math.max(0, (profile.hunger || 0) - 35);
    const died = nextHunger === 0;
    updateProfileCloud({
      hunger: nextHunger,
      is_dead: died || profile.is_dead,
    });
    if (died) {
      showToast(`${profile.pet_name} è morto di fame! Dagli cibo per farlo rinascere.`, '💀');
    } else {
      showToast(`Tempo trascorso: sazietà scesa al ${nextHunger}%`, '⏳');
    }
  };

  // --- SHOP ---
  const buyOrEquipItem = (item) => {
    if (!profile) return;
    if (profile.is_dead) {
      showToast('Fai prima rinascere il tuo animale!', '💀');
      return;
    }
    const owned = localData.ownedItems.includes(item.id);
    const equippedList = Array.isArray(profile.equipped_items) ? profile.equipped_items : [];

    if (owned) {
      const isEquipped = equippedList.includes(item.id);
      updateProfileCloud({
        equipped_items: isEquipped
          ? equippedList.filter((id) => id !== item.id)
          : [...equippedList, item.id],
      });
      return;
    }
    if ((profile.coins || 0) < item.price) {
      showToast('Monete insufficienti! Completa task generiche.', '🪙');
      return;
    }
    updateProfileCloud({
      coins: profile.coins - item.price,
      equipped_items: [...equippedList, item.id],
    });
    updateLocalAndCloud((prev) => ({
      ...prev,
      ownedItems: [...prev.ownedItems, item.id],
    }));
    showToast(`Acquistato: ${item.name}!`, '🛍️');
  };

  const buyOrSelectBackground = (bg) => {
    if (!profile) return;
    if (profile.is_dead) {
      showToast('Fai prima rinascere il tuo animale!', '💀');
      return;
    }
    const unlocked = localData.unlockedBackgrounds.includes(bg.id);
    if (unlocked) {
      updateProfileCloud({ background: bg.id });
      return;
    }
    if ((profile.coins || 0) < bg.price) {
      showToast('Monete insufficienti per questo ambiente!', '🪙');
      return;
    }
    updateProfileCloud({
      coins: profile.coins - bg.price,
      background: bg.id,
    });
    updateLocalAndCloud((prev) => ({
      ...prev,
      unlockedBackgrounds: [...prev.unlockedBackgrounds, bg.id],
    }));
    showToast(`Ambiente sbloccato: ${bg.name}!`, '🏞️');
  };

  // --- NUDGE REALE AGLI AMICI ---
  const handleNudgeFriend = async (friend) => {
    setPetMood('nudge');
    setTimeout(() => setPetMood('idle'), 600);

    const nudgeMessage = `${profile.username} ha mandato un nudge`;

    if (supabase && session?.user?.id && profile) {
      const { data: insertedNudge, error: nudgeErr } = await supabase
        .from('nudges')
        .insert({
          sender_id: session.user.id,
          receiver_id: friend.id,
          message: nudgeMessage,
        })
        .select()
        .single();

      if (nudgeErr) {
        showToast('Errore invio nudge: ' + nudgeErr.message, '⚠️');
        return;
      }

      if (insertedNudge) {
        setNudges((prev) => {
          if (prev.some((n) => n.id === insertedNudge.id)) return prev;
          return [insertedNudge, ...prev].slice(0, 35);
        });
      }

      const tempChannelName = `taskpet-realtime-${friend.id}`;
      const existing = supabase.getChannels().find((c) => c.topic === `realtime:${tempChannelName}`);
      const targetChannel = existing || supabase.channel(tempChannelName);

      const sendPayload = async () => {
        await targetChannel.send({
          type: 'broadcast',
          event: 'incoming_nudge',
          payload: {
            id: insertedNudge?.id || Date.now(),
            sender_id: session.user.id,
            message: nudgeMessage,
            created_at: insertedNudge?.created_at || new Date().toISOString(),
          },
        });
        if (!existing) {
          setTimeout(() => {
            supabase.removeChannel(targetChannel);
          }, 2000);
        }
      };

      if (targetChannel.state === 'joined') {
        await sendPayload();
      } else {
        targetChannel.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await sendPayload();
          }
        });
      }
    }

    showToast(`Nudge inviato a ${friend.username}!`, '👋');
  };

  // --- AGGIUNGI AMICO REALE TRAMITE CODICE AMICO ---
  const handleConnectFriendByCode = async (codeInput) => {
    if (!supabase || !session?.user?.id || !profile) return;
    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanCode) return;

    if (cleanCode === profile.friend_code) {
      showToast('Non puoi aggiungere te stesso!', '⚠️');
      return;
    }

    const { data: targetFriend, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('friend_code', cleanCode)
      .maybeSingle();

    if (error || !targetFriend) {
      showToast('Nessun utente trovato con questo Codice Amico.', '🔍');
      return;
    }

    if (friends.some((f) => f.id === targetFriend.id)) {
      showToast(`${targetFriend.username} è già nella tua lista amici!`, 'ℹ️');
      return;
    }

    const { error: insErr } = await supabase.from('friendships').insert({
      user_id: session.user.id,
      friend_id: targetFriend.id,
    });

    if (insErr) {
      showToast('Impossibile aggiungere amico: ' + insErr.message, '⚠️');
      return;
    }

    setFriends((prev) => [...prev, targetFriend]);
    showToast(`${targetFriend.username} (${targetFriend.pet_name}) collegato!`, '🎉');
  };

  if (authLoading || (session && !profile && !profileError)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="pixel-box bg-[var(--bg-card)] p-6 text-center space-y-3">
          <div className="pixel-font text-xs">CARICAMENTO PROFILO...</div>
          {session && (
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                setSession(null);
                setProfile(null);
                setProfileError(null);
              }}
              className="px-3 py-1.5 pixel-btn bg-[var(--bg-primary)] text-xs font-bold"
            >
              Annulla / Esci
            </button>
          )}
        </div>
      </div>
    );
  }

  if (session && profileError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100">
        <div className="max-w-md w-full bg-white text-slate-900 pixel-box p-6 space-y-4">
          <h2 className="pixel-font text-sm text-rose-600">ERRORE DATABASE SUPABASE</h2>
          <p className="text-sm font-bold break-words">{profileError}</p>
          <p className="text-xs text-slate-600">
            Verifica su Supabase (Table Editor) che le tabelle <strong>profiles</strong>, <strong>friendships</strong>, <strong>nudges</strong>, <strong>shared_tasks</strong> e <strong>task_verifications</strong> siano state create con le relative policy RLS.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => syncFromSupabase(session.user)}
              className="flex-1 py-2 pixel-btn bg-emerald-600 text-white text-xs font-bold"
            >
              Riprova
            </button>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                setSession(null);
                setProfile(null);
                setProfileError(null);
              }}
              className="flex-1 py-2 pixel-btn bg-slate-200 text-slate-900 text-xs font-bold"
            >
              Esci
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthAndSetupScreen
        onAuthSuccess={(newSession) => {
          setSession(newSession);
        }}
        onProfileCreated={(newSession, createdProf, chosenColor) => {
          if (newSession) setSession(newSession);
          setProfile(createdProf);
          if (chosenColor) {
            updateLocalAndCloud((prev) => ({ ...prev, colorId: chosenColor }));
          }
        }}
      />
    );
  }

  const pendingToVerifyByMe = verifications.filter(
    (v) => v.verifier_id === session.user.id && v.status === 'pending'
  );
  const unreadNudgesList = nudges.filter(
    (n) =>
      n.receiver_id === session.user.id &&
      (!localData.lastSeenNudgeAt || n.created_at > localData.lastSeenNudgeAt)
  );
  const unreadSharedList = sharedTasksFeed.filter(
    (s) =>
      s.receiver_id === session.user.id &&
      (!localData.lastSeenNudgeAt || s.created_at > localData.lastSeenNudgeAt)
  );
  const unreadCount =
    pendingToVerifyByMe.length +
    (activeTab === 'notifications' ? 0 : unreadNudgesList.length + unreadSharedList.length);

  const todayIso = getTodayStr();
  const upcomingCountdowns = [...localData.countdowns]
    .filter((c) => c.targetDate >= todayIso)
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  const nextCountdown = upcomingCountdowns[0] || localData.countdowns[0] || null;

  return (
    <div className="min-h-screen pb-16">
      {nudgeBanner && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-md px-4 py-3.5 pixel-box bg-amber-300 text-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl shrink-0">👋</span>
            <div className="min-w-0">
              <span className="pixel-font text-[10px] block uppercase text-amber-950">NUDGE RICEVUTO</span>
              <p className="text-base font-bold leading-tight break-words">{nudgeBanner.message}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => {
                setNudgeBanner(null);
                setActiveTab('notifications');
              }}
              className="px-2.5 py-1 pixel-btn bg-white text-slate-900 text-xs font-bold"
            >
              Notifiche
            </button>
            <button
              onClick={() => setNudgeBanner(null)}
              className="p-1 pixel-btn bg-white text-slate-900"
              aria-label="Chiudi notifica"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-50 flex items-center gap-3 px-4 py-3 pixel-box bg-[var(--bg-card)] text-[var(--text-primary)]">
          <span className="text-xl shrink-0">{toast.icon}</span>
          <span className="text-base font-bold break-words">{toast.msg}</span>
        </div>
      )}

      {proofModal && (
        <ProofSubmissionModal
          modalData={proofModal}
          friends={friends}
          onClose={() => setProofModal(null)}
          onConfirm={handleConfirmProof}
        />
      )}

      {viewProofModal && (
        <ProofViewerModal
          data={viewProofModal}
          onClose={() => setViewProofModal(null)}
        />
      )}

      <header className="sticky top-0 z-30 border-b-4 border-[var(--border-color)] bg-[var(--bg-card)]">
        <div className="max-w-5xl mx-auto px-4 pt-3 pb-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Solo icona dell'animale + titolo testuale (nessuna icona TaskPet affiancata) */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-1 pixel-box-sm bg-[var(--accent-soft)] shrink-0">
              <PixelPetSprite species={profile.pet_species} size={42} isDead={profile.is_dead} />
            </div>
            <div className="min-w-0">
              <h1 className="pixel-font text-xs sm:text-sm tracking-tight truncate">
                TASKPET
              </h1>
              <p className="text-sm text-[var(--text-secondary)] truncate">
                {profile.username} • {profile.pet_name} (Gen.{localData.generation || 1})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 pixel-box-sm bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 font-bold text-base">
              <Utensils className="w-4 h-4 shrink-0" />
              <span>{profile.food || 0}</span>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 pixel-box-sm bg-yellow-100 dark:bg-yellow-950 text-yellow-900 dark:text-yellow-200 font-bold text-base">
              <Coins className="w-4 h-4 shrink-0" />
              <span>{profile.coins || 0}</span>
            </div>

            <button
              onClick={() => syncFromSupabase(session.user)}
              className="p-2 pixel-btn bg-[var(--bg-primary)] text-[var(--text-primary)]"
              title="Sincronizza tra dispositivi"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={() => setActiveTab('notifications')}
              className={`relative p-2 pixel-btn ${
                activeTab === 'notifications'
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
              }`}
              title="Notifiche & Verifiche Amici"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-2 -right-2 min-w-[20px] px-1 py-0.5 bg-red-700 text-white text-[10px] font-bold border-2 border-[var(--border-color)] text-center leading-none">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <nav className="max-w-5xl mx-auto px-4 flex justify-around sm:justify-start gap-2 pt-1">
          {[
            { id: 'today', label: 'Oggi', renderIcon: (active) => <Flame className={`w-5 h-5 ${active ? 'text-white' : ''}`} /> },
            { id: 'plan', label: 'Calendario e Countdown', renderIcon: (active) => <CalendarIcon className={`w-5 h-5 ${active ? 'text-white' : ''}`} /> },
            { id: 'pet', label: 'Animale', renderIcon: (active) => <PixelPawIcon size={20} color={active ? '#ffffff' : 'currentColor'} /> },
            { id: 'profile', label: 'Profilo e Amici', renderIcon: (active) => <User className={`w-5 h-5 ${active ? 'text-white' : ''}`} /> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'pet') setPetSubView('habitat');
                }}
                aria-label={tab.label}
                title={tab.label}
                className={`px-5 py-2.5 border-t-3 border-x-3 border-[var(--border-color)] flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.renderIcon(active)}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        {(!hasStateColumn || !hasSharedTable) && (
          <div className="mb-5 p-3.5 pixel-box-sm bg-amber-100 text-slate-950 text-xs sm:text-sm space-y-1">
            <p className="font-bold">Completa la configurazione database su Supabase (SQL Editor):</p>
            {!hasStateColumn && (
              <p>
                • Colonna mancante: <code>alter table public.profiles add column if not exists state_data jsonb default &apos;&#123;&#125;&apos;::jsonb;</code>
              </p>
            )}
            {!hasSharedTable && (
              <p>
                • Tabella <code>shared_tasks</code> mancante per l&apos;invio delle task con <code>@tag</code> agli amici.
              </p>
            )}
          </div>
        )}

        {activeTab === 'today' && (
          <TodaySection
            tasks={localData.tasks}
            scheduledTasks={localData.scheduledTasks}
            friends={friends}
            todayStr={todayIso}
            nextCountdown={nextCountdown}
            onAdd={addDailyTask}
            onToggle={handleTaskCheckboxClick}
            onToggleScheduled={(task) => handleScheduledCheckboxClick(task, todayIso)}
            onViewProof={(task) =>
              setViewProofModal({
                title: task.text || task.title,
                photo: task.proofPhoto,
                note: task.proofNote,
                date: task.completedAt,
                verifierName: task.verifierName,
                pending: task.pendingVerification,
              })
            }
            onDelete={(category, taskId) =>
              updateLocalAndCloud((prev) => ({
                ...prev,
                tasks: {
                  ...prev.tasks,
                  [category]: prev.tasks[category].filter((t) => t.id !== taskId),
                },
              }))
            }
            onDeleteScheduled={(id) =>
              updateLocalAndCloud((prev) => ({
                ...prev,
                scheduledTasks: prev.scheduledTasks.filter((s) => s.id !== id),
              }))
            }
          />
        )}

        {activeTab === 'plan' && (
          <PlanAndCountdownSection
            scheduledTasks={localData.scheduledTasks}
            countdowns={localData.countdowns}
            friends={friends}
            onAddScheduled={(item, taggedFriendIds = []) => {
              const taggedFriends = extractTaggedFriends(item.title, taggedFriendIds, friends);
              updateLocalAndCloud((prev) => ({
                ...prev,
                scheduledTasks: [
                  ...prev.scheduledTasks,
                  {
                    ...item,
                    id: 's-' + Date.now(),
                    sharedWith: taggedFriends.map((f) => f.username),
                    completedDates: {},
                  },
                ],
              }));
              if (taggedFriends.length > 0) {
                dispatchSharedTaskToFriends({
                  taggedFriends,
                  category: 'scheduled',
                  taskTitle: item.title,
                  scheduledDate: item.date,
                  urgent: Boolean(item.urgent),
                  repeat: item.repeat || 'none',
                  repeatDays: item.repeatDays || [],
                });
              }
            }}
            onToggleScheduled={handleScheduledCheckboxClick}
            onViewProof={(task, dateStr) => {
              const info = task.completedDates?.[dateStr];
              if (!info) return;
              setViewProofModal({
                title: `${task.title} (${formatDateIT(dateStr)})`,
                photo: info.proofPhoto,
                note: info.proofNote,
                date: info.completedAt,
                verifierName: info.verifierName,
                pending: info.pendingVerification,
              });
            }}
            onMoveToToday={(task) => {
              const cat = task.urgent ? 'dayUrgent' : 'dayGeneric';
              addDailyTask(cat, task.title, task.repeat, task.repeatDays);
              showToast(`Copiata in "${task.urgent ? 'Fondamentali del giorno' : 'Generici del giorno'}"`, '📌');
            }}
            onDeleteScheduled={(id) =>
              updateLocalAndCloud((prev) => ({
                ...prev,
                scheduledTasks: prev.scheduledTasks.filter((s) => s.id !== id),
              }))
            }
            onAddCountdown={(cd) =>
              updateLocalAndCloud((prev) => ({
                ...prev,
                countdowns: [...prev.countdowns, { ...cd, id: 'c-' + Date.now() }],
              }))
            }
            onDeleteCountdown={(id) =>
              updateLocalAndCloud((prev) => ({
                ...prev,
                countdowns: prev.countdowns.filter((c) => c.id !== id),
              }))
            }
          />
        )}

        {activeTab === 'pet' && (
          <PetSectionWrapper
            profile={profile}
            localData={localData}
            friends={friends}
            petSubView={petSubView}
            setPetSubView={setPetSubView}
            selectedPetView={selectedPetView}
            setSelectedPetView={setSelectedPetView}
            onFeed={feedMyPet}
            onPetMine={handlePetMyPet}
            heartBursts={heartBursts}
            cuddleBubble={cuddleBubble}
            onBuyOrEquip={buyOrEquipItem}
            onBuyOrSelectBg={buyOrSelectBackground}
            onNudge={handleNudgeFriend}
            petMood={petMood}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsPage
            verifications={verifications}
            nudges={nudges}
            sharedTasksFeed={sharedTasksFeed}
            localNotifications={localData.localNotifications}
            myUserId={session.user.id}
            friends={friends}
            notifPermission={notifPermission}
            onRequestNotifPermission={handleRequestDeviceNotifications}
            onDecideVerification={handleDecideVerification}
            onRefresh={() => syncFromSupabase(session.user)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileSection
            profile={profile}
            localData={localData}
            friends={friends}
            notifPermission={notifPermission}
            onRequestNotifPermission={handleRequestDeviceNotifications}
            onUpdateProfile={(patch) => {
              const oldCode = profile.friend_code;
              const nextName = patch.username?.trim() || profile.username;
              const nextCode =
                nextName !== profile.username
                  ? generateFriendCode(nextName, oldCode)
                  : oldCode;
              updateProfileCloud(patch);
              if (nextCode !== oldCode) {
                showToast(`Profilo salvato! Nuovo codice amico: ${nextCode}`, '✅');
              } else {
                showToast('Profilo salvato su cloud!', '✅');
              }
            }}
            onChangeTheme={(theme) => updateLocalAndCloud((prev) => ({ ...prev, theme }))}
            onChangeColor={(colorId) => updateLocalAndCloud((prev) => ({ ...prev, colorId }))}
            onConnectFriendByCode={handleConnectFriendByCode}
            onSimulateHunger={simulateHungerDrop}
            onCopyCode={() => {
              navigator.clipboard?.writeText(profile.friend_code);
              showToast('Codice amico copiato!', '📋');
            }}
            onLogout={async () => {
              await supabase.auth.signOut();
              setSession(null);
              setProfile(null);
              setProfileError(null);
            }}
          />
        )}
      </main>
    </div>
  );
}

/* ============================================================================
   SEZIONE 1: OGGI (COLORI FISSI DISTINTI DAL TEMA + TAG AMICI)
============================================================================ */
function TodaySection({
  tasks, scheduledTasks = [], friends = [], todayStr, nextCountdown,
  onAdd, onToggle, onToggleScheduled, onViewProof, onDelete, onDeleteScheduled
}) {
  const [openDay, setOpenDay] = useState(true);
  const [openWeek, setOpenWeek] = useState(true);

  const todaysScheduled = scheduledTasks.filter((s) => matchesRecurrence(s, todayStr));

  const mapScheduledToItem = (s) => {
    const info = s.completedDates?.[todayStr] || {};
    return {
      id: `sched-${s.id}`,
      rawScheduled: s,
      isScheduled: true,
      text: s.title,
      done: Boolean(info.done),
      pendingVerification: Boolean(info.pendingVerification),
      verifierName: info.verifierName || null,
      proofPhoto: info.proofPhoto || null,
      proofNote: info.proofNote || '',
      completedAt: info.completedAt || null,
      repeat: s.repeat,
      repeatDays: s.repeatDays,
      sharedFrom: s.sharedFrom || null,
      sharedWith: s.sharedWith || [],
    };
  };

  const combinedDayUrgent = [
    ...todaysScheduled.filter((s) => s.urgent).map(mapScheduledToItem),
    ...tasks.dayUrgent,
  ];

  const combinedDayGeneric = [
    ...todaysScheduled.filter((s) => !s.urgent).map(mapScheduledToItem),
    ...tasks.dayGeneric,
  ];

  const dayTotal = combinedDayUrgent.length + combinedDayGeneric.length;
  const dayDone =
    combinedDayUrgent.filter((t) => t.done).length +
    combinedDayGeneric.filter((t) => t.done).length;

  const weekTotal = tasks.weekUrgent.length + tasks.weekGeneric.length;
  const weekDone =
    tasks.weekUrgent.filter((t) => t.done).length +
    tasks.weekGeneric.filter((t) => t.done).length;

  const getDaysDiff = (targetStr) => {
    const diff = parseLocalDate(targetStr).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0);
    return Math.ceil(diff / 86400000);
  };

  return (
    <div className="space-y-6">
      {nextCountdown && (
        <div
          className="p-4 pixel-box flex flex-wrap items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Clock className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider block opacity-90">
                PROSSIMA SCADENZA IN ARRIVO
              </span>
              <p className="text-lg sm:text-xl font-bold leading-tight break-words">
                {nextCountdown.title} — <span className="underline">{formatDateIT(nextCountdown.targetDate)}</span>
              </p>
            </div>
          </div>
          <div className="px-4 py-2 pixel-box-sm bg-[var(--bg-card)] text-[var(--text-primary)] pixel-font text-xs shrink-0">
            {(() => {
              const d = getDaysDiff(nextCountdown.targetDate);
              return d > 0 ? `-${d} GIORNI` : d === 0 ? 'OGGI!' : 'SCADUTO';
            })()}
          </div>
        </div>
      )}

      {/* OBIETTIVI DEL GIORNO — Rosso Cremisi fisso (non presente nei colori tema) */}
      <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenDay(!openDay)}
          className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-2 text-left transition-opacity hover:opacity-95"
          style={{ backgroundColor: '#b91c1c', color: '#ffffff' }}
        >
          <div className="flex items-center gap-3">
            {openDay ? <ChevronDown className="w-6 h-6 shrink-0" /> : <ChevronRight className="w-6 h-6 shrink-0" />}
            <span className="pixel-font text-sm sm:text-base tracking-wide">
              OBIETTIVI DEL GIORNO ({formatDateIT(todayStr)})
            </span>
          </div>
          <span className="px-3 py-1 bg-black/30 border-2 border-white/70 text-sm sm:text-base font-bold">
            {dayTotal} TASK ({dayDone}/{dayTotal})
          </span>
        </button>

        {openDay && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-primary)]">
            <TaskQuadrant
              title="Fondamentali del giorno"
              subtitle="Urgenti oggi • Ricompensa: +1 Cibo"
              badge="URGENTE"
              badgeClass="bg-red-700 text-white border-red-900"
              friends={friends}
              items={combinedDayUrgent}
              placeholder="Nuova task o scrivi @amico..."
              onAdd={(text, rep, days, taggedIds) => onAdd('dayUrgent', text, rep, days, taggedIds)}
              onToggle={(item) =>
                item.isScheduled ? onToggleScheduled(item.rawScheduled) : onToggle('dayUrgent', item)
              }
              onViewProof={onViewProof}
              onDelete={(item) =>
                item.isScheduled ? onDeleteScheduled(item.rawScheduled.id) : onDelete('dayUrgent', item.id)
              }
            />
            <TaskQuadrant
              title="Generici del giorno"
              subtitle="Da fare oggi • Ricompensa: +15 Monete"
              badge="GIORNALIERA"
              badgeClass="bg-amber-700 text-white border-amber-900"
              friends={friends}
              items={combinedDayGeneric}
              placeholder="Nuova task o scrivi @amico..."
              onAdd={(text, rep, days, taggedIds) => onAdd('dayGeneric', text, rep, days, taggedIds)}
              onToggle={(item) =>
                item.isScheduled ? onToggleScheduled(item.rawScheduled) : onToggle('dayGeneric', item)
              }
              onViewProof={onViewProof}
              onDelete={(item) =>
                item.isScheduled ? onDeleteScheduled(item.rawScheduled.id) : onDelete('dayGeneric', item.id)
              }
            />
          </div>
        )}
      </div>

      {/* OBIETTIVI DELLA SETTIMANA — Indaco fisso (non presente nei colori tema) */}
      <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenWeek(!openWeek)}
          className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-2 text-left transition-opacity hover:opacity-95"
          style={{ backgroundColor: '#3730a3', color: '#ffffff' }}
        >
          <div className="flex items-center gap-3">
            {openWeek ? <ChevronDown className="w-6 h-6 shrink-0" /> : <ChevronRight className="w-6 h-6 shrink-0" />}
            <span className="pixel-font text-sm sm:text-base tracking-wide">OBIETTIVI DELLA SETTIMANA</span>
          </div>
          <span className="px-3 py-1 bg-black/30 border-2 border-white/70 text-sm sm:text-base font-bold">
            {weekTotal} TASK ({weekDone}/{weekTotal})
          </span>
        </button>

        {openWeek && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-primary)]">
            <TaskQuadrant
              title="Fondamentali della settimana"
              subtitle="Priorità settimanali • Ricompensa: +2 Cibo"
              badge="URGENTE SETTIMANA"
              badgeClass="bg-orange-700 text-white border-orange-900"
              friends={friends}
              items={tasks.weekUrgent}
              placeholder="Priorità settimanale o @amico..."
              onAdd={(text, rep, days, taggedIds) => onAdd('weekUrgent', text, rep, days, taggedIds)}
              onToggle={(task) => onToggle('weekUrgent', task)}
              onViewProof={onViewProof}
              onDelete={(item) => onDelete('weekUrgent', item.id)}
            />
            <TaskQuadrant
              title="Generici della settimana"
              subtitle="Task settimanali • Ricompensa: +25 Monete"
              badge="SETTIMANALE"
              badgeClass="bg-cyan-800 text-white border-cyan-950"
              friends={friends}
              items={tasks.weekGeneric}
              placeholder="Task settimanale o @amico..."
              onAdd={(text, rep, days, taggedIds) => onAdd('weekGeneric', text, rep, days, taggedIds)}
              onToggle={(task) => onToggle('weekGeneric', task)}
              onViewProof={onViewProof}
              onDelete={(item) => onDelete('weekGeneric', item.id)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function TaskQuadrant({
  title, subtitle, badge, badgeClass, friends = [], items, placeholder, onAdd, onToggle, onViewProof, onDelete
}) {
  const [input, setInput] = useState('');
  const [repeat, setRepeat] = useState('none');
  const [repeatDays, setRepeatDays] = useState([]);
  const [showRepeatPicker, setShowRepeatPicker] = useState(false);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [taggedFriendIds, setTaggedFriendIds] = useState([]);

  const toggleDay = (idx) => {
    setRepeatDays((prev) => (prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()));
  };

  const toggleFriendTag = (fid) => {
    setTaggedFriendIds((prev) => (prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid]));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    onAdd(input, repeat, repeatDays, taggedFriendIds);
    setInput('');
    setRepeat('none');
    setRepeatDays([]);
    setTaggedFriendIds([]);
    setShowRepeatPicker(false);
    setShowTagPicker(false);
  };

  return (
    <div className="p-4 pixel-box-sm bg-[var(--bg-card)] flex flex-col justify-between min-w-0">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
          <h4 className="font-bold text-lg leading-snug">{title}</h4>
          <span className={`text-xs font-bold px-2.5 py-0.5 border-2 shrink-0 ${badgeClass}`}>{badge}</span>
        </div>
        <p className="text-sm text-[var(--text-secondary)] mb-3">{subtitle}</p>

        <ul className="space-y-2 mb-4 max-h-64 overflow-y-auto">
          {items.length === 0 && (
            <li className="text-sm text-[var(--text-secondary)] py-3 text-center border-2 border-dashed border-[var(--border-color)]">
              Nessuna task per oggi
            </li>
          )}
          {items.map((item) => {
            const repLabel = getRepeatSummary(item);
            return (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)]"
              >
                <button
                  onClick={() => onToggle(item)}
                  className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                >
                  {item.done ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  ) : item.pendingVerification ? (
                    <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className={`text-base block break-words ${item.done ? 'line-through opacity-60' : ''}`}>
                      {item.text}
                    </span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {item.isScheduled && (
                        <span className="text-xs px-1.5 py-0.5 bg-cyan-800 text-white font-bold inline-flex items-center gap-1">
                          <CalendarIcon className="w-3 h-3" /> Calendario
                        </span>
                      )}
                      {item.sharedFrom && (
                        <span className="text-xs px-1.5 py-0.5 bg-fuchsia-800 text-white font-bold inline-flex items-center gap-1">
                          <AtSign className="w-3 h-3" /> Da @{item.sharedFrom}
                        </span>
                      )}
                      {Array.isArray(item.sharedWith) && item.sharedWith.length > 0 && (
                        <span className="text-xs px-1.5 py-0.5 bg-fuchsia-800 text-white font-bold inline-flex items-center gap-1">
                          <AtSign className="w-3 h-3" /> Condivisa: {item.sharedWith.map((u) => `@${u}`).join(', ')}
                        </span>
                      )}
                      {repLabel && (
                        <span className="text-xs px-1.5 py-0.5 bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-color)] font-bold inline-flex items-center gap-1">
                          <Repeat className="w-3 h-3" /> {repLabel}
                        </span>
                      )}
                      {item.pendingVerification && (
                        <span className="text-xs px-1.5 py-0.5 bg-amber-700 text-white font-bold">
                          In attesa di {item.verifierName}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {(item.done || item.pendingVerification) && (item.proofPhoto || item.proofNote) && (
                    <button
                      onClick={() => onViewProof(item)}
                      className="p-1.5 text-[var(--accent)]"
                      title="Vedi prova"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => onDelete(item)}
                    className="text-[var(--text-secondary)] hover:text-red-600 p-1"
                    title="Elimina"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-0 px-3 py-1.5 text-base pixel-input"
          />
          <button
            type="button"
            onClick={() => {
              setShowTagPicker(!showTagPicker);
              setShowRepeatPicker(false);
            }}
            className={`px-2.5 py-1.5 pixel-btn shrink-0 ${
              taggedFriendIds.length > 0
                ? 'bg-fuchsia-800 text-white'
                : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
            }`}
            title="Tagga un amico per inviargli la task"
          >
            <AtSign className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowRepeatPicker(!showRepeatPicker);
              setShowTagPicker(false);
            }}
            className={`px-2.5 py-1.5 pixel-btn shrink-0 ${
              repeat !== 'none'
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
            }`}
            title="Imposta ripetizione"
          >
            <Repeat className="w-4 h-4" />
          </button>
          <button
            type="submit"
            className="px-3 py-1.5 pixel-btn text-white font-bold shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
            title="Aggiungi task"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {showTagPicker && (
          <div className="p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-2">
            <span className="text-xs font-bold block">
              Condividi task con amici (arriverà nella loro lista):
            </span>
            {friends.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Nessun amico collegato. Aggiungi un amico dal Profilo!
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {friends.map((f) => {
                  const selected = taggedFriendIds.includes(f.id);
                  return (
                    <button
                      type="button"
                      key={f.id}
                      onClick={() => toggleFriendTag(f.id)}
                      className={`px-2.5 py-1 text-xs font-bold border-2 border-[var(--border-color)] ${
                        selected
                          ? 'bg-fuchsia-800 text-white'
                          : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                      }`}
                    >
                      @{f.username}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showRepeatPicker && (
          <div className="p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-2">
            <select
              value={repeat}
              onChange={(e) => {
                const val = e.target.value;
                setRepeat(val);
                if (val === 'specific_days' && repeatDays.length === 0) {
                  setRepeatDays([getMonDayIndex(new Date())]);
                }
              }}
              className="w-full px-2 py-1 text-sm pixel-input"
            >
              {REPEAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
            {repeat === 'specific_days' && (
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_LABELS.map((lbl, idx) => (
                  <button
                    type="button"
                    key={lbl}
                    onClick={() => toggleDay(idx)}
                    className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${
                      repeatDays.includes(idx)
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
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

/* ============================================================================
   SEZIONE 2: PIANIFICA (CALENDARIO + TAG AMICI + COUNTDOWN)
============================================================================ */
function PlanAndCountdownSection({
  scheduledTasks, countdowns, friends = [], onAddScheduled, onToggleScheduled, onViewProof, onMoveToToday, onDeleteScheduled, onAddCountdown, onDeleteCountdown
}) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(getTodayStr());
  const [openAllScheduled, setOpenAllScheduled] = useState(true);

  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [repeat, setRepeat] = useState('none');
  const [repeatDays, setRepeatDays] = useState([]);
  const [taggedFriendIds, setTaggedFriendIds] = useState([]);

  const [cdTitle, setCdTitle] = useState('');
  const [cdDate, setCdDate] = useState('');

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOffset = getMonDayIndex(new Date(viewYear, viewMonth, 1));
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('it-IT', {
    month: 'long',
    year: 'numeric',
  });

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = [];
  for (let i = 0; i < firstDayOffset; i++) {
    calendarCells.push({ empty: true, key: `empty-${i}` });
  }
  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const matchingTasks = scheduledTasks.filter((t) => matchesRecurrence(t, dateStr));
    calendarCells.push({ empty: false, dayNum, dateStr, count: matchingTasks.length, key: dateStr });
  }

  const tasksForSelectedDay = scheduledTasks.filter((t) => matchesRecurrence(t, selectedDate));

  const toggleRepeatDay = (idx) => {
    setRepeatDays((prev) => (prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()));
  };

  const toggleTagFriend = (fid) => {
    setTaggedFriendIds((prev) => (prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid]));
  };

  const handleScheduleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddScheduled(
      {
        title: title.trim(),
        date: selectedDate,
        urgent,
        repeat,
        repeatDays: repeat === 'specific_days' ? repeatDays : [],
      },
      taggedFriendIds
    );
    setTitle('');
    setRepeat('none');
    setRepeatDays([]);
    setTaggedFriendIds([]);
  };

  const handleCountdownSubmit = (e) => {
    e.preventDefault();
    if (!cdTitle.trim() || !cdDate) return;
    onAddCountdown({ title: cdTitle.trim(), targetDate: cdDate });
    setCdTitle('');
    setCdDate('');
  };

  const getDaysRemaining = (targetStr) => {
    const diff = parseLocalDate(targetStr).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0);
    return Math.ceil(diff / 86400000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6 min-w-0">
        <div className="p-5 pixel-box bg-[var(--bg-card)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <button onClick={handlePrevMonth} className="p-1.5 pixel-btn bg-[var(--bg-primary)]">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 className="pixel-font text-xs sm:text-sm capitalize px-2">{monthLabel}</h2>
              <button onClick={handleNextMonth} className="p-1.5 pixel-btn bg-[var(--bg-primary)]">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => {
                const now = new Date();
                setViewYear(now.getFullYear());
                setViewMonth(now.getMonth());
                setSelectedDate(getTodayStr());
              }}
              className="text-xs px-3 py-1 pixel-btn bg-[var(--accent)] text-white font-bold"
            >
              OGGI
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1.5">
            {WEEKDAYS_MON.map((dayLabel) => (
              <div key={dayLabel} className="text-center text-xs font-bold py-1 text-[var(--text-secondary)]">
                {dayLabel}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 mb-5">
            {calendarCells.map((cell) => {
              if (cell.empty) return <div key={cell.key} className="p-1.5" />;
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === getTodayStr();
              return (
                <button
                  key={cell.key}
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`p-1.5 sm:p-2 border-2 text-center transition-all ${
                    isSelected
                      ? 'border-[var(--border-color)] bg-[var(--accent)] text-white font-bold shadow-[2px_2px_0_var(--border-color)]'
                      : isToday
                      ? 'border-[var(--accent)] font-bold bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] hover:border-[var(--accent)]'
                  }`}
                >
                  <div className="text-sm sm:text-base">{cell.dayNum}</div>
                  {cell.count > 0 && (
                    <div className={`text-[11px] font-bold ${isSelected ? 'text-white' : 'text-[var(--accent)]'}`}>
                      [{cell.count}]
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-4 border-4 border-[var(--accent)] bg-[var(--bg-primary)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="pixel-font text-xs text-[var(--accent)]">
                TASK DEL {formatDateIT(selectedDate)}
              </h3>
              <span className="text-xs font-bold">{tasksForSelectedDay.length} programmate</span>
            </div>

            {tasksForSelectedDay.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)] italic">
                Nessuna task prevista per il {formatDateIT(selectedDate)}.
              </p>
            ) : (
              <div className="space-y-2">
                {tasksForSelectedDay.map((task) => {
                  const doneInfo = task.completedDates?.[selectedDate];
                  const isDone = Boolean(doneInfo?.done);
                  const isPending = Boolean(doneInfo?.pendingVerification);
                  const repSummary = getRepeatSummary(task);
                  return (
                    <div
                      key={`${task.id}-${selectedDate}`}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-card)]"
                    >
                      <button
                        onClick={() => onToggleScheduled(task, selectedDate)}
                        className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                        ) : isPending ? (
                          <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-5 h-5 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <span className={`text-base font-bold block break-words ${isDone ? 'line-through opacity-55' : ''}`}>
                            {task.title}
                          </span>
                          <div className="flex flex-wrap gap-1.5 text-xs mt-1">
                            <span className={`px-1.5 py-0.5 font-bold text-white ${task.urgent ? 'bg-red-700' : 'bg-amber-700'}`}>
                              {task.urgent ? 'Urgente (Cibo)' : 'Generica (Monete)'}
                            </span>
                            {task.sharedFrom && (
                              <span className="px-1.5 py-0.5 bg-fuchsia-800 text-white font-bold">
                                Da @{task.sharedFrom}
                              </span>
                            )}
                            {Array.isArray(task.sharedWith) && task.sharedWith.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-fuchsia-800 text-white font-bold">
                                Condivisa: {task.sharedWith.map((u) => `@${u}`).join(', ')}
                              </span>
                            )}
                            {repSummary && (
                              <span className="px-1.5 py-0.5 bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-color)] font-bold">
                                ↻ {repSummary}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(isDone || isPending) && (doneInfo?.proofPhoto || doneInfo?.proofNote) && (
                          <button
                            onClick={() => onViewProof(task, selectedDate)}
                            className="p-1.5 text-[var(--accent)]"
                            title="Vedi prova"
                          >
                            <Camera className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => onMoveToToday(task)}
                          className="text-xs px-2 py-1 pixel-btn bg-[var(--accent)] text-white font-bold flex items-center gap-1"
                        >
                          Copia in Oggi <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => onDeleteScheduled(task.id)}
                          className="text-[var(--text-secondary)] hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleScheduleSubmit} className="space-y-2.5 pt-3 border-t-2 border-[var(--border-color)]">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Nuova task dal ${formatDateIT(selectedDate)} (o @amico)...`}
                  className="flex-1 min-w-[180px] px-3 py-1.5 text-base pixel-input"
                />
                <label className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 border-2 border-[var(--border-color)] bg-[var(--bg-card)] cursor-pointer">
                  <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
                  Urgente
                </label>
              </div>

              {friends.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold flex items-center gap-1 text-[var(--text-secondary)]">
                    <AtSign className="w-3.5 h-3.5" /> Condividi con:
                  </span>
                  {friends.map((f) => {
                    const selected = taggedFriendIds.includes(f.id);
                    return (
                      <button
                        type="button"
                        key={f.id}
                        onClick={() => toggleTagFriend(f.id)}
                        className={`px-2 py-0.5 text-xs font-bold border-2 border-[var(--border-color)] ${
                          selected
                            ? 'bg-fuchsia-800 text-white'
                            : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                        }`}
                      >
                        @{f.username}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                  <Repeat className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <select
                    value={repeat}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRepeat(val);
                      if (val === 'specific_days' && repeatDays.length === 0) {
                        setRepeatDays([getMonDayIndex(parseLocalDate(selectedDate))]);
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 text-sm pixel-input"
                  >
                    {REPEAT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>Ripetizione: {opt.label}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-1.5 pixel-btn text-white text-sm font-bold"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  + Aggiungi
                </button>
              </div>

              {repeat === 'specific_days' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs font-bold text-[var(--text-secondary)]">Giorni:</span>
                  {WEEKDAY_LABELS.map((lbl, idx) => (
                    <button
                      type="button"
                      key={lbl}
                      onClick={() => toggleRepeatDay(idx)}
                      className={`px-2.5 py-1 text-xs font-bold border-2 border-[var(--border-color)] ${
                        repeatDays.includes(idx) ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-card)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </form>
          </div>
        </div>

        <div className="pixel-box bg-[var(--bg-card)] overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenAllScheduled(!openAllScheduled)}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left"
            style={{ backgroundColor: '#0e7490', color: '#ffffff' }}
          >
            <div className="flex items-center gap-2.5">
              {openAllScheduled ? <ChevronDown className="w-5 h-5 shrink-0" /> : <ChevronRight className="w-5 h-5 shrink-0" />}
              <span className="pixel-font text-xs sm:text-sm">TUTTE LE TASK PROGRAMMATE</span>
            </div>
            <span className="px-2.5 py-0.5 bg-black/30 border-2 border-white/70 text-sm font-bold shrink-0">
              {scheduledTasks.length} TASK
            </span>
          </button>

          {openAllScheduled && (
            <div className="p-4 space-y-2 bg-[var(--bg-primary)]">
              {scheduledTasks.length === 0 && (
                <p className="text-sm text-[var(--text-secondary)]">Nessuna task programmata.</p>
              )}
              {[...scheduledTasks]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((item) => {
                  const repSummary = getRepeatSummary(item);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-card)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-bold break-words">{item.title}</p>
                        <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)] mt-0.5">
                          <span>Dal: {formatDateIT(item.date)}</span>
                          <span className={`px-1.5 font-bold text-white ${item.urgent ? 'bg-red-700' : 'bg-amber-700'}`}>
                            {item.urgent ? 'Urgente' : 'Generica'}
                          </span>
                          {repSummary && (
                            <span className="px-1.5 bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--border-color)] font-bold">
                              ↻ {repSummary}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setSelectedDate(item.date)}
                          className="text-xs px-2 py-1 pixel-btn bg-[var(--bg-primary)] font-bold"
                        >
                          Vai al giorno
                        </button>
                        <button
                          onClick={() => onDeleteScheduled(item.id)}
                          className="text-[var(--text-secondary)] hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)] h-fit space-y-4">
        <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2">
          <Clock className="w-5 h-5 text-[var(--accent)]" />
          COUNTDOWN
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Il countdown più vicino apparirà in cima alla schermata Oggi.
        </p>

        <form onSubmit={handleCountdownSubmit} className="space-y-2.5">
          <input
            type="text"
            value={cdTitle}
            onChange={(e) => setCdTitle(e.target.value)}
            placeholder="Nome evento (es. Esame)"
            className="w-full px-3 py-1.5 text-base pixel-input"
          />
          <div className="flex gap-2">
            <input
              type="date"
              value={cdDate}
              onChange={(e) => setCdDate(e.target.value)}
              className="flex-1 min-w-0 px-3 py-1.5 text-base pixel-input"
            />
            <button
              type="submit"
              className="px-4 py-1.5 pixel-btn text-white text-sm font-bold shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              +
            </button>
          </div>
        </form>

        <div className="space-y-2.5 pt-2">
          {[...countdowns]
            .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
            .map((cd, index) => {
              const days = getDaysRemaining(cd.targetDate);
              return (
                <div
                  key={cd.id}
                  className={`p-3 border-2 flex items-center justify-between gap-2 ${
                    index === 0 && days >= 0
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-primary)]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-base break-words">{cd.title}</p>
                    <p className="text-xs opacity-80">{formatDateIT(cd.targetDate)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-1 pixel-box-sm text-xs font-bold bg-[var(--accent)] text-white">
                      {days > 0 ? `-${days} gg` : days === 0 ? 'OGGI!' : 'Passato'}
                    </span>
                    <button
                      onClick={() => onDeleteCountdown(cd.id)}
                      className="opacity-75 hover:opacity-100 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   SEZIONE 3: ANIMALE + NEGOZIO
============================================================================ */
function PetSectionWrapper({
  profile, localData, friends, petSubView, setPetSubView, selectedPetView, setSelectedPetView,
  onFeed, onPetMine, heartBursts, cuddleBubble, onBuyOrEquip, onBuyOrSelectBg, onNudge, petMood
}) {
  const isViewingMine = selectedPetView === 'mine';
  const activeFriend = !isViewingMine
    ? friends.find((f) => f.id === selectedPetView)
    : null;

  const currentSpeciesId = isViewingMine ? profile.pet_species : activeFriend?.pet_species;
  const species = PET_SPECIES.find((p) => p.id === currentSpeciesId) || PET_SPECIES[0];
  const petName = isViewingMine ? profile.pet_name : activeFriend?.pet_name;
  const hunger = isViewingMine ? (profile.hunger ?? 65) : (activeFriend?.hunger ?? 50);
  const isDead = isViewingMine ? Boolean(profile.is_dead) : Boolean(activeFriend?.is_dead);
  const equippedIds = isViewingMine
    ? (Array.isArray(profile.equipped_items) ? profile.equipped_items : [])
    : (Array.isArray(activeFriend?.equipped_items) ? activeFriend.equipped_items : []);
  const backgroundId = isViewingMine ? (profile.background || 'meadow') : (activeFriend?.background || 'meadow');

  const hungerBlocks = Math.round(hunger / 10);
  const cuddlesToday = localData.cuddlesDate === getTodayStr() ? (localData.cuddlesCount || 0) : 0;

  const leftBadge = !isViewingMine ? (
    <span className="px-2.5 py-1 pixel-box-sm bg-[var(--accent)] text-white text-xs font-bold inline-block">
      CLICCA PER NUDGE!
    </span>
  ) : !isDead ? (
    <span className="px-2.5 py-1 pixel-box-sm bg-red-700 text-white text-xs font-bold inline-block">
      TOCCA PER COCCOLARE ♥
    </span>
  ) : null;

  const rightBadge =
    isViewingMine && !isDead && cuddlesToday > 0 ? (
      <span className="px-2.5 py-1 pixel-box-sm bg-white text-red-700 text-xs font-bold inline-flex items-center gap-1">
        <Heart className="w-3.5 h-3.5 fill-red-600 text-red-600" />
        {cuddlesToday}
      </span>
    ) : null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <select
            value={selectedPetView}
            onChange={(e) => {
              setSelectedPetView(e.target.value);
              setPetSubView('habitat');
            }}
            className="px-3 py-1.5 pixel-input text-sm font-bold max-w-full"
          >
            <option value="mine">Il mio animale ({profile.pet_name})</option>
            {friends.length > 0 && (
              <optgroup label="Amici Collegati">
                {friends.map((friend) => (
                  <option key={friend.id} value={friend.id}>
                    {friend.pet_name} (di {friend.username})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {isViewingMine && (
          <button
            onClick={() => setPetSubView(petSubView === 'habitat' ? 'shop' : 'habitat')}
            className={`px-4 py-2 pixel-btn text-sm font-bold flex items-center gap-2 ${
              petSubView === 'shop'
                ? 'bg-[var(--accent)] text-white'
                : 'bg-amber-400 text-slate-950'
            }`}
          >
            {petSubView === 'shop' ? (
              <>
                <Sparkles className="w-4 h-4" />
                Torna all&apos;Animale
              </>
            ) : (
              <>
                <Coins className="w-4 h-4" />
                <span>Negozio</span>
              </>
            )}
          </button>
        )}
      </div>

      {petSubView === 'habitat' || !isViewingMine ? (
        <div className="p-4 sm:p-6 pixel-box bg-[var(--bg-card)] space-y-5">
          <div
            onClick={() => {
              if (isViewingMine) {
                onPetMine();
              } else if (activeFriend) {
                onNudge(activeFriend);
              }
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (isViewingMine) onPetMine();
                else if (activeFriend) onNudge(activeFriend);
              }
            }}
            className={`relative border-4 border-[var(--border-color)] select-none touch-manipulation transition-transform active:scale-[0.99] ${
              !isDead ? 'cursor-pointer hover:border-[var(--accent)]' : ''
            }`}
          >
            <PixelHabitat
              backgroundId={backgroundId}
              equippedIds={equippedIds}
              topLeftBadge={leftBadge}
              topRightBadge={rightBadge}
            >
              <div className="relative flex flex-col items-center">
                {isViewingMine && cuddleBubble && !isDead && (
                  <div className="mb-1.5 px-3 py-1 pixel-box-sm bg-white text-red-700 text-xs font-bold animate-bounce z-30">
                    {cuddleBubble}
                  </div>
                )}

                <PixelPetSprite
                  species={currentSpeciesId}
                  equippedIds={equippedIds}
                  mood={petMood}
                  isDead={isDead}
                  size={140}
                />

                <div className="mt-2 px-4 py-1.5 pixel-box-sm bg-white text-slate-950 text-center">
                  <span className="pixel-font text-xs block">{petName}</span>
                  <span className="text-xs font-bold text-slate-700">
                    {isDead
                      ? 'DECEDUTO PER FAME'
                      : `${species.name} • ${
                          isViewingMine
                            ? `Gen.${localData.generation || 1} • ${cuddlesToday} coccole oggi`
                            : activeFriend?.username
                        }`}
                  </span>
                </div>
              </div>
            </PixelHabitat>

            {isViewingMine && <PixelFloatingHearts hearts={heartBursts} />}
          </div>

          <div className="max-w-md mx-auto">
            <div className="flex justify-between text-sm font-bold mb-1">
              <span>SAZIETÀ</span>
              <span>{hunger}%</span>
            </div>
            <div className="grid grid-cols-10 gap-1 p-1.5 border-3 border-[var(--border-color)] bg-[var(--bg-primary)]">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-3.5 transition-colors"
                  style={{
                    backgroundColor:
                      idx < hungerBlocks
                        ? hunger <= 30
                          ? '#b91c1c'
                          : 'var(--accent)'
                        : 'rgba(148,163,184,0.28)',
                  }}
                />
              ))}
            </div>
          </div>

          {isViewingMine ? (
            isDead ? (
              <div className="p-4 border-4 border-red-700 bg-red-100 dark:bg-red-950 text-red-950 dark:text-red-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-sm">
                  <p className="font-bold text-base">
                    {profile.pet_name} è morto perché non aveva cibo!
                  </p>
                  <p>
                    Dagli <strong>1 Cibo</strong> per farlo rinascere da capo (perderà tutti gli accessori).
                  </p>
                </div>
                <button
                  onClick={onFeed}
                  disabled={(profile.food || 0) <= 0}
                  className="w-full sm:w-auto px-5 py-2.5 pixel-btn bg-red-700 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  <Utensils className="w-4 h-4" />
                  Fai Rinascere (-1 Cibo)
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 border-3 border-[var(--border-color)] bg-[var(--bg-primary)]">
                <div className="text-sm">
                  <p className="font-bold text-base">Cibo in dispensa: {profile.food || 0}</p>
                  <p className="text-[var(--text-secondary)]">
                    Ottieni cibo completando le task urgenti.
                  </p>
                </div>
                <button
                  onClick={onFeed}
                  disabled={(profile.food || 0) <= 0}
                  className="w-full sm:w-auto px-5 py-2.5 pixel-btn text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Utensils className="w-4 h-4" />
                  Nutri (-1 Cibo)
                </button>
              </div>
            )
          ) : (
            activeFriend && (
              <div className="p-4 border-3 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-base">Stato di {activeFriend.username}</span>
                  <span className="text-xs font-mono text-[var(--text-secondary)]">{activeFriend.friend_code}</span>
                </div>
                <button
                  onClick={() => onNudge(activeFriend)}
                  className="w-full py-2.5 pixel-btn text-white font-bold text-base flex items-center justify-center gap-2"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Bell className="w-4 h-4" />
                  Invia Nudge a {activeFriend.username}
                </button>
              </div>
            )
          )}
        </div>
      ) : (
        <div className="p-5 sm:p-6 pixel-box bg-[var(--bg-card)] space-y-6">
          <div className="flex items-center justify-between border-b-3 border-[var(--border-color)] pb-3">
            <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[var(--accent)]" />
              NEGOZIO ABBIGLIAMENTO & AMBIENTI
            </h2>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase text-[var(--text-secondary)] mb-2.5">
              Ambienti & Sfondi
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BACKGROUNDS.map((bg) => {
                const unlocked = localData.unlockedBackgrounds.includes(bg.id);
                const active = profile.background === bg.id;
                return (
                  <div
                    key={bg.id}
                    className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-base">{bg.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{bg.desc}</p>
                    </div>
                    <button
                      onClick={() => onBuyOrSelectBg(bg)}
                      className={`px-3 py-1.5 pixel-btn text-xs font-bold shrink-0 ${
                        active
                          ? 'bg-[var(--accent)] text-white'
                          : unlocked
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                      }`}
                    >
                      {active ? 'ATTIVO' : unlocked ? 'USA' : `${bg.price} Monete`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase text-[var(--text-secondary)] mb-2.5">
              Accessori & Giochi
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {SHOP_ITEMS.map((item) => {
                const owned = localData.ownedItems.includes(item.id);
                const equippedList = Array.isArray(profile.equipped_items) ? profile.equipped_items : [];
                const equipped = equippedList.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-col items-center text-center justify-between gap-2"
                  >
                    <PixelItemIcon itemId={item.id} size={40} />
                    <div>
                      <p className="font-bold text-sm leading-tight">{item.name}</p>
                      <span className="text-xs text-[var(--text-secondary)]">{item.category}</span>
                    </div>
                    <button
                      onClick={() => onBuyOrEquip(item)}
                      className={`w-full py-1 pixel-btn text-xs font-bold ${
                        equipped
                          ? 'bg-[var(--accent)] text-white'
                          : owned
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                      }`}
                    >
                      {equipped ? 'INDOSSATO' : owned ? 'USA' : `${item.price} Monete`}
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

/* ============================================================================
   SEZIONE 4: NOTIFICHE, VERIFICHE & TASK CONDIVISE
============================================================================ */
function NotificationsPage({
  verifications, nudges, sharedTasksFeed = [], localNotifications, myUserId, friends,
  notifPermission, onRequestNotifPermission, onDecideVerification, onRefresh
}) {
  const [filter, setFilter] = useState('all');

  const getUsername = (uid) => {
    if (uid === myUserId) return 'Tu';
    return friends.find((f) => f.id === uid)?.username || 'Amico';
  };

  const incomingVerifications = verifications.filter((v) => v.verifier_id === myUserId);
  const sentVerifications = verifications.filter((v) => v.sender_id === myUserId);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Banner permesso notifiche dispositivo */}
      <div className="p-4 pixel-box bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BellRing className="w-6 h-6 text-[var(--accent)] shrink-0" />
          <div className="min-w-0">
            <h3 className="font-bold text-base">Notifiche del Dispositivo</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {notifPermission === 'granted'
                ? 'Attive: riceverai avvisi di sistema per Nudge, task condivise e verifiche.'
                : notifPermission === 'denied'
                ? 'Bloccate dal browser: abilita le notifiche nelle impostazioni del sito.'
                : 'Attivale per ricevere i banner di notifica sul telefono o PC.'}
            </p>
          </div>
        </div>
        {notifPermission !== 'granted' && (
          <button
            onClick={onRequestNotifPermission}
            className="px-3.5 py-2 pixel-btn text-white text-xs font-bold shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Attiva Notifiche
          </button>
        )}
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-[var(--accent)]" />
            <h2 className="pixel-font text-sm sm:text-base">NOTIFICHE & VERIFICHE</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'Tutte' },
              { id: 'incoming', label: `Da Verificare (${incomingVerifications.filter((v) => v.status === 'pending').length})` },
              { id: 'shared', label: `Condivise (${sharedTasksFeed.length})` },
              { id: 'sent', label: `Inviate (${sentVerifications.length})` },
              { id: 'nudge', label: `Nudge (${nudges.length})` },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1 pixel-btn text-xs font-bold ${
                  filter === f.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button onClick={onRefresh} className="px-2.5 py-1 pixel-btn bg-[var(--bg-primary)] text-xs font-bold">
              Aggiorna
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {(filter === 'all' || filter === 'incoming') &&
            incomingVerifications.map((req) => (
              <div
                key={req.id}
                className="p-4 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold px-2 py-0.5 bg-amber-700 text-white">
                      RICHIESTA DI VERIFICA DA {getUsername(req.sender_id).toUpperCase()}
                    </span>
                    <p className="text-lg font-bold mt-1">{req.task_title}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Ricompensa: +{req.reward_amount} {req.reward_type === 'food' ? 'Cibo' : 'Monete'}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-bold border-2 text-white ${
                      req.status === 'approved'
                        ? 'border-emerald-900 bg-emerald-700'
                        : req.status === 'rejected'
                        ? 'border-red-900 bg-red-700'
                        : 'border-amber-900 bg-amber-700'
                    }`}
                  >
                    {req.status === 'approved'
                      ? 'APPROVATA'
                      : req.status === 'rejected'
                      ? 'RIFIUTATA'
                      : 'IN ATTESA'}
                  </span>
                </div>

                {req.proof_photo_url && (
                  <img
                    src={req.proof_photo_url}
                    alt="Prova amico"
                    className="max-h-52 border-2 border-[var(--border-color)] object-contain bg-black/5"
                  />
                )}
                {req.proof_note && (
                  <p className="text-sm p-2 border-2 border-[var(--border-color)] bg-[var(--bg-card)]">
                    Nota: &quot;{req.proof_note}&quot;
                  </p>
                )}

                {req.status === 'pending' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => onDecideVerification(req.id, true)}
                      className="px-4 py-1.5 pixel-btn bg-emerald-700 text-white text-sm font-bold flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" /> Approva Task
                    </button>
                    <button
                      onClick={() => onDecideVerification(req.id, false)}
                      className="px-4 py-1.5 pixel-btn bg-red-700 text-white text-sm font-bold flex items-center gap-1.5"
                    >
                      <Ban className="w-4 h-4" /> Rifiuta
                    </button>
                  </div>
                )}
              </div>
            ))}

          {(filter === 'all' || filter === 'shared') &&
            sharedTasksFeed.map((st) => {
              const isSentByMe = st.sender_id === myUserId;
              return (
                <div
                  key={st.id}
                  className="p-3.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="text-xs font-bold px-2 py-0.5 bg-fuchsia-800 text-white">
                      {isSentByMe
                        ? `TASK CONDIVISA CON @${getUsername(st.receiver_id).toUpperCase()}`
                        : `TASK RICEVUTA DA @${getUsername(st.sender_id).toUpperCase()}`}
                    </span>
                    <p className="font-bold text-base mt-1">{st.task_title}</p>
                  </div>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {formatDateIT(st.created_at?.slice(0, 10))}
                  </span>
                </div>
              );
            })}

          {(filter === 'all' || filter === 'sent') &&
            sentVerifications.map((req) => (
              <div
                key={req.id}
                className="p-3.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="text-xs font-bold text-[var(--accent)]">
                    INVIATA A {getUsername(req.verifier_id).toUpperCase()}
                  </span>
                  <p className="font-bold text-base">{req.task_title}</p>
                </div>
                <span className="px-2.5 py-1 text-xs font-bold border-2 border-[var(--border-color)]">
                  {req.status === 'approved'
                    ? 'APPROVATA (+Ricompensa)'
                    : req.status === 'rejected'
                    ? 'RIFIUTATA'
                    : 'IN ATTESA DI RISPOSTA'}
                </span>
              </div>
            ))}

          {(filter === 'all' || filter === 'nudge') &&
            nudges.map((n) => {
              const isSentByMe = n.sender_id === myUserId;
              const label = isSentByMe
                ? `📤 Hai mandato un nudge a ${getUsername(n.receiver_id)}`
                : `👋 ${n.message}`;
              return (
                <div
                  key={n.id}
                  className="p-3.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2"
                >
                  <span className="text-base font-bold">{label}</span>
                  <span className="text-xs text-[var(--text-secondary)] shrink-0">
                    {formatDateIT(n.created_at?.slice(0, 10))}{' '}
                    {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              );
            })}

          {(filter === 'all' || filter === 'nudge') &&
            localNotifications.map((n) => (
              <div
                key={n.id}
                className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2 text-sm"
              >
                <span>{n.text}</span>
                <span className="text-xs text-[var(--text-secondary)]">{n.time}</span>
              </div>
            ))}

          {incomingVerifications.length === 0 &&
            sentVerifications.length === 0 &&
            sharedTasksFeed.length === 0 &&
            nudges.length === 0 &&
            localNotifications.length === 0 && (
              <p className="text-center text-base text-[var(--text-secondary)] py-6">
                Nessuna notifica al momento.
              </p>
            )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   MODALI PROVA
============================================================================ */
function ProofSubmissionModal({ modalData, friends, onClose, onConfirm }) {
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [photoBlob, setPhotoBlob] = useState(null);
  const [note, setNote] = useState('');
  const [verifierFriendId, setVerifierFriendId] = useState('');
  const [loadingImg, setLoadingImg] = useState(false);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadingImg(true);
    const { dataUrl, blob } = await compressImageFile(file);
    setPhotoDataUrl(dataUrl);
    setPhotoBlob(blob);
    setLoadingImg(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="max-w-md w-full pixel-box bg-[var(--bg-card)] p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="pixel-font text-xs text-[var(--accent)]">PROVA COMPLETAMENTO</span>
            <h3 className="text-lg font-bold mt-1 break-words">{modalData.title}</h3>
          </div>
          <button onClick={onClose} className="p-1 pixel-btn bg-[var(--bg-primary)] shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-bold">1. Scatta o carica una foto prova</label>
          <label className="flex flex-col items-center justify-center p-4 border-3 border-dashed border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer hover:border-[var(--accent)]">
            {loadingImg ? (
              <span className="text-sm font-bold">Elaborazione immagine...</span>
            ) : photoDataUrl ? (
              <img src={photoDataUrl} alt="Anteprima prova" className="max-h-40 object-contain border-2 border-[var(--border-color)]" />
            ) : (
              <div className="text-center space-y-1">
                <Camera className="w-7 h-7 mx-auto text-[var(--accent)]" />
                <span className="text-sm font-bold block">Tocca per scattare / scegliere foto</span>
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        <div>
          <label className="block text-sm font-bold mb-1">2. Nota (opzionale)</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Es. Finito tutto!"
            className="w-full px-3 py-1.5 text-base pixel-input"
          />
        </div>

        <div className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] space-y-1.5">
          <label className="text-sm font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
            3. Fai verificare a un amico (opzionale)
          </label>
          <select
            value={verifierFriendId}
            onChange={(e) => setVerifierFriendId(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm pixel-input"
          >
            <option value="">Conferma subito senza verifica</option>
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                Invia a {f.username} ({f.pet_name})
              </option>
            ))}
          </select>
          {friends.length === 0 && (
            <p className="text-xs text-[var(--text-secondary)]">
              Collega un amico nel tuo Profilo usando il suo Codice Amico per inviargli le verifiche!
            </p>
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            onClick={onClose}
            className="flex-1 py-2 pixel-btn bg-[var(--bg-primary)] text-sm font-bold"
          >
            Annulla
          </button>
          <button
            onClick={() => onConfirm({ photoDataUrl, photoBlob, note: note.trim(), verifierFriendId })}
            className="flex-1 py-2 pixel-btn text-white text-sm font-bold"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {verifierFriendId ? 'Invia ad Amico' : 'Conferma Task'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProofViewerModal({ data, onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="max-w-md w-full pixel-box bg-[var(--bg-card)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="pixel-font text-xs text-[var(--accent)]">
              {data.pending ? `IN ATTESA DI ${data.verifierName?.toUpperCase()}` : 'PROVA SALVATA'}
            </span>
            <h3 className="text-lg font-bold mt-1 break-words">{data.title}</h3>
          </div>
          <button onClick={onClose} className="p-1 pixel-btn bg-[var(--bg-primary)] shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {data.photo ? (
          <img src={data.photo} alt="Prova" className="w-full max-h-72 object-contain border-3 border-[var(--border-color)] bg-black/5" />
        ) : (
          <div className="p-6 border-2 border-dashed border-[var(--border-color)] text-center text-sm text-[var(--text-secondary)]">
            <ImageIcon className="w-8 h-8 mx-auto mb-1 opacity-50" />
            Nessuna foto allegata.
          </div>
        )}

        {data.note && (
          <div className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] text-base">
            <strong>Nota:</strong> {data.note}
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full py-2 pixel-btn text-white font-bold text-sm"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          Chiudi
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   SEZIONE 5: PROFILO, TEMA, NOTIFICHE & AMICI REALI
============================================================================ */
function ProfileSection({
  profile, localData, friends, notifPermission, onRequestNotifPermission,
  onUpdateProfile, onChangeTheme, onChangeColor, onConnectFriendByCode, onSimulateHunger, onCopyCode, onLogout
}) {
  const [username, setUsername] = useState(profile.username);
  const [petName, setPetName] = useState(profile.pet_name);
  const [petSpecies, setPetSpecies] = useState(profile.pet_species);
  const [friendCodeInput, setFriendCodeInput] = useState('');

  useEffect(() => {
    setUsername(profile.username);
    setPetName(profile.pet_name);
    setPetSpecies(profile.pet_species);
  }, [profile.username, profile.pet_name, profile.pet_species]);

  const previewFriendCode = generateFriendCode(username, profile.friend_code);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    onUpdateProfile({ username, pet_name: petName, pet_species: petSpecies });
  };

  const handleConnectFriend = (e) => {
    e.preventDefault();
    if (!friendCodeInput.trim()) return;
    onConnectFriendByCode(friendCodeInput);
    setFriendCodeInput('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-6">
        <form onSubmit={handleSaveProfile} className="p-5 pixel-box bg-[var(--bg-card)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2">
              <User className="w-5 h-5 text-[var(--accent)]" />
              PROFILO & COMPAGNO
            </h2>
            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1 pixel-btn bg-red-700 text-white text-xs font-bold flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> Esci
            </button>
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Il tuo Nickname</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-1.5 text-base pixel-input"
            />
            {previewFriendCode !== profile.friend_code && (
              <p className="text-xs text-[var(--accent)] font-bold mt-1">
                Salvando, il tuo Codice Amico diventerà: {previewFriendCode}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Nome del tuo Animale</label>
            <input
              type="text"
              value={petName}
              onChange={(e) => setPetName(e.target.value)}
              className="w-full px-3 py-1.5 text-base pixel-input"
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-2">Specie Animale</label>
            <div className="grid grid-cols-3 gap-2">
              {PET_SPECIES.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPetSpecies(p.id)}
                  className={`p-2 border-2 flex flex-col items-center text-center ${
                    petSpecies === p.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold'
                      : 'border-[var(--border-color)]'
                  }`}
                >
                  <PixelPetSprite species={p.id} size={46} />
                  <span className="text-xs mt-1 leading-tight">{p.name}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 pixel-btn text-white font-bold text-base"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Salva Modifiche
          </button>

          <div className="pt-2 border-t-2 border-[var(--border-color)] space-y-2">
            <button
              type="button"
              onClick={onRequestNotifPermission}
              className="w-full py-2 pixel-btn bg-[var(--bg-primary)] text-[var(--text-primary)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <BellRing className="w-4 h-4 text-[var(--accent)]" />
              {notifPermission === 'granted'
                ? 'Notifiche App Attive ✓'
                : 'Attiva Notifiche sul Dispositivo'}
            </button>

            <button
              type="button"
              onClick={onSimulateHunger}
              className="w-full py-2 pixel-btn bg-amber-200 dark:bg-amber-950 text-amber-950 dark:text-amber-100 text-xs font-bold"
            >
              Simula passaggio del tempo (-35% Sazietà)
            </button>
          </div>
        </form>

        <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-4">
          <h3 className="pixel-font text-xs flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--accent)]" />
            TEMA E COLORI PRINCIPALI
          </h3>

          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'light', label: 'Chiaro' },
              { id: 'pastel', label: 'Pastello' },
              { id: 'dark', label: 'Scuro' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => onChangeTheme(t.id)}
                className={`py-2 px-3 pixel-btn text-sm font-bold ${
                  localData.theme === t.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {COLOR_PALETTES.map((c) => {
              const selected = localData.colorId === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => onChangeColor(c.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 pixel-btn text-sm font-bold ${
                    selected
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-primary)] text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 border-2 border-white shrink-0"
                    style={{ backgroundColor: c.accent }}
                  />
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="p-5 pixel-box bg-[var(--bg-card)] space-y-4 h-fit">
        <h2 className="pixel-font text-xs sm:text-sm flex items-center gap-2">
          <Users className="w-5 h-5 text-[var(--accent)]" />
          COLLEGA AMICI REALE
        </h2>

        <div className="p-3 border-2 border-[var(--border-color)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-xs text-[var(--text-secondary)] block">Condividi il tuo Codice Amico:</span>
            <strong className="pixel-font text-xs">{profile.friend_code}</strong>
          </div>
          <button
            onClick={onCopyCode}
            className="px-3 py-1.5 pixel-btn text-xs font-bold bg-[var(--accent)] text-white flex items-center gap-1 shrink-0"
          >
            <Copy className="w-3.5 h-3.5" /> Copia
          </button>
        </div>

        <form onSubmit={handleConnectFriend} className="flex gap-2">
          <input
            type="text"
            value={friendCodeInput}
            onChange={(e) => setFriendCodeInput(e.target.value)}
            placeholder="Incolla codice amico (es. MARCO-4821)"
            className="flex-1 min-w-0 px-3 py-1.5 text-base pixel-input uppercase"
          />
          <button
            type="submit"
            className="px-4 py-1.5 pixel-btn text-white text-sm font-bold shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Collega
          </button>
        </form>

        <div className="space-y-2 pt-2">
          <h4 className="text-xs font-bold uppercase text-[var(--text-secondary)]">
            Amici Collegati ({friends.length})
          </h4>
          {friends.length === 0 && (
            <p className="text-sm text-[var(--text-secondary)] italic">
              Nessun amico collegato ancora. Chiedi a un amico di registrarsi e condividetevi i codici!
            </p>
          )}
          {friends.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-2 p-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-primary)]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PixelPetSprite species={f.pet_species} size={36} isDead={f.is_dead} />
                <div className="min-w-0">
                  <p className="font-bold text-base truncate">{f.username}</p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {f.pet_name} • {f.is_dead ? 'Deceduto' : `Sazietà ${f.hunger}%`}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono text-[var(--text-secondary)] shrink-0">{f.friend_code}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   SCHERMATA DI ACCESSO / REGISTRAZIONE SUPABASE (SOLO ICONA ANIMALE)
============================================================================ */
function AuthAndSetupScreen({ onAuthSuccess, onProfileCreated }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [petName, setPetName] = useState('Nocciolina');
  const [petSpecies, setPetSpecies] = useState('guinea_pig');
  const [selColor, setSelColor] = useState('emerald');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!supabase) {
      setErrorMsg('Configurazione Supabase mancante nel file .env.');
      return;
    }

    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (!data?.session) {
          throw new Error('Sessione non ricevuta. Verifica che l’email sia stata confermata.');
        }
        onAuthSuccess(data.session);
      } else if (mode === 'signup') {
        const cleanUser = username.trim() || 'Esploratore';
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              username: cleanUser,
              pet_species: petSpecies,
              pet_name: petName.trim() || 'Nocciolina',
            },
          },
        });
        if (error) throw error;

        if (data?.user && data?.session) {
          const newProf = {
            id: data.user.id,
            username: cleanUser,
            friend_code: generateFriendCode(cleanUser),
            pet_species: petSpecies,
            pet_name: petName.trim() || 'Nocciolina',
            background: 'meadow',
            hunger: 65,
            is_dead: false,
            food: 2,
            coins: 50,
            equipped_items: ['plant'],
          };
          const { error: upsertErr } = await supabase
            .from('profiles')
            .upsert(newProf, { onConflict: 'id' });
          if (upsertErr) throw upsertErr;
          onProfileCreated(data.session, newProf, selColor);
        } else {
          setMode('login');
          setInfoMsg(
            'Account creato! Controlla l’email per confermare (oppure, se "Confirm email" è spento su Supabase, premi subito "Accedi al tuo Profilo").'
          );
        }
      } else if (mode === 'quick') {
        const cleanUser = username.trim() || 'Ospite';
        const { data, error } = await supabase.auth.signInAnonymously({
          options: {
            data: {
              username: cleanUser,
              pet_species: petSpecies,
              pet_name: petName.trim() || 'Nocciolina',
            },
          },
        });
        if (error) throw error;
        if (data?.user && data?.session) {
          const newProf = {
            id: data.user.id,
            username: cleanUser,
            friend_code: generateFriendCode(cleanUser),
            pet_species: petSpecies,
            pet_name: petName.trim() || 'Nocciolina',
            background: 'meadow',
            hunger: 65,
            is_dead: false,
            food: 2,
            coins: 50,
            equipped_items: ['plant'],
          };
          const { error: upsertErr } = await supabase
            .from('profiles')
            .upsert(newProf, { onConflict: 'id' });
          if (upsertErr) throw upsertErr;
          onProfileCreated(data.session, newProf, selColor);
        }
      }
    } catch (err) {
      const raw = err?.message || "Errore durante l'autenticazione.";
      if (raw.toLowerCase().includes('already registered')) {
        setMode('login');
        setErrorMsg('Questo account esiste già! Inserisci la password e premi "Accedi al tuo Profilo".');
      } else if (raw.toLowerCase().includes('invalid login credentials')) {
        setErrorMsg('Email o password non corretti.');
      } else if (raw.toLowerCase().includes('email not confirmed')) {
        setErrorMsg('Email non ancora confermata. Confermala dalla mail oppure disattiva "Confirm email" su Supabase.');
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100">
      <div className="max-w-lg w-full bg-white text-slate-900 pixel-box p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          {/* Solo icona dell'animale scelto (nessuna icona TaskPet affiancata) */}
          <div className="flex justify-center items-center">
            <PixelPetSprite species={petSpecies} size={80} mood="happy" />
          </div>
          <h1 className="pixel-font text-base sm:text-lg">TASKPET CLOUD</h1>
          <p className="text-sm text-slate-600">
            Accedi o crea il tuo profilo per sincronizzare il tuo animale e collegarti con gli amici.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 'login', label: 'Accedi' },
            { id: 'signup', label: 'Registrati' },
            { id: 'quick', label: 'Rapido' },
          ].map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => {
                setMode(tab.id);
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`py-2 pixel-btn text-xs font-bold ${
                mode === tab.id ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {infoMsg && (
          <div className="p-3 border-2 border-emerald-700 bg-emerald-50 text-emerald-900 text-xs font-bold">
            {infoMsg}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 border-2 border-red-700 bg-red-50 text-red-900 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleAuthSubmit} className="space-y-3">
          {mode !== 'quick' && (
            <>
              <div>
                <label className="text-xs font-bold flex items-center gap-1 mb-1">
                  <Mail className="w-3.5 h-3.5" /> Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@email.com"
                  className="w-full px-3 py-1.5 pixel-input text-base"
                />
              </div>
              <div>
                <label className="text-xs font-bold flex items-center gap-1 mb-1">
                  <Lock className="w-3.5 h-3.5" /> Password (min. 6 caratteri)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-1.5 pixel-input text-base"
                />
              </div>
            </>
          )}

          {mode !== 'login' && (
            <>
              <div>
                <label className="block text-xs font-bold mb-1">Il tuo Nickname</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Es. Giulia"
                  className="w-full px-3 py-1.5 pixel-input text-base"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Scegli il tuo Animale</label>
                <div className="grid grid-cols-3 gap-2">
                  {PET_SPECIES.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setPetSpecies(p.id)}
                      className={`p-2 border-2 flex flex-col items-center text-center ${
                        petSpecies === p.id ? 'border-emerald-700 bg-emerald-50 font-bold' : 'border-slate-300'
                      }`}
                    >
                      <PixelPetSprite species={p.id} size={42} />
                      <span className="text-xs mt-1">{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Nome dell&apos;animaletto</label>
                <input
                  type="text"
                  value={petName}
                  onChange={(e) => setPetName(e.target.value)}
                  className="w-full px-3 py-1.5 pixel-input text-base"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Colore Preferito</label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PALETTES.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => setSelColor(c.id)}
                      className={`px-2.5 py-1 pixel-btn text-xs font-bold flex items-center gap-1.5 ${
                        selColor === c.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'
                      }`}
                    >
                      <span className="w-3 h-3 border border-black" style={{ backgroundColor: c.accent }} />
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 pixel-btn bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="w-5 h-5" />
            {submitting
              ? 'Attendere...'
              : mode === 'login'
              ? 'Accedi al tuo Profilo'
              : 'Crea Profilo e Inizia!'}
          </button>
        </form>
      </div>
    </div>
  );
}
