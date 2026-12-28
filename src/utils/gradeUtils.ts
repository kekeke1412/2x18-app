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

export const calcResult = (cc: unknown, gk: unknown, ck: unknown) => {
  const h10 = calculateHe10(clampScore(cc), clampScore(gk), clampScore(ck));
  if (h10 === null) return { he10: '—', chu: '—', he4: '—' };
  return { he10: h10.toFixed(1), chu: getLetterGrade(h10), he4: getHe4(h10).toFixed(1) };
};

/**
 * Helper to determine if an elective course counts toward its block's credit quota (LOG-09):
 * Failed courses (status === 'Đã học' with he4 < 1.0) do NOT consume elective quota so students
 * can still select replacement electives.
 */
export function isActiveElectiveSelection(sub: any, grade: Record<string, any> | undefined): boolean {
  const st = grade?.status;
  if (st === 'Đang học' || st === 'Được miễn' || st === 'Đạt') return true;
  if (st === 'Đã học') {
    if (sub?.excludeCPA) return true;
    const r = calcResult(grade?.cc, grade?.gk, grade?.ck);
    const he4 = parseFloat(r.he4);
    // Count if passing (he4 >= 1.0) or scores not entered yet; do NOT count F (he4 < 1.0)
    return Number.isNaN(he4) || he4 >= 1.0;
  }
  return false;
}

/**
 * Computes GPA/CPA statistics following VNU-Hanoi Decision 3626/QĐ-ĐHQGHN (Mục 0.1 & LOG-09):
 * - F grades (`he4 < 1.0`) ARE included in the CPA denominator (`totalCredits`) with 0.0 grade points
 *   until retaken with a passing grade.
 * - F grades are NOT counted in `earnedCredits` (`credits`), `done`, or elective quota limits.
 * - Earned credits per elective block are capped at `electiveLimits[group]`.
 */
export function calcGpaStats(grades: Record<string, any> = {}) {
  let totalPoints = 0, totalPoints10 = 0, totalCredits = 0, earnedCredits = 0;
  let learning = 0, done = 0;
  const semGPA: Record<string, { pts: number; pts10: number; cr: number }> = {};
  const failed: any[] = [];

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
      const r = calcResult(g.cc, g.gk, g.ck);
      const he4 = parseFloat(r.he4);
      const he10 = parseFloat(r.he10);
      if (Number.isNaN(he4)) {
        // Marked completed without numeric scores yet
        done++;
        return;
      }

      // Mục 0.1: Both passing and F grades count in CPA & semester GPA denominator
      totalPoints += he4 * sub.credits;
      if (!Number.isNaN(he10)) totalPoints10 += he10 * sub.credits;
      totalCredits += sub.credits;
      const semKey = String(g.semester || '').trim();
      if (semKey) {
        if (!semGPA[semKey]) semGPA[semKey] = { pts: 0, pts10: 0, cr: 0 };
        semGPA[semKey].pts += he4 * sub.credits;
        if (!Number.isNaN(he10)) semGPA[semKey].pts10 += he10 * sub.credits;
        semGPA[semKey].cr += sub.credits;
      }

      if (he4 >= 1.0) {
        done++;
        addEarnedCredits(sub);
      } else {
        failed.push({ ...sub, he10: r.he10, chu: r.chu, he4: r.he4, semester: g.semester });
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
    learning,
    done,
    semGPA: semGPAFmt,
    semGPA10: semGPA10Fmt,
    failed,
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
    const r = sub.excludeCPA ? { he10: '—', chu: '—', he4: '—' } : calcResult(g.cc, g.gk, g.ck);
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
