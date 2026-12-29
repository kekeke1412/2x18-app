import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { subjectDatabase } from '../src/data';
import { calcResult, calcGradeResult, calcGpaStats } from '../src/utils/gradeUtils';
import {
  computeGraduationStanding,
  calcTargetGpaNeeded,
  computeDegreeAudit,
  computeImprovementROI,
  computeGradeDistribution,
  simulateWhatIf,
  parseOneVnuTranscriptText,
  computeSubjectDifficultyMatrix,
  computeGroupDistributionAndPercentiles,
  REQUIRED_CREDITS,
} from '../src/utils/gradeAnalytics';
import { buildTasksIcsContent } from '../src/utils/taskIcs';
import { computeAutoBadges } from '../src/pages/Gamification';
import { GradeAnalyticsPanel } from '../src/components/profile/GradeAnalyticsPanel';
import { SemesterSelector } from '../src/components/dashboard/SemesterSelector';
import { SubjectDifficultyCard } from '../src/components/dashboard/SubjectDifficultyCard';
import { GroupDistributionCard } from '../src/components/dashboard/GroupDistributionCard';

afterEach(() => cleanup());

const mandatorySubs = subjectDatabase.filter(s => !s.excludeCPA && !s.electiveGroup);
const conditionSubs = subjectDatabase.filter(s => s.excludeCPA);
const electiveLinhVuc = subjectDatabase.filter(s => s.electiveGroup === 'linh_vuc');

describe('Phase 1 — Personal Grade Analytics & Custom Weights (QĐ 3626/QĐ-ĐHQGHN)', () => {
  it('computeGraduationStanding applies VNU-Hanoi 5% retake demotion strictly to Xuất sắc & Giỏi', () => {
    // 6 TC = 4.51% -> warning, NOT demoted
    const safeXs = computeGraduationStanding(3.75, 6);
    expect(safeXs.rawRank).toBe('Xuất sắc');
    expect(safeXs.finalRank).toBe('Xuất sắc');
    expect(safeXs.demotedByRetake).toBe(false);
    expect(safeXs.retakeStatus).toBe('warning');

    // 7 TC = 5.26% > 5% -> Xuất sắc demoted to Giỏi
    const demotedXs = computeGraduationStanding(3.75, 7);
    expect(demotedXs.rawRank).toBe('Xuất sắc');
    expect(demotedXs.finalRank).toBe('Giỏi');
    expect(demotedXs.demotedByRetake).toBe(true);
    expect(demotedXs.retakeStatus).toBe('exceeded');

    // 7 TC -> Giỏi demoted to Khá
    const demotedGioi = computeGraduationStanding(3.3, 7);
    expect(demotedGioi.rawRank).toBe('Giỏi');
    expect(demotedGioi.finalRank).toBe('Khá');
    expect(demotedGioi.demotedByRetake).toBe(true);

    // 7 TC -> Khá is NOT demoted under Điều 33
    const notDemotedKha = computeGraduationStanding(2.9, 7);
    expect(notDemotedKha.rawRank).toBe('Khá');
    expect(notDemotedKha.finalRank).toBe('Khá');
    expect(notDemotedKha.demotedByRetake).toBe(false);
  });

  it('calcTargetGpaNeeded computes exact required GPA, infeasibility, and already-met targets', () => {
    // Currently 3.00 across 20 TC (60 pts); 20 TC planned; target 3.50 -> needs (3.5*40 - 60)/20 = 4.00
    const exact = calcTargetGpaNeeded(60, 20, 20, 3.5);
    expect(exact.requiredGpa).toBe(4.0);
    expect(exact.feasible).toBe(true);
    expect(exact.alreadyMet).toBe(false);

    // Target 3.60 -> needs (3.6*40 - 60)/20 = 4.20 -> infeasible
    const infeasible = calcTargetGpaNeeded(60, 20, 20, 3.6);
    expect(infeasible.requiredGpa).toBe(4.2);
    expect(infeasible.feasible).toBe(false);

    // Already above target: 3.90 across 20 TC (78 pts), target 3.20 with 5 TC -> (3.2*25 - 78)/5 = 0.40
    // Or 3.90 across 60 TC (234 pts), target 3.20 with 10 TC -> (3.2*70 - 234)/10 = -1.0 -> alreadyMet
    const met = calcTargetGpaNeeded(234, 60, 10, 3.2);
    expect(met.alreadyMet).toBe(true);
    expect(met.requiredGpa).toBe(0);
    expect(met.feasible).toBe(true);
  });

  it('calcResult and calcGradeResult respect custom CC/GK/CK weight presets', () => {
    // CC=10, GK=8, CK=7:
    // default 20/20/60 -> 2.0 + 1.6 + 4.2 = 7.80
    expect(calcResult(10, 8, 7)?.he10).toBe('7.80');
    // 10/30/60 -> 1.0 + 2.4 + 4.2 = 7.60
    expect(calcResult(10, 8, 7, undefined, [0.1, 0.3, 0.6])?.he10).toBe('7.60');
    // 0/40/60 -> 0 + 3.2 + 4.2 = 7.40
    expect(calcGradeResult({ cc: 10, gk: 8, ck: 7, weights: [0, 0.4, 0.6] })?.he10).toBe('7.40');
    // Explicit he10 override still takes precedence
    expect(calcGradeResult({ cc: 10, gk: 8, ck: 7, he10: '8.5', weights: [0.1, 0.3, 0.6] })?.he10).toBe('8.50');
  });

  it('computeDegreeAudit tracks 5 elective groups, 3 condition courses, and retake credits', () => {
    const subFailRetaken = mandatorySubs[0];
    const cond0 = conditionSubs[0];
    const elec0 = electiveLinhVuc[0];

    const grades: Record<string, any> = {
      [subFailRetaken.id]: {
        status: 'Đã học',
        semester: '1',
        he10: '3.0',
        retakes: [{ status: 'Đã học', semester: '2', he10: '8.5' }],
      },
      [cond0.id]: { status: 'Đạt', semester: '1' },
      [elec0.id]: { status: 'Đang học', semester: '2' },
    };

    const audit = computeDegreeAudit(grades);
    expect(audit.totalRequired).toBe(REQUIRED_CREDITS);
    expect(audit.totalEarned).toBe(subFailRetaken.credits);
    expect(audit.retakeCredits).toBe(subFailRetaken.credits);
    expect(audit.electives.length).toBe(5);
    const lv = audit.electives.find(e => e.group === 'linh_vuc');
    expect(lv?.learning).toBe(Math.min(lv?.required || 0, elec0.credits));
    expect(audit.conditions.length).toBe(conditionSubs.length);
    expect(audit.conditions.find(c => c.id === cond0.id)?.passed).toBe(true);
    expect(audit.allConditionsMet).toBe(false);
  });

  it('computeImprovementROI prioritizes higher credit-gap impact and computeGradeDistribution measures spread', () => {
    const sub4cr = mandatorySubs.find(s => s.credits >= 3) || mandatorySubs[0];
    const sub2cr = mandatorySubs.find(s => s.credits === 2 && s.id !== sub4cr.id) || mandatorySubs[1];
    const subAPlus = mandatorySubs.find(s => s.id !== sub4cr.id && s.id !== sub2cr.id) || mandatorySubs[2];

    const grades = {
      [sub4cr.id]: { status: 'Đã học', semester: '1', he10: '5.5' }, // C (2.0)
      [sub2cr.id]: { status: 'Đã học', semester: '1', he10: '7.5' }, // B (3.0)
      [subAPlus.id]: { status: 'Đã học', semester: '2', he10: '9.5' }, // A+ (4.0)
    };

    const roi = computeImprovementROI(grades, 4.0, 5);
    expect(roi.length).toBe(2); // subAPlus already at 4.0 is excluded
    expect(roi[0].id).toBe(sub4cr.id);
    expect(roi[0].deltaCpa).toBeGreaterThan(roi[1].deltaCpa);

    const dist = computeGradeDistribution(grades);
    expect(dist.totalGradedSubjects).toBe(3);
    expect(dist.aPlusCount).toBe(1);
    expect(dist.semDeltaLast).not.toBeNull();
    expect((dist.semDeltaLast || 0)).toBeGreaterThan(0);
    expect(dist.bestSem?.sem).toBe('2');
    expect(dist.worstSem?.sem).toBe('1');
    expect(dist.semStdDev).toBeGreaterThan(0);
  });

  it('simulateWhatIf projects CPA accurately without mutating source grades', () => {
    const subDone = mandatorySubs[0];
    const subLearning = mandatorySubs[1];
    const grades = {
      [subDone.id]: { status: 'Đã học', semester: '1', he10: '6.0' }, // C (2.0)
      [subLearning.id]: { status: 'Đang học', semester: '2' },
    };
    const snapshot = JSON.stringify(grades);

    const sim = simulateWhatIf(grades, {
      [subDone.id]: '9.2', // improve C -> A+
      [subLearning.id]: '9.5', // complete learning course with A+
    });

    expect(sim.currentCpa4).toBe('2.00');
    expect(sim.projectedCpa4).toBe('4.00');
    expect(sim.delta4).toBe(2);
    expect(JSON.stringify(grades)).toBe(snapshot);
  });

  it('parseOneVnuTranscriptText extracts VNU course codes, 10-point scores, and diffs cleanly', () => {
    const raw = [
      'PHY1050 Cơ học 3 9.70 A+ 4.0',
      'FLF1107 Tiếng Anh B1 5 10.00 A+ 4.0',
      'HUS1022 Nhập môn IoT 2 8.90 A 3.7',
      'UNKNOWN9999 Môn lạ 3 8.0',
    ].join('\n');

    const phy = subjectDatabase.find(s => s.code === 'PHY1050');
    const existing = phy ? { [phy.id]: { status: 'Đã học', semester: '1', he10: '9.70' } } : {};
    const rows = parseOneVnuTranscriptText(raw, existing, '1');

    expect(rows.length).toBe(3);
    const rPhy = rows.find(r => r.code === 'PHY1050');
    const rFlf = rows.find(r => r.code === 'FLF1107');
    const rHus = rows.find(r => r.code === 'HUS1022');
    expect(rPhy?.he10).toBe('9.70');
    expect(rPhy?.isChanged).toBe(false);
    expect(rFlf?.he10).toBe('10.00');
    expect(rFlf?.isChanged).toBe(true);
    expect(rHus?.he10).toBe('8.90');
    expect(rHus?.chu).toBe('A');
  });
});

describe('Phase 2 — Group Academic Analytics (Difficulty Matrix, Distribution, Percentiles)', () => {
  it('computeSubjectDifficultyMatrix identifies mentors (A/A+) and struggling students (< 5.5 or F)', () => {
    const sub = mandatorySubs[0];
    const members = [
      { id: 'u1', fullName: 'Nguyễn Minh A', status: 'active' },
      { id: 'u2', fullName: 'Trần Văn B', status: 'active' },
      { id: 'u3', fullName: 'Lê Thị C', status: 'active' },
    ];
    const allGrades = {
      u1: { [sub.id]: { status: 'Đã học', semester: '1', he10: '9.5' } }, // A+ mentor
      u2: { [sub.id]: { status: 'Đã học', semester: '1', he10: '3.2' } }, // F struggling
      u3: { [sub.id]: { status: 'Đang học', semester: '2' } }, // learning
    };

    const matrix = computeSubjectDifficultyMatrix(allGrades, members);
    const entry = matrix.find(m => m.id === sub.id);
    expect(entry).toBeTruthy();
    expect(entry?.completedCount).toBe(2);
    expect(entry?.learningCount).toBe(1);
    expect(entry?.aRate).toBe(50);
    expect(entry?.failRate).toBe(50);
    expect(entry?.mentors.map(m => m.id)).toEqual(['u1']);
    expect(entry?.struggling.map(m => m.id)).toEqual(['u2']);
  });

  it('computeGroupDistributionAndPercentiles computes quartiles, focus percentile, sharp drops, and most improved', () => {
    const sub1 = mandatorySubs[0];
    const sub2 = mandatorySubs[1];
    const members = [
      { id: 'u1', fullName: 'Top Student', status: 'active' },
      { id: 'u2', fullName: 'Rising Star', status: 'active' },
      { id: 'u3', fullName: 'Sharp Drop', status: 'active' },
    ];
    const allGrades = {
      u1: {
        [sub1.id]: { status: 'Đã học', semester: '1', he10: '9.5' }, // 4.0
        [sub2.id]: { status: 'Đã học', semester: '2', he10: '9.5' }, // 4.0
      },
      u2: {
        [sub1.id]: { status: 'Đã học', semester: '1', he10: '6.0' }, // 2.0
        [sub2.id]: { status: 'Đã học', semester: '2', he10: '9.2' }, // 4.0 (+2.00)
      },
      u3: {
        [sub1.id]: { status: 'Đã học', semester: '1', he10: '8.8' }, // 3.7
        [sub2.id]: { status: 'Đã học', semester: '2', he10: '5.5' }, // 2.0 (-1.70)
      },
    };

    const dist = computeGroupDistributionAndPercentiles(allGrades, members, 'u1');
    expect(dist.totalWithGrades).toBe(3);
    expect(dist.focusPercentile).toBe(100);
    expect(dist.q3).toBeGreaterThanOrEqual(dist.median);
    expect(dist.median).toBeGreaterThanOrEqual(dist.q1);
    expect(dist.mostImproved?.id).toBe('u2');
    expect(dist.mostImproved?.delta).toBe(2);
    expect(dist.sharpDrops.map(d => d.id)).toEqual(['u3']);
    expect(dist.sharpDrops[0].delta).toBe(-1.7);
  });
});

describe('Phase 3 & 4 — ICS Calendar Export & Gamification Auto-Badges', () => {
  it('buildTasksIcsContent exports only pending tasks with valid YYYY-MM-DD deadlines and includes subtasks', () => {
    const ics = buildTasksIcsContent([
      {
        id: 't1',
        task: 'Nộp báo cáo Cơ học',
        code: 'PHY1050',
        deadline: '2026-05-20',
        done: false,
        priority: 'high',
        subtasks: [
          { id: 's1', title: 'Chạy mô phỏng', done: true },
          { id: 's2', title: 'Viết kết luận', done: false },
        ],
      },
      {
        id: 't2',
        task: 'Task đã xong',
        deadline: '2026-05-18',
        done: true,
      },
      {
        id: 't3',
        task: 'Task không có hạn',
        done: false,
      },
    ]);

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260520');
    expect(ics).toContain('DTEND;VALUE=DATE:20260521');
    expect(ics).toContain('[2X18 · PHY1050] Nộp báo cáo Cơ học');
    expect(ics).toContain('[x] Chạy mô phỏng');
    expect(ics).not.toContain('Task đã xong');
    expect(ics).not.toContain('Task không có hạn');
  });

  it('computeAutoBadges unlocks all 5 badges when criteria are satisfied', () => {
    const grades: Record<string, any> = {};
    for (let i = 0; i < 5; i++) {
      grades[mandatorySubs[i].id] = { status: 'Đã học', semester: '1', he10: '9.5' };
    }
    // Add 1 failed subject retaken to A (3.7 >= 3.0) so comeback unlocks while CPA remains >= 3.6
    grades[mandatorySubs[5].id] = {
      status: 'Đã học',
      semester: '1',
      he10: '3.0',
      retakes: [{ status: 'Đã học', semester: '2', he10: '8.7' }],
    };

    const stats = calcGpaStats(grades);
    expect(parseFloat(stats.cpa)).toBeGreaterThanOrEqual(3.6);

    const badges = computeAutoBadges({
      grades,
      userId: 'u1',
      docs: {
        [mandatorySubs[0].id]: [
          { id: 'd1', uploadedBy: 'u1' },
          { id: 'd2', uploadedBy: 'u1' },
        ],
      },
      reports: [{ id: 'r1', authorId: 'u1', status: 'approved' }],
      tasks: [1, 2, 3, 4, 5].map(n => ({ id: `t${n}`, userId: 'u1', done: true, rewardDelta: 500 })),
    });

    expect(badges.length).toBe(5);
    expect(badges.every(b => b.unlocked)).toBe(true);
  });
});

describe('UI Component Smoke & Interaction Tests (Phases 1-2)', () => {
  it('GradeAnalyticsPanel shows demotion warning and updates projected CPA on What-If action', () => {
    // Give 3 failed+retaken subjects (> 6.65 TC) with high retake scores to trigger Xuất sắc -> Giỏi demotion
    const subs = mandatorySubs.filter(s => s.credits >= 3).slice(0, 3);
    const lowSub = mandatorySubs.find(s => !subs.some(x => x.id === s.id))!;
    const grades: Record<string, any> = {};
    subs.forEach(s => {
      grades[s.id] = {
        status: 'Đã học',
        semester: '1',
        he10: '3.0',
        retakes: [{ status: 'Đã học', semester: '2', he10: '9.5' }],
      };
    });
    grades[lowSub.id] = { status: 'Đã học', semester: '2', he10: '6.5' }; // C+

    render(<GradeAnalyticsPanel grades={grades} />);
    expect(screen.getByText(/Cảnh báo hạ bậc bằng tốt nghiệp/i)).toBeTruthy();

    // Click "Thử A+" on ROI recommendation to trigger What-If simulation banner
    const tryBtn = screen.getByRole('button', { name: 'Thử A+' });
    fireEvent.click(tryBtn);
    expect(screen.getByText(/CPA Dự kiến sau giả lập/i)).toBeTruthy();
  });

  it('SemesterSelector switches scale between Hệ 4 and Hệ 10 cleanly with group overlay', () => {
    render(
      <SemesterSelector
        semGPA={{ '1': '3.50', '2': '3.80' }}
        semGPA10={{ '1': '8.30', '2': '9.10' }}
        semesterNames={{ '1': 'HK1', '2': 'HK2' }}
        groupSemPoints={[
          { sem: '1', avg4: 3.2, avg10: 7.9 },
          { sem: '2', avg4: 3.4, avg10: 8.2 },
        ]}
      />
    );

    const h10Btn = screen.getByRole('button', { name: 'Hệ 10' });
    fireEvent.click(h10Btn);
    expect(h10Btn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/hệ 10\.0/i)).toBeTruthy();
    expect(screen.getByText('TB nhóm (nét đứt)')).toBeTruthy();
  });

  it('SubjectDifficultyCard opens Mentor Matching dialog on subject click', () => {
    const sub = mandatorySubs[0];
    const members = [
      { id: 'u1', fullName: 'Mentor Hải', status: 'active' },
      { id: 'u2', fullName: 'Bạn Cần Kèm', status: 'active' },
    ];
    const allGrades = {
      u1: { [sub.id]: { status: 'Đã học', semester: '1', he10: '9.4' } },
      u2: { [sub.id]: { status: 'Đã học', semester: '1', he10: '4.5' } },
    };

    render(<SubjectDifficultyCard allGrades={allGrades} members={members} />);
    fireEvent.click(screen.getByText(new RegExp(sub.code)));
    expect(screen.getByText(/Mentor gợi ý/i)).toBeTruthy();
    expect(screen.getByText('Mentor Hải')).toBeTruthy();
    expect(screen.getByText('Bạn Cần Kèm')).toBeTruthy();
  });

  it('GroupDistributionCard displays quartile stats, focus percentile, and anomaly alerts', () => {
    const sub1 = mandatorySubs[0];
    const sub2 = mandatorySubs[1];
    const members = [
      { id: 'u1', fullName: 'Nguyễn Ánh', status: 'active' },
      { id: 'u2', fullName: 'Trần Bình', status: 'active' },
    ];
    const allGrades = {
      u1: {
        [sub1.id]: { status: 'Đã học', semester: '1', he10: '6.0' },
        [sub2.id]: { status: 'Đã học', semester: '2', he10: '9.5' },
      },
      u2: {
        [sub1.id]: { status: 'Đã học', semester: '1', he10: '9.0' },
        [sub2.id]: { status: 'Đã học', semester: '2', he10: '5.5' },
      },
    };

    render(<GroupDistributionCard allGrades={allGrades} members={members} focusMemberId="u1" />);
    expect(screen.getByText(/Phân bố xếp loại & Phân vị nhóm/i)).toBeTruthy();
    expect(screen.getByText(/Bứt phá nhất/i)).toBeTruthy();
    expect(screen.getByText(/Cần hỏi thăm/i)).toBeTruthy();
  });
});
