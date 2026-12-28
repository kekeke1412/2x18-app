/**
 * Stable term-ID vocabulary progress helpers (LOG-04).
 * Backward compatible with legacy numeric-index keys in `2x18_user_vocab`.
 */

export function getTermKey(term: any, index: number): string {
  if (term && typeof term === 'object' && term.id && String(term.id).trim()) {
    return String(term.id).trim();
  }
  return String(index);
}

/**
 * Resolves a term's mastery level (0..6):
 * 1. Prefer stable `term.id` key.
 * 2. Fallback to legacy numeric array index key when `term.id` hasn't been written yet.
 */
export function getTermLevel(progressMap: Record<string, any> | any[] | null | undefined, term: any, index: number): number {
  if (!progressMap || typeof progressMap !== 'object') return 0;
  const idKey = term?.id ? String(term.id) : null;
  if (idKey && Object.prototype.hasOwnProperty.call(progressMap, idKey)) {
    const val = Number((progressMap as Record<string, any>)[idKey]);
    return Number.isFinite(val) ? val : 0;
  }
  const idxKey = String(index);
  if (Object.prototype.hasOwnProperty.call(progressMap, idxKey)) {
    const val = Number((progressMap as Record<string, any>)[idxKey]);
    return Number.isFinite(val) ? val : 0;
  }
  return 0;
}

export function isTermMastered(progressMap: Record<string, any> | any[] | null | undefined, term: any, index: number): boolean {
  return getTermLevel(progressMap, term, index) >= 6;
}

export function countSetMastered(terms: any[], progressMap: Record<string, any> | any[] | null | undefined): number {
  if (!progressMap || typeof progressMap !== 'object') return 0;
  if (Array.isArray(terms) && terms.length > 0) {
    return terms.reduce((count, term, idx) => count + (isTermMastered(progressMap, term, idx) ? 1 : 0), 0);
  }
  // Fallback if terms list is unavailable: ignore internal `_` metadata keys
  return Object.entries(progressMap).filter(([k, lv]) => !k.startsWith('_') && Number(lv) >= 6).length;
}

export function computeUserVocabLevels(
  userSetMap: Record<string, any> | null | undefined,
  vocabSetsMap?: Record<string, any> | null
): Record<number, number> {
  const lvCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  if (!userSetMap || typeof userSetMap !== 'object') return lvCounts;

  for (const [setId, setProg] of Object.entries(userSetMap)) {
    if (!setProg || typeof setProg !== 'object') continue;
    const rawTerms = vocabSetsMap?.[setId]?.terms;
    const terms = Array.isArray(rawTerms)
      ? rawTerms.filter(Boolean)
      : rawTerms && typeof rawTerms === 'object'
        ? Object.values(rawTerms).filter(Boolean)
        : [];

    if (terms.length > 0) {
      terms.forEach((term, idx) => {
        const lv = Math.min(6, Math.max(0, Math.round(getTermLevel(setProg, term, idx))));
        if (lv >= 1 && lv <= 6) lvCounts[lv] += 1;
      });
    } else if (Array.isArray(setProg)) {
      setProg.forEach((lv) => {
        const n = Number(lv);
        if (lvCounts[n] !== undefined) lvCounts[n] += 1;
      });
    } else {
      for (const [k, lv] of Object.entries(setProg)) {
        if (k.startsWith('_')) continue;
        const n = Number(lv);
        if (lvCounts[n] !== undefined) lvCounts[n] += 1;
      }
    }
  }
  return lvCounts;
}
