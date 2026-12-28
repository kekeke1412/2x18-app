export const toDisplay = (iso?: string | null): string => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  if (!y || !m || !d) return String(iso);
  return `${d}/${m}/${y}`;
};

export const localDateStr = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Normalizes `H:MM` or `HH:MM` into zero-padded `HH:MM`, or returns null if invalid.
 */
export const normalizeTimeStr = (time?: string | null): string | null => {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time).trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

/**
 * Validates that endTime > startTime when both are provided (LOG-16).
 */
export const isValidTimeRange = (startTime?: string | null, endTime?: string | null): boolean => {
  if (!startTime || !endTime) return true;
  const s = normalizeTimeStr(startTime);
  const e = normalizeTimeStr(endTime);
  if (!s || !e) return false;
  return e > s;
};

/**
 * Computes local calendar day difference between `deadline` and `refDate` (LOG-21).
 * - Rejects impossible calendar dates (e.g. '2026-02-31') -> 999.
 * - Preserves timezone offsets (`Z` / `±HH:MM`) on ISO datetime strings by converting to local date.
 */
export const daysDiffLocal = (deadline?: string | null, refDate: Date = new Date()): number => {
  if (!deadline) return 999;
  const raw = String(deadline).trim();
  if (!raw) return 999;

  // Validate YYYY-MM-DD prefix calendar validity (prevents JS Date rollover like Feb 31 -> Mar 3)
  const datePrefix = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(raw);
  if (datePrefix) {
    const y = Number(datePrefix[1]);
    const m = Number(datePrefix[2]);
    const d = Number(datePrefix[3]);
    const check = new Date(y, m - 1, d);
    if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) {
      return 999;
    }
  }

  let target: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    target = new Date(y, m - 1, d);
  } else {
    target = new Date(raw);
  }
  if (Number.isNaN(target.getTime())) return 999;

  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  return Math.round((targetDay.getTime() - today.getTime()) / 86400000);
};

export const safeExternalUrl = (
  value?: string | null,
  options: { allowBareDomain?: boolean } = {}
): string | null => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^(javascript|data|vbscript|file):/i.test(raw)) return null;
  const candidate = options.allowBareDomain && !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(raw)
    ? `https://${raw.replace(/^\/+/, '')}`
    : raw;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
};

export const isImeComposing = (event: any): boolean =>
  Boolean(event?.nativeEvent?.isComposing || event?.isComposing || event?.keyCode === 229);

export const roleLabel = (role?: string) => {
  if (role === 'super_admin') return { text: 'Super Admin', cls: 'bg-purple-500/20 text-purple-300 border border-purple-500/30' };
  if (role === 'core') return { text: 'Core Team', cls: 'bg-blue-500/20 text-blue-300 border border-blue-500/30' };
  return { text: 'Thành viên', cls: 'bg-gray-700/40 text-gray-400 border border-gray-700' };
};

export const getInitials = (name = ''): string =>
  String(name || '').split(' ').filter(Boolean).map(w => w[0]).slice(-2).join('').toUpperCase() || '??';
