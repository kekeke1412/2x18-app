export const PUBLIC_MEMBER_FIELDS = [
  'id',
  'uid',
  'fullName',
  'avatarUrl',
  'avatar',
  'role',
  'status',
  'mssv',
  'msv',
  'gender',
  'nickname',
  'stt',
  'registeredAt',
] as const;

export const PRIVATE_MEMBER_FIELDS = [
  'email',
  'mailSchool',
  'mailVnu',
  'phone',
  'phoneFamily',
  'cccd',
  'bank',
  'dob',
  'pob',
  'hometown',
  'permanentAddress',
  'currentAddress',
  'ethnicity',
  'bloodType',
  'joinedYouth',
  'joinedParty',
  'facebook',
  'reason',
  'registeredAt',
] as const;

export const IMMUTABLE_SELF_FIELDS = new Set([
  'role',
  'status',
  'id',
  'uid',
  'email',
  'stt',
  'registeredAt',
]);

const PUBLIC_SET = new Set<string>(PUBLIC_MEMBER_FIELDS);
const PRIVATE_SET = new Set<string>(PRIVATE_MEMBER_FIELDS);

export function pickPublicMemberFields(record: Record<string, any> = {}): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(record)) {
    if (PUBLIC_SET.has(key) && value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export function pickPrivateMemberFields(record: Record<string, any> = {}): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(record)) {
    if (PRIVATE_SET.has(key) && value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export function stripImmutableSelfFields(record: Record<string, any> = {}): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!IMMUTABLE_SELF_FIELDS.has(key) && value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Merges member records from legacy `2x18_members`, new `2x18_members_public`,
 * and `2x18_members_private` in a backward-compatible order:
 * legacy < public < private (so split writes always take precedence while
 * unmigrated legacy records still display completely).
 */
export function mergeMemberSources(
  legacyRecords: Record<string, any> | null | undefined,
  publicRecords: Record<string, any> | null | undefined,
  privateRecords: Record<string, any> | null | undefined
): any[] {
  const byId = new Map<string, Record<string, any>>();

  const absorb = (source: Record<string, any> | null | undefined, mode: 'legacy' | 'public' | 'private') => {
    if (!source || typeof source !== 'object') return;
    for (const [key, item] of Object.entries(source)) {
      if (!item || typeof item !== 'object') continue;
      const canonicalId = String(item.id || item.uid || key);
      if (!canonicalId) continue;
      const existing = byId.get(canonicalId) || {};
      if (mode === 'private') {
        // Private data only enriches an existing member record (or creates a base keyed by uid)
        byId.set(canonicalId, { ...existing, ...item, id: existing.id || canonicalId });
      } else {
        byId.set(canonicalId, { ...existing, ...item, id: item.id || existing.id || canonicalId });
      }
    }
  };

  absorb(legacyRecords, 'legacy');
  absorb(publicRecords, 'public');
  absorb(privateRecords, 'private');

  return [...byId.values()].filter(m => Boolean(m && (m.id || m.uid || m.fullName)));
}

/**
 * Reads user ID lists from both legacy Firebase arrays (`["u1", "u2"]` / `{"0": "u1"}`)
 * and new uid-keyed boolean maps (`{"u1": true, "u2": true}`).
 */
export function toIdList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return [...new Set(value.filter((v): v is string => typeof v === 'string' && v.length > 0))];
  }
  if (typeof value === 'object') {
    const ids: string[] = [];
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry === true) ids.push(key);
      else if (typeof entry === 'string' && entry.length > 0) ids.push(entry);
    }
    return [...new Set(ids)];
  }
  return [];
}

/**
 * Removes cached AI chat histories from localStorage.
 * If `keepUid` is provided, removes caches belonging to other users on shared devices.
 */
export function clearLocalAiChatCaches(storage?: Storage | null, keepUid?: string | null): void {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!target) return;
  try {
    const keepKey = keepUid ? `2x18_ai_chats_${keepUid}` : null;
    const toRemove: string[] = [];
    for (let i = 0; i < target.length; i++) {
      const key = target.key(i);
      if (key && key.startsWith('2x18_ai_chats_') && key !== keepKey) {
        toRemove.push(key);
      }
    }
    toRemove.forEach(key => target.removeItem(key));
  } catch {
    /* Storage may be unavailable or restricted. */
  }
}
