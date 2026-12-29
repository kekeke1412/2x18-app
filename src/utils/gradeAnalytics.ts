/**
 * Advanced Academic & Grade Analytics Engine for 2X18 (VNU-Hanoi Decision 3626/QĐ-ĐHQGHN).
 * Pure functions only — 100% unit-testable, zero Firebase side effects.
 */
import { subjectDatabase, electiveLimits, getHe4 } from '../data';
import {
  calcGpaStats,
  getBestCompletedAttempt,
  getLetterGrade,
  isActiveElectiveSelection,
  clampScore,
} from './gradeUtils';

export const REQUIRED_CREDITS = 133;
export const RETAKE_DEMOTION_THRESHOLD_PCT = 5; // Điều 33 QĐ 3626/QĐ-ĐHQGHN (> 5% tổng TC toàn khóa)

export const ELECTIVE_GROUP_LABELS: Record<string, string> = {
  linh_vuc: 'Theo lĩnh vực',
  khoi_nganh_tc: 'Khối ngành (TC)',
  nhom_nganh_tc: 'Nhóm ngành (TC)',
  nganh_tc: 'Ngành (TC)',
  khoa_luan: 'Khóa luận / Thay thế',
};

export interface StandingResult {
  rawRank: 'Xuất sắc' | 'Giỏi' | 'Khá' | 'Trung bình' | 'Yếu / Cảnh báo' | 'Chưa xếp loại';
  finalRank: 'Xuất sắc' | 'Giỏi' | 'Khá' | 'Trung bình' | 'Yếu / Cảnh báo' | 'Chưa xếp loại';
  demotedByRetake: boolean;
  retakeCredits: number;
  retakePct: number;
  retakeStatus: 'safe' | 'warning' | 'exceeded';
  nextTarget: { label: string; threshold: number; gap: number } | null;
}

const RANK_ORDER: StandingResult['rawRank'][] = [
  'Xuất sắc',
  'Giỏi',
  'Khá',
  'Trung bình',
  'Yếu / Cảnh báo',
];

export function computeGraduationStanding(cpa4: number | string, retakeCredits = 0): StandingResult {
  const num = typeof cpa4 === 'number' ? cpa4 : parseFloat(cpa4);
  const retakePct = Number(((retakeCredits / REQUIRED_CREDITS) * 100).toFixed(2));
  const retakeStatus: StandingResult['retakeStatus'] =
    retakePct > RETAKE_DEMOTION_THRESHOLD_PCT ? 'exceeded' : retakePct >= 3 ? 'warning' : 'safe';

  if (!Number.isFinite(num) || num <= 0) {
    return {
      rawRank: 'Chưa xếp loại',
      finalRank: 'Chưa xếp loại',
      demotedByRetake: false,
      retakeCredits,
      retakePct,
      retakeStatus,
      nextTarget: { label: 'Trung bình', threshold: 2.0, gap: 2.0 },
    };
  }

  let rawRank: StandingResult['rawRank'] = 'Yếu / Cảnh báo';
  if (num >= 3.6) rawRank = 'Xuất sắc';
  else if (num >= 3.2) rawRank = 'Giỏi';
  else if (num >= 2.5) rawRank = 'Khá';
  else if (num >= 2.0) rawRank = 'Trung bình';

  // Điều 33 QĐ 3626/QĐ-ĐHQGHN: chỉ hạ 1 bậc đối với hạng Xuất sắc và Giỏi khi khối lượng học lại > 5%
  const demotedByRetake =
    retakePct > RETAKE_DEMOTION_THRESHOLD_PCT && (rawRank === 'Xuất sắc' || rawRank === 'Giỏi');
  const finalRank = demotedByRetake
    ? RANK_ORDER[Math.min(RANK_ORDER.length - 1, RANK_ORDER.indexOf(rawRank) + 1)]
    : rawRank;

  let nextTarget: StandingResult['nextTarget'] = null;
  if (num < 2.0) nextTarget = { label: 'Trung bình (2.00)', threshold: 2.0, gap: Number((2.0 - num).toFixed(2)) };
  else if (num < 2.5) nextTarget = { label: 'Khá (2.50)', threshold: 2.5, gap: Number((2.5 - num).toFixed(2)) };
  else if (num < 3.2) nextTarget = { label: 'Giỏi (3.20)', threshold: 3.2, gap: Number((3.2 - num).toFixed(2)) };
  else if (num < 3.6) nextTarget = { label: 'Xuất sắc (3.60)', threshold: 3.6, gap: Number((3.6 - num).toFixed(2)) };

  return {
    rawRank,
    finalRank,
    demotedByRetake,
    retakeCredits,
    retakePct,
    retakeStatus,
    nextTarget,
  };
}

export interface TargetGpaPlan {
  targetCpa: number;
  requiredGpa: number;
  feasible: boolean;
  alreadyMet: boolean;
}

export function calcTargetGpaNeeded(
  rawPoints4: number,
  rawCredits: number,
  plannedCredits: number,
  targetCpa: number
): TargetGpaPlan {
  const nextCr = Math.max(0, Number(plannedCredits) || 0);
  if (nextCr <= 0) {
    const cur = rawCredits > 0 ? rawPoints4 / rawCredits : 0;
    return { targetCpa, requiredGpa: cur >= targetCpa ? 0 : Infinity, feasible: cur >= targetCpa, alreadyMet: cur >= targetCpa };
  }
  const needed = (targetCpa * (rawCredits + nextCr) - rawPoints4) / nextCr;
  const rounded = Number((Math.round((needed + Number.EPSILON) * 100) / 100).toFixed(2));
  return {
    targetCpa,
    requiredGpa: Math.max(0, rounded),
    feasible: rounded <= 4.0,
    alreadyMet: rounded <= 0,
  };
}

export interface DegreeAuditElective {
  group: string;
  label: string;
  required: number;
  earned: number;
  learning: number;
  missing: number;
  complete: boolean;
}

export interface DegreeAuditConditionCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  status: string;
  passed: boolean;
}

export interface DegreeAuditBlock {
  type: string;
  earned: number;
  learning: number;
  required: number;
}

export interface DegreeAuditResult {
  totalEarned: number;
  totalRequired: number;
  remainingCredits: number;
  retakeCredits: number;
  retakePct: number;
  electives: DegreeAuditElective[];
  conditions: DegreeAuditConditionCourse[];
  blocks: DegreeAuditBlock[];
  allConditionsMet: boolean;
}

export function computeDegreeAudit(grades: Record<string, any> = {}): DegreeAuditResult {
  const stats = calcGpaStats(grades);
  const electiveMap: Record<string, { earned: number; learning: number }> = {};
  Object.keys(electiveLimits).forEach(k => {
    electiveMap[k] = { earned: 0, learning: 0 };
  });

  const conditions: DegreeAuditConditionCourse[] = [];
  const blockMap: Record<string, { earned: number; learning: number; mandatoryTotal: number; electiveGroup?: string }> = {};

  subjectDatabase.forEach(sub => {
    const g = grades?.[sub.id] || {};
    const st = g.status || 'Chưa học';

    if (sub.excludeCPA) {
      const passed = st === 'Đạt' || st === 'Đã học' || st === 'Được miễn';
      conditions.push({
        id: sub.id,
        code: sub.code,
        name: sub.name,
        credits: sub.credits,
        status: st,
        passed,
      });
      return;
    }

    if (!blockMap[sub.type]) {
      blockMap[sub.type] = { earned: 0, learning: 0, mandatoryTotal: 0, electiveGroup: sub.electiveGroup };
    }
    if (!sub.electiveGroup) {
      blockMap[sub.type].mandatoryTotal += sub.credits;
    }

    const best = getBestCompletedAttempt(g);
    const isPassed = st === 'Được miễn' || Boolean(best && best.he4 >= 1.0);
    const isLearning = st === 'Đang học' || (isActiveElectiveSelection(sub, g) && !isPassed && st !== 'Chưa học');

    if (sub.electiveGroup && electiveMap[sub.electiveGroup]) {
      if (isPassed) electiveMap[sub.electiveGroup].earned += sub.credits;
      else if (isLearning) electiveMap[sub.electiveGroup].learning += sub.credits;
    }

    if (isPassed) blockMap[sub.type].earned += sub.credits;
    else if (isLearning) blockMap[sub.type].learning += sub.credits;
  });

  const electives: DegreeAuditElective[] = Object.entries(electiveLimits).map(([group, required]) => {
    const rawEarned = electiveMap[group]?.earned || 0;
    const earned = Math.min(required, rawEarned);
    const learning = Math.min(Math.max(0, required - earned), electiveMap[group]?.learning || 0);
    const missing = Math.max(0, required - earned);
    return {
      group,
      label: ELECTIVE_GROUP_LABELS[group] || group,
      required,
      earned,
      learning,
      missing,
      complete: missing === 0,
    };
  });

  const blocks: DegreeAuditBlock[] = Object.entries(blockMap).map(([type, info]) => {
    const required = info.electiveGroup
      ? electiveLimits[info.electiveGroup as keyof typeof electiveLimits] || info.mandatoryTotal
      : info.mandatoryTotal;
    return {
      type,
      earned: Math.min(required, info.earned),
      learning: info.learning,
      required,
    };
  });

  return {
    totalEarned: stats.credits,
    totalRequired: REQUIRED_CREDITS,
    remainingCredits: Math.max(0, REQUIRED_CREDITS - stats.credits),
    retakeCredits: stats.retakeCredits,
    retakePct: Number(((stats.retakeCredits / REQUIRED_CREDITS) * 100).toFixed(2)),
    electives,
    conditions,
    blocks,
    allConditionsMet: conditions.every(c => c.passed),
  };
}

export interface ImprovementRoiItem {
  id: string;
  code: string;
  name: string;
  credits: number;
  currentHe4: number;
  currentHe10: number;
  currentLetter: string;
  targetHe4: number;
  deltaCpa: number;
  deltaPerCredit: number;
}

export function computeImprovementROI(
  grades: Record<string, any> = {},
  targetHe4 = 4.0,
  limit = 5
): ImprovementRoiItem[] {
  const stats = calcGpaStats(grades);
  if (stats.rawCredits <= 0) return [];

  const items: ImprovementRoiItem[] = [];
  subjectDatabase.forEach(sub => {
    if (sub.excludeCPA) return;
    const g = grades?.[sub.id];
    const best = getBestCompletedAttempt(g);
    if (!best) return;
    if (best.he4 >= targetHe4) return;
    const deltaCpa = ((targetHe4 - best.he4) * sub.credits) / stats.rawCredits;
    items.push({
      id: sub.id,
      code: sub.code,
      name: sub.name,
      credits: sub.credits,
      currentHe4: best.he4,
      currentHe10: best.he10,
      currentLetter: best.r.chu,
      targetHe4,
      deltaCpa: Number(deltaCpa.toFixed(3)),
      deltaPerCredit: Number((deltaCpa / Math.max(1, sub.credits)).toFixed(4)),
    });
  });

  return items
    .sort((a, b) => (b.deltaCpa !== a.deltaCpa ? b.deltaCpa - a.deltaCpa : a.currentHe4 - b.currentHe4))
    .slice(0, limit);
}

const LETTER_BUCKETS = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F'] as const;

export interface GradeDistributionBucket {
  letter: string;
  count: number;
  credits: number;
  pctSubjects: number;
}

export interface GradeDistributionResult {
  buckets: GradeDistributionBucket[];
  totalGradedSubjects: number;
  aPlusCount: number;
  semStdDev: number;
  semDeltaLast: number | null;
  bestSem: { sem: string; gpa: number } | null;
  worstSem: { sem: string; gpa: number } | null;
}

export function computeGradeDistribution(grades: Record<string, any> = {}): GradeDistributionResult {
  const counts: Record<string, { count: number; credits: number }> = {};
  LETTER_BUCKETS.forEach(l => {
    counts[l] = { count: 0, credits: 0 };
  });

  let totalGradedSubjects = 0;
  subjectDatabase.forEach(sub => {
    if (sub.excludeCPA) return;
    const best = getBestCompletedAttempt(grades?.[sub.id]);
    if (!best) return;
    const letter = best.r.chu;
    if (counts[letter]) {
      counts[letter].count += 1;
      counts[letter].credits += sub.credits;
      totalGradedSubjects += 1;
    }
  });

  const buckets: GradeDistributionBucket[] = LETTER_BUCKETS.map(letter => ({
    letter,
    count: counts[letter].count,
    credits: counts[letter].credits,
    pctSubjects: totalGradedSubjects > 0 ? Math.round((counts[letter].count / totalGradedSubjects) * 100) : 0,
  }));

  const stats = calcGpaStats(grades);
  const semList = Object.entries(stats.semGPA)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([sem, val]) => ({ sem, gpa: parseFloat(val) }))
    .filter(x => !Number.isNaN(x.gpa));

  let semStdDev = 0;
  let semDeltaLast: number | null = null;
  let bestSem: { sem: string; gpa: number } | null = null;
  let worstSem: { sem: string; gpa: number } | null = null;

  if (semList.length > 0) {
    const mean = semList.reduce((s, x) => s + x.gpa, 0) / semList.length;
    const variance = semList.reduce((s, x) => s + (x.gpa - mean) ** 2, 0) / semList.length;
    semStdDev = Number(Math.sqrt(variance).toFixed(2));
    bestSem = semList.reduce((a, b) => (b.gpa > a.gpa ? b : a));
    worstSem = semList.reduce((a, b) => (b.gpa < a.gpa ? b : a));
    if (semList.length >= 2) {
      semDeltaLast = Number((semList[semList.length - 1].gpa - semList[semList.length - 2].gpa).toFixed(2));
    }
  }

  return {
    buckets,
    totalGradedSubjects,
    aPlusCount: counts['A+'].count,
    semStdDev,
    semDeltaLast,
    bestSem,
    worstSem,
  };
}

export interface WhatIfResult {
  currentCpa4: string;
  currentCpa10: string;
  projectedCpa4: string;
  projectedCpa10: string;
  delta4: number;
  delta10: number;
  standingBefore: StandingResult;
  standingAfter: StandingResult;
}

/**
 * Simulates CPA impact without mutating original grades.
 * `overrides` maps subjectId -> target 10-point score (0..10).
 */
export function simulateWhatIf(
  grades: Record<string, any> = {},
  overrides: Record<string, number | string> = {}
): WhatIfResult {
  const before = calcGpaStats(grades);
  const simulated: Record<string, any> = structuredClone(grades || {});

  Object.entries(overrides).forEach(([subId, rawVal]) => {
    const h10 = clampScore(rawVal);
    if (Number.isNaN(h10)) return;
    const existing = simulated[subId] || {};
    const rounded = parseFloat(h10.toFixed(1));
    const best = getBestCompletedAttempt(existing);
    if (best) {
      // Simulate grade improvement / retake while preserving original record
      const retakes = Array.isArray(existing.retakes) ? [...existing.retakes] : [];
      retakes.push({ status: 'Đã học', semester: existing.semester || '', he10: String(rounded) });
      simulated[subId] = { ...existing, retakes };
    } else {
      // Simulate currently-learning or upcoming subject
      simulated[subId] = { ...existing, status: 'Đã học', he10: String(rounded) };
    }
  });

  const after = calcGpaStats(simulated);
  const b4 = parseFloat(before.cpa) || 0;
  const a4 = parseFloat(after.cpa) || 0;
  const b10 = parseFloat(before.cpa10) || 0;
  const a10 = parseFloat(after.cpa10) || 0;

  return {
    currentCpa4: before.cpa,
    currentCpa10: before.cpa10,
    projectedCpa4: after.cpa,
    projectedCpa10: after.cpa10,
    delta4: Number((a4 - b4).toFixed(2)),
    delta10: Number((a10 - b10).toFixed(2)),
    standingBefore: computeGraduationStanding(before.cpa, before.retakeCredits),
    standingAfter: computeGraduationStanding(after.cpa, after.retakeCredits),
  };
}

export interface ParsedTranscriptRow {
  subjectId: string;
  code: string;
  name: string;
  credits: number;
  he10: string;
  chu: string;
  he4: string;
  semester?: string;
  status: string;
  previousHe10: string;
  isChanged: boolean;
}

/**
 * Parses pasted OneVNU / portal text or CSV rows into matched `subjectDatabase` updates.
 */
export function parseOneVnuTranscriptText(
  rawText: string,
  existingGrades: Record<string, any> = {},
  defaultSemester = ''
): ParsedTranscriptRow[] {
  if (!rawText || typeof rawText !== 'string') return [];
  const subjectByCode = new Map(subjectDatabase.map(s => [s.code.toUpperCase(), s]));
  const matched = new Map<string, ParsedTranscriptRow>();

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Match known VNU/HUS course code (e.g. PHY1050, FLF1107, HUS1022, VNU1001, THL1057)
    const codeMatch = line.match(/\b([A-Z]{2,4}\d{4})\b/i);
    if (!codeMatch) continue;
    const code = codeMatch[1].toUpperCase();
    const sub = subjectByCode.get(code);
    if (!sub) continue;

    const afterCode = line.slice((codeMatch.index || 0) + code.length);
    // Extract numeric tokens (decimal scores 0.0-10.0)
    const nums = [...afterCode.matchAll(/(?:^|[\s,;|:/])(\d{1,2}(?:[.,]\d{1,2})?)(?=$|[\s,;|])/g)]
      .map(m => parseFloat(m[1].replace(',', '.')))
      .filter(n => Number.isFinite(n) && n >= 0 && n <= 10);

    // Prefer a score with decimal or the most plausible 10-point grade (skip exact credit count if followed by a 10-point score)
    let score: number | null = null;
    if (nums.length === 1) {
      score = nums[0];
    } else if (nums.length >= 2) {
      // Often line has: [credits, he10, he4] or [cc, gk, ck, he10, he4]
      const decimalScores = nums.filter(n => !Number.isInteger(n) || n === 10 || n >= 4);
      const nonCredit = nums.filter((n, idx) => !(idx === 0 && n === sub.credits));
      const candidates = nonCredit.length ? nonCredit : decimalScores;
      // Pick first plausible 10-point score (typically > 4.0 or if followed by a <=4.0 scale-4 score)
      score = candidates.find(n => n > 4.0) ?? candidates[0] ?? null;
    }

    if (score === null && !sub.excludeCPA) continue;

    const semMatch = line.match(/(?:kỳ|hk|sem(?:ester)?)\s*([1-9])/i);
    const semester = semMatch?.[1] || defaultSemester || existingGrades?.[sub.id]?.semester || '';
    const rounded = score !== null ? parseFloat(score.toFixed(1)) : null;
    const he10Str = rounded !== null ? rounded.toFixed(2) : '—';
    const prevBest = getBestCompletedAttempt(existingGrades?.[sub.id]);
    const previousHe10 = prevBest ? prevBest.r.he10 : '—';

    matched.set(sub.id, {
      subjectId: sub.id,
      code: sub.code,
      name: sub.name,
      credits: sub.credits,
      he10: he10Str,
      chu: rounded !== null ? getLetterGrade(rounded) : 'Đạt',
      he4: rounded !== null ? getHe4(rounded).toFixed(1) : '—',
      semester: semester ? String(semester) : undefined,
      status: sub.excludeCPA ? 'Đạt' : 'Đã học',
      previousHe10,
      isChanged: previousHe10 !== he10Str,
    });
  }

  return [...matched.values()];
}

export interface SubjectDifficultyItem {
  id: string;
  code: string;
  name: string;
  credits: number;
  type: string;
  completedCount: number;
  learningCount: number;
  avgHe4: number;
  avgHe10: number;
  aRate: number; // % đạt A hoặc A+
  failRate: number; // % bị F (trượt ở lần đầu hoặc hiện tại)
  mentors: Array<{ id: string; fullName: string; he10: string }>;
  struggling: Array<{ id: string; fullName: string; he10: string; letter: string }>;
}

/**
 * Computes per-subject cohort statistics (average GPA, A-rate, fail-rate, mentors vs struggling).
 */
export function computeSubjectDifficultyMatrix(
  allGrades: Record<string, Record<string, any>> = {},
  members: Array<{ id: string; fullName?: string; status?: string }> = []
): SubjectDifficultyItem[] {
  const active = members.filter(m => !m.status || m.status === 'active');
  const results: SubjectDifficultyItem[] = [];

  subjectDatabase.forEach(sub => {
    if (sub.excludeCPA) return;
    let sum4 = 0;
    let sum10 = 0;
    let completedCount = 0;
    let learningCount = 0;
    let aCount = 0;
    let failCount = 0;
    const mentors: SubjectDifficultyItem['mentors'] = [];
    const struggling: SubjectDifficultyItem['struggling'] = [];

    active.forEach(m => {
      const g = allGrades?.[m.id]?.[sub.id];
      if (!g) return;
      if (g.status === 'Đang học') learningCount += 1;
      const best = getBestCompletedAttempt(g);
      if (!best) return;
      completedCount += 1;
      sum4 += best.he4;
      sum10 += best.he10;
      if (best.he4 >= 3.7) {
        aCount += 1;
        mentors.push({ id: m.id, fullName: m.fullName || 'Thành viên', he10: best.r.he10 });
      }
      if (best.he4 < 1.0) {
        failCount += 1;
        struggling.push({
          id: m.id,
          fullName: m.fullName || 'Thành viên',
          he10: best.r.he10,
          letter: best.r.chu,
        });
      } else if (best.he10 < 5.5) {
        struggling.push({
          id: m.id,
          fullName: m.fullName || 'Thành viên',
          he10: best.r.he10,
          letter: best.r.chu,
        });
      }
    });

    if (completedCount === 0 && learningCount === 0) return;

    results.push({
      id: sub.id,
      code: sub.code,
      name: sub.name,
      credits: sub.credits,
      type: sub.type,
      completedCount,
      learningCount,
      avgHe4: completedCount > 0 ? Number((sum4 / completedCount).toFixed(2)) : 0,
      avgHe10: completedCount > 0 ? Number((sum10 / completedCount).toFixed(2)) : 0,
      aRate: completedCount > 0 ? Math.round((aCount / completedCount) * 100) : 0,
      failRate: completedCount > 0 ? Math.round((failCount / completedCount) * 100) : 0,
      mentors: mentors.sort((a, b) => parseFloat(b.he10) - parseFloat(a.he10)),
      struggling: struggling.sort((a, b) => parseFloat(a.he10) - parseFloat(b.he10)),
    });
  });

  return results;
}

export interface GroupDistributionStats {
  brackets: Array<{ label: string; range: string; count: number; color: string }>;
  totalWithGrades: number;
  q1: number;
  median: number;
  q3: number;
  focusPercentile: number | null; // e.g., 85 means higher than or equal to 85% of group (Top 15%)
  sharpDrops: Array<{ id: string; fullName: string; prevSem: string; currSem: string; delta: number }>;
  mostImproved: { id: string; fullName: string; prevSem: string; currSem: string; delta: number } | null;
}

function quantile(sortedAsc: number[], p: number): number {
  if (!sortedAsc.length) return 0;
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return Number(sortedAsc[lo].toFixed(2));
  return Number((sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo)).toFixed(2));
}

export function computeGroupDistributionAndPercentiles(
  allGrades: Record<string, Record<string, any>> = {},
  members: Array<{ id: string; fullName?: string; status?: string }> = [],
  focusMemberId?: string | null
): GroupDistributionStats {
  const active = members.filter(m => !m.status || m.status === 'active');
  const graded: Array<{ id: string; fullName: string; cpa: number; cpa10: number }> = [];
  const sharpDrops: GroupDistributionStats['sharpDrops'] = [];
  let mostImproved: GroupDistributionStats['mostImproved'] = null;

  let bExc = 0, bGood = 0, bFair = 0, bLow = 0;

  active.forEach(m => {
    const stats = calcGpaStats(allGrades?.[m.id] || {});
    const cpa = parseFloat(stats.cpa);
    const cpa10 = parseFloat(stats.cpa10);
    if (!Number.isNaN(cpa) && cpa > 0) {
      graded.push({ id: m.id, fullName: m.fullName || 'Thành viên', cpa, cpa10: Number.isNaN(cpa10) ? 0 : cpa10 });
      if (cpa >= 3.6) bExc++;
      else if (cpa >= 3.2) bGood++;
      else if (cpa >= 2.5) bFair++;
      else bLow++;
    }

    const sems = Object.entries(stats.semGPA)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([sem, v]) => ({ sem, val: parseFloat(v) }))
      .filter(s => !Number.isNaN(s.val));
    if (sems.length >= 2) {
      const prev = sems[sems.length - 2];
      const curr = sems[sems.length - 1];
      const delta = Number((curr.val - prev.val).toFixed(2));
      if (delta <= -0.4) {
        sharpDrops.push({ id: m.id, fullName: m.fullName || 'Thành viên', prevSem: prev.sem, currSem: curr.sem, delta });
      }
      if (delta > 0 && (!mostImproved || delta > mostImproved.delta)) {
        mostImproved = { id: m.id, fullName: m.fullName || 'Thành viên', prevSem: prev.sem, currSem: curr.sem, delta };
      }
    }
  });

  const sortedCpa = graded.map(g => g.cpa).sort((a, b) => a - b);
  let focusPercentile: number | null = null;
  if (focusMemberId && graded.length > 0) {
    const me = graded.find(g => g.id === focusMemberId);
    if (me) {
      const leq = graded.filter(g => g.cpa < me.cpa || (g.cpa === me.cpa && g.cpa10 <= me.cpa10)).length;
      focusPercentile = Math.round((leq / graded.length) * 100);
    }
  }

  return {
    brackets: [
      { label: 'Xuất sắc', range: '≥ 3.60', count: bExc, color: '#34A853' },
      { label: 'Giỏi', range: '3.20–3.59', count: bGood, color: '#4285F4' },
      { label: 'Khá', range: '2.50–3.19', count: bFair, color: '#FBBC05' },
      { label: 'Cần kèm', range: '< 2.50', count: bLow, color: '#EA4335' },
    ],
    totalWithGrades: graded.length,
    q1: quantile(sortedCpa, 0.25),
    median: quantile(sortedCpa, 0.5),
    q3: quantile(sortedCpa, 0.75),
    focusPercentile,
    sharpDrops: sharpDrops.sort((a, b) => a.delta - b.delta),
    mostImproved,
  };
}
