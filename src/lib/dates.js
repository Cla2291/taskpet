export const WEEKDAYS_MON = ['LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB', 'DOM'];
export const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export const REPEAT_OPTIONS = [
  { id: 'none', label: 'Non ripetere' },
  { id: 'daily', label: 'Ogni giorno' },
  { id: 'weekly', label: 'Una volta a settimana' },
  { id: 'specific_days', label: 'Giorni specifici (Lun-Dom)' },
  { id: 'monthly', label: 'Una volta al mese' },
  { id: 'yearly', label: "Una volta all'anno" },
];

export const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getWeekKey = (dateObj = new Date()) => {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const formatDateIT = (isoStr) => {
  if (!isoStr || !isoStr.includes('-')) return isoStr || '';
  const [y, m, d] = isoStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const getMonDayIndex = (dateObj) => (dateObj.getDay() + 6) % 7;

export const parseLocalDate = (isoStr) => {
  const [y, m, d] = isoStr.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const matchesRecurrence = (task, targetIso) => {
  const startIso = task?.scheduled_date;
  if (!startIso) return false;
  if (startIso === targetIso) return true;
  if (!task.repeat_type || task.repeat_type === 'none') return false;
  if (targetIso < startIso) return false;

  const start = parseLocalDate(startIso);
  const target = parseLocalDate(targetIso);

  switch (task.repeat_type) {
    case 'daily':
      return true;
    case 'weekly':
      return getMonDayIndex(start) === getMonDayIndex(target);
    case 'specific_days':
      return Array.isArray(task.repeat_days) && task.repeat_days.includes(getMonDayIndex(target));
    case 'monthly':
      return start.getDate() === target.getDate();
    case 'yearly':
      return start.getDate() === target.getDate() && start.getMonth() === target.getMonth();
    default:
      return false;
  }
};

export const getRepeatSummary = (repeatType, repeatDays = []) => {
  if (!repeatType || repeatType === 'none') return null;
  if (repeatType === 'specific_days' && repeatDays?.length) {
    return repeatDays.map((i) => WEEKDAY_LABELS[i]).join(', ');
  }
  return REPEAT_OPTIONS.find((r) => r.id === repeatType)?.label || null;
};

export const getPeriodKey = (task, todayIso = getTodayStr(), weekKey = getWeekKey()) => {
  if (task.scope === 'week_urgent' || task.scope === 'week_generic') {
    if (task.repeat_type && task.repeat_type !== 'none') return weekKey;
    return getWeekKey(parseLocalDate(task.scheduled_date));
  }
  if (task.repeat_type && task.repeat_type !== 'none') return todayIso;
  return task.scheduled_date;
};

export const computeEffectiveHunger = (profile) => {
  if (!profile) return 65;
  if (profile.is_dead) return 0;
  const base = Number(profile.hunger ?? 65);
  if (!profile.last_fed_at) return base;
  const hours = Math.max(0, (Date.now() - new Date(profile.last_fed_at).getTime()) / 3600000);
  const days = Math.floor(hours / 24);
  if (days <= 0) return base;
  const decayed = base - days * 15;
  return profile.hardcore_mode ? Math.max(0, decayed) : Math.max(10, decayed);
};
