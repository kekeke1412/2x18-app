import { useMemo } from 'react';
import { calcGpaStats } from './gradeUtils';

export const DEFAULT_SEM_NAMES: Record<number | string, string> = {
  1: 'HKI 2025–26', 2: 'HKII 2025–26', 3: 'HK Hè 26',
  4: 'HKI 2026–27', 5: 'HKII 2026–27', 6: 'HKI 2027–28',
  7: 'HKII 2027–28', 8: 'HKI 2028–29',
};

export function useSemesterNames(semesterLabels: Record<string, string>, updateSemesterLabel: (k: string, v: string) => void) {
  const names = useMemo(() => ({ ...DEFAULT_SEM_NAMES, ...semesterLabels }), [semesterLabels]);
  const updateName = (sem: string | number, val: string) => updateSemesterLabel(String(sem), val);
  return [names, updateName] as const;
}

export function computeCPA(grades: Record<string, any> = {}) {
  const stats = calcGpaStats(grades);
  return {
    cpa: stats.cpa,
    cpa10: stats.cpa10,
    credits: stats.credits,
    learning: stats.learning,
    done: stats.done,
    failed: stats.failed,
    semGPA: stats.semGPA,
    semGPA10: stats.semGPA10,
    rawPoints10: stats.rawPoints10,
    rawCredits: stats.rawCredits,
  };
}

export interface GroupSemesterGpaPoint {
  sem: string;
  avg4: string;
  avg10: string;
  memberCount: number;
}

export function computeGroupSemesterGPA(
  allGrades: Record<string, Record<string, any>> = {},
  members: Array<{ id: string }> = []
): GroupSemesterGpaPoint[] {
  const buckets: Record<string, { sum4: number; sum10: number; count: number }> = {};

  members.forEach(m => {
    const stats = calcGpaStats(allGrades?.[m.id] || {});
    Object.entries(stats.semGPA).forEach(([sem, v4]) => {
      const n4 = parseFloat(v4);
      const n10 = parseFloat(stats.semGPA10?.[sem] || '');
      if (Number.isNaN(n4)) return;
      if (!buckets[sem]) buckets[sem] = { sum4: 0, sum10: 0, count: 0 };
      buckets[sem].sum4 += n4;
      if (!Number.isNaN(n10)) buckets[sem].sum10 += n10;
      buckets[sem].count += 1;
    });
  });

  const fmt2 = (num: number) => (Math.round((num + Number.EPSILON) * 100) / 100).toFixed(2);

  return Object.entries(buckets)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([sem, b]) => ({
      sem,
      avg4: fmt2(b.sum4 / b.count),
      avg10: fmt2(b.sum10 / b.count),
      memberCount: b.count,
    }));
}

export const cpaColor = (v: string | number) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  if (Number.isNaN(n)) return 'text-gray-400';
  if (n >= 3.6) return 'text-green-400';
  if (n >= 3.2) return 'text-blue-400';
  if (n >= 2.5) return 'text-yellow-400';
  return 'text-red-400';
};
