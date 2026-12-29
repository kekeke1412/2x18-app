import { subjectDatabase, calculateHe10, getHe4, electiveLimits } from '../data';

const STRICT_SCORE_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export const clampScore = (val: unknown): number => {
  if (val === '' || val === null || val === undefined) return NaN;
  let num: number;
  if (typeof val === 'number') {
    num = val;
  } else {
    const str = String(val).trim();
    if (!STRICT_SCORE_RE.test(str)) return NaN;
    num = Number(str);
  }
  if (!Number.isFinite(num) || num < 0 || num > 10) return NaN;
  return num;
};

export const getLetterGrade = (he10: number | null) => {
  if (he10 === null) return '—';
  if (he10 >= 9.0) return 'A+';
  if (he10 >= 8.5) return 'A';
  if (he10 >= 8.0) return 'B+';
  if (he10 >= 7.0) return 'B';
  if (he10 >= 6.5) return 'C+';
  if (he10 >= 5.5) return 'C';
  if (he10 >= 5.0) return 'D+';
  if (he10 >= 4.0) return 'D';
  return 'F';
};

export const WEIGHT_PRESETS: Array<{ label: string; value: [number, number, number] }> = [
  { label: '20-20-60', value: [0.2, 0.2, 0.6] },
  { label: '10-30-60', value: [0.1, 0.3, 0.6] },
  { label: '10-20-70', value: [0.1, 0.2, 0.7] },
  { label: '20-30-50', value: [0.2, 0.3, 0.5] },
  { label: '30-20-50', value: [0.3, 0.2, 0.5] },
  { label: '0-40-60',  value: [0.0, 0.4, 0.6] },
];

export function normalizeWeights(raw: unknown): [number, number, number] {
  if (Array.isArray(raw) && raw.length === 3) {
    const nums = raw.map(Number);
    const sum = nums[0] + nums[1] + nums[2];
    if (nums.every(n => Number.isFinite(n) && n >= 0) && Math.abs(sum - 1) < 0.01) {
      return [nums[0], nums[1], nums[2]];
    }
  }
  return [0.2, 0.2, 0.6];
}

export const calcResult = (
  cc: unknown,
  gk: unknown,
  ck: unknown,
  directHe10?: unknown,
  weights?: unknown
) => {
  const direct = clampScore(directHe10);
  let h10: number | null = null;
  if (!Number.isNaN(direct)) {
    h10 = parseFloat(direct.toFixed(1));
  } else {
    const [wCc, wGk, wCk] = normalizeWeights(weights);
    const nCc = wCc === 0 ? 0 : clampScore(cc);
    const nGk = wGk === 0 ? 0 : clampScore(gk);
    const nCk = wCk === 0 ? 0 : clampScore(ck);
    if (!Number.isNaN(nCc) && !Number.isNaN(nGk) && !Number.isNaN(nCk)) {
      if (wCc === 0.2 && wGk === 0.2 && wCk === 0.6) {
        h10 = calculateHe10(nCc, nGk, nCk);
      } else {
        h10 = parseFloat((nCc * wCc + nGk * wGk + nCk * wCk).toFixed(1));
      }
    }
  }
  if (h10 === null) return { he10: '—', chu: '—', he4: '—' };
  return { he10: h10.toFixed(2), chu: getLetterGrade(h10), he4: getHe4(h10).toFixed(1) };
};

export const calcGradeResult = (grade: Record<string, any> | undefined) => {
  if (!grade) return { he10: '—', chu: '—', he4: '—' };
  return calcResult(grade.cc, grade.gk, grade.ck, grade.he10, grade.weights);
};

export interface RetakeAttempt {
  semester?: string;
  status?: string;
  he10?: number | string;
  cc?: number | string;
  gk?: number | string;
  ck?: number | string;
}

export function normalizeRetakes(raw: unknown): RetakeAttempt[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is RetakeAttempt => Boolean(item && typeof item === 'object'));
  }
  if (raw && typeof raw === 'object') {
    return Object.keys(raw as Record<string, unknown>)
      .sort((a, b) => Number(a) - Number(b))
      .map(k => (raw as Record<string, unknown>)[k])
      .filter((item): item is RetakeAttempt => Boolean(item && typeof item === 'object'));
  }
  return [];
}

export interface GradedAttempt {
  he4: number;
  he10: number;
  r: { he10: string; chu: string; he4: string };
  semester: string;
  isRetake: boolean;
}

export function getBestCompletedAttempt(grade: Record<string, any> | undefined): GradedAttempt | null {
  if (!grade) return null;
  const attempts: GradedAttempt[] = [];

  if (grade.status === 'Đã học') {
    const r = calcGradeResult(grade);
    const he4 = parseFloat(r.he4);
    const he10 = parseFloat(r.he10);
    if (!Number.isNaN(he4)) {
      attempts.push({
        he4,
        he10: Number.isNaN(he10) ? 0 : he10,
        r,
        semester: String(grade.semester || '').trim(),
        isRetake: false,
      });
    }
  }

  for (const rt of normalizeRetakes(grade.retakes)) {
    if (rt.status !== 'Đã học') continue;
    const r = calcGradeResult(rt);
    const he4 = parseFloat(r.he4);
    const he10 = parseFloat(r.he10);
    if (!Number.isNaN(he4)) {
      attempts.push({
        he4,
        he10: Number.isNaN(he10) ? 0 : he10,
        r,
        semester: String(rt.semester || '').trim(),
        isRetake: true,
      });
    }
  }

  if (!attempts.length) return null;
  return attempts.reduce((best, cur) => {
    if (cur.he4 !== best.he4) return cur.he4 > best.he4 ? cur : best;
    return cur.he10 > best.he10 ? cur : best;
  });
}

/**
 * Helper to determine if an elective course counts toward its block's credit quota (LOG-09):
 * Failed courses (status === 'Đã học' with he4 < 1.0 and no active/passing retake) do NOT consume
 * elective quota so students can still select replacement electives.
 */
export function isActiveElectiveSelection(sub: any, grade: Record<string, any> | undefined): boolean {
  const st = grade?.status;
  if (st === 'Đang học' || st === 'Được miễn' || st === 'Đạt') return true;
  if (st === 'Đã học') {
    if (sub?.excludeCPA) return true;
    const retakes = normalizeRetakes(grade?.retakes);
    if (retakes.some(rt => rt.status === 'Đang học')) return true;
    const best = getBestCompletedAttempt(grade);
    if (!best) return true;
    return best.he4 >= 1.0;
  }
  return false;
}

/**
 * Computes GPA/CPA statistics following VNU-Hanoi Decision 3626/QĐ-ĐHQGHN (Mục 0.1 & LOG-09):
 * - Original semester GPA preserves the original attempt (including F) in its semester.
 * - Each completed retake attempt counts in its own retake semester's GPA.
 * - Cumulative CPA uses the HIGHEST grade across original + all completed retakes (counted ONCE).
 * - F grades (`best.he4 < 1.0`) ARE included in CPA denominator until retaken with a passing grade,
 *   and are NOT counted in `earnedCredits`, `done`, or elective quota limits.
 * - Earned credits per elective block are capped at `electiveLimits[group]`.
 */
export function calcGpaStats(grades: Record<string, any> = {}) {
  let totalPoints = 0, totalPoints10 = 0, totalCredits = 0, earnedCredits = 0, retakeCredits = 0;
  let learning = 0, done = 0;
  const semGPA: Record<string, { pts: number; pts10: number; cr: number }> = {};
  const failed: any[] = [];
  const retakeEntries: any[] = [];

  const addToSemester = (semKey: string, he4: number, he10: number, credits: number) => {
    if (!semKey) return;
    if (!semGPA[semKey]) semGPA[semKey] = { pts: 0, pts10: 0, cr: 0 };
    semGPA[semKey].pts += he4 * credits;
    if (!Number.isNaN(he10)) semGPA[semKey].pts10 += he10 * credits;
    semGPA[semKey].cr += credits;
  };

  // 1. Count active (non-failed) credits per elective group
  const groupCredits: Record<string, number> = {};
  subjectDatabase.forEach(sub => {
    if (sub.electiveGroup) {
      const g = grades?.[sub.id];
      if (isActiveElectiveSelection(sub, g)) {
        groupCredits[sub.electiveGroup] = (groupCredits[sub.electiveGroup] || 0) + sub.credits;
      }
    }
  });

  // Track earned credits already counted per elective group to enforce electiveLimits cap
  const earnedGroupCredits: Record<string, number> = {};
  const addEarnedCredits = (sub: any) => {
    if (!sub.electiveGroup) {
      earnedCredits += sub.credits;
      return;
    }
    const limit = electiveLimits[sub.electiveGroup as keyof typeof electiveLimits] ?? Infinity;
    const used = earnedGroupCredits[sub.electiveGroup] || 0;
    const room = Math.max(0, limit - used);
    const added = Math.min(sub.credits, room);
    earnedGroupCredits[sub.electiveGroup] = used + added;
    earnedCredits += added;
  };

  subjectDatabase.forEach(sub => {
    const g = grades?.[sub.id] || {};
    let st = g.status || 'Chưa học';

    const limit = sub.electiveGroup ? electiveLimits[sub.electiveGroup as keyof typeof electiveLimits] : 0;
    const currentCr = sub.electiveGroup ? (groupCredits[sub.electiveGroup] || 0) : 0;
    const isActive = isActiveElectiveSelection(sub, g);

    if (sub.electiveGroup && currentCr >= limit && !isActive && st !== 'Đã học') {
      st = 'Không học';
    }

    if (st === 'Đang học') learning++;

    if (st === 'Được miễn') {
      done++;
      if (!sub.excludeCPA) addEarnedCredits(sub);
      return;
    }

    if (st === 'Đạt') {
      done++;
      return;
    }

    if (st === 'Đã học') {
      if (sub.excludeCPA) {
        done++;
        return;
      }
      const r = calcGradeResult(g);
      const origHe4 = parseFloat(r.he4);
      const origHe10 = parseFloat(r.he10);
      if (Number.isNaN(origHe4)) {
        // Marked completed without numeric scores yet
        done++;
        return;
      }

      const origSemKey = String(g.semester || '').trim();
      addToSemester(origSemKey, origHe4, origHe10, sub.credits);

      const retakes = normalizeRetakes(g.retakes);
      const completedAttempts: GradedAttempt[] = [
        { he4: origHe4, he10: Number.isNaN(origHe10) ? 0 : origHe10, r, semester: origSemKey, isRetake: false },
      ];

      retakes.forEach(rt => {
        if (rt.status === 'Đang học') {
          learning++;
          return;
        }
        if (rt.status !== 'Đã học') return;
        const rtRes = calcGradeResult(rt);
        const rtHe4 = parseFloat(rtRes.he4);
        const rtHe10 = parseFloat(rtRes.he10);
        if (Number.isNaN(rtHe4)) return;
        const rtSemKey = String(rt.semester || '').trim();
        addToSemester(rtSemKey, rtHe4, rtHe10, sub.credits);
        completedAttempts.push({
          he4: rtHe4,
          he10: Number.isNaN(rtHe10) ? 0 : rtHe10,
          r: rtRes,
          semester: rtSemKey,
          isRetake: true,
        });
      });

      // VNU-Hanoi 3626: cumulative CPA uses the highest attempt across original + retakes (counted once)
      const best = completedAttempts.reduce((acc, cur) => {
        if (cur.he4 !== acc.he4) return cur.he4 > acc.he4 ? cur : acc;
        return cur.he10 > acc.he10 ? cur : acc;
      });

      totalPoints += best.he4 * sub.credits;
      totalPoints10 += best.he10 * sub.credits;
      totalCredits += sub.credits;

      if (best.he4 >= 1.0) {
        done++;
        addEarnedCredits(sub);
      } else {
        failed.push({ ...sub, he10: best.r.he10, chu: best.r.chu, he4: best.r.he4, semester: best.semester });
      }

      if (origHe4 < 1.0 || retakes.length > 0) {
        retakeCredits += sub.credits;
      }

      if (origHe4 < 1.0) {
        retakeEntries.push({
          ...sub,
          original: { semester: origSemKey, he10: r.he10, chu: r.chu, he4: r.he4 },
          retakes,
          best: { he10: best.r.he10, chu: best.r.chu, he4: best.r.he4, semester: best.semester },
          passed: best.he4 >= 1.0,
        });
      }
    }
  });

  const fmt2 = (num: number) => (Math.round((num + Number.EPSILON) * 100) / 100).toFixed(2);
  const cpa = totalCredits ? fmt2(totalPoints / totalCredits) : '—';
  const cpa10 = totalCredits ? fmt2(totalPoints10 / totalCredits) : '—';
  const semGPAFmt: Record<string, string> = {};
  const semGPA10Fmt: Record<string, string> = {};
  Object.entries(semGPA)
    .sort(([a], [b]) => Number(a) - Number(b))
    .forEach(([k, v]) => {
      if (v.cr > 0) {
        semGPAFmt[k] = fmt2(v.pts / v.cr);
        semGPA10Fmt[k] = fmt2(v.pts10 / v.cr);
      }
    });
  return {
    cpa,
    cpa10,
    credits: earnedCredits,
    retakeCredits,
    learning,
    done,
    semGPA: semGPAFmt,
    semGPA10: semGPA10Fmt,
    failed,
    retakeEntries,
    rawPoints: totalPoints,
    rawPoints10: totalPoints10,
    rawCredits: totalCredits,
  };
}

export function exportGradesToCSV(profile: any, grades: Record<string, any> = {}) {
  const headers = ['STT', 'Mã môn', 'Tên môn', 'Số TC', 'Loại', 'Học kỳ', 'Trạng thái', 'CC', 'GK', 'CK', 'Hệ 10', 'Chữ', 'Hệ 4'];
  const rows = subjectDatabase.map((sub, i) => {
    const g = grades?.[sub.id] || {};
    let st = g.status || 'Chưa học';
    if (sub.excludeCPA && st === 'Đã học') st = 'Đạt';
    const r = sub.excludeCPA ? { he10: '—', chu: '—', he4: '—' } : calcGradeResult(g);
    return [i + 1, sub.code, sub.name, sub.credits, sub.type,
    g.semester ? `Kỳ ${g.semester}` : '—', st,
    g.cc !== undefined && g.cc !== null && g.cc !== '' ? g.cc : '—',
    g.gk !== undefined && g.gk !== null && g.gk !== '' ? g.gk : '—',
    g.ck !== undefined && g.ck !== null && g.ck !== '' ? g.ck : '—',
    r.he10, r.chu, r.he4];
  });
  const csv = [headers, ...rows].map(r => r.map(c => {
    let text = String(c ?? '');
    if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  }).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `BangDiem_${profile?.fullName || 'SinhVien'}.csv` });
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}
