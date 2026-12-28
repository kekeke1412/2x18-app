import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { calcGpaStats } from '../src/utils/gradeUtils';
import { computeCPA, computeGroupSemesterGPA } from '../src/utils/dashboardUtils';
import { subjectDatabase } from '../src/data';
import { GradesTable } from '../src/components/profile/GradesTable';
import { SemesterSelector } from '../src/components/dashboard/SemesterSelector';
import { GroupGPACard, sortMembersByGpa } from '../src/components/dashboard/GroupGPACard';
import { GroupSemesterGPACard } from '../src/components/dashboard/GroupSemesterGPACard';
import { RadarChartCard, computeCategoryWeightedGPA } from '../src/components/dashboard/RadarChartCard';

vi.mock('../src/context/AppContext', () => ({
  useOptionalApp: () => ({ isCore: true }),
}));

describe('10-point GPA/CPA calculation & Group GPA tie-breaker', () => {
  afterEach(() => cleanup());
  const mandatorySubs = subjectDatabase.filter(s => !s.excludeCPA && !s.electiveGroup);
  const subA = mandatorySubs[0];
  const subB = mandatorySubs[1];

  it('computes credit-weighted cpa10 and semGPA10 accurately (including F in denominator)', () => {
    const grades = {
      // Sem 1: subA = 8.4 (B+, he4=3.5), subB = 3.0 (F, he4=0.0)
      [subA.id]: { status: 'Đã học', semester: '1', cc: 8.4, gk: 8.4, ck: 8.4 },
      [subB.id]: { status: 'Đã học', semester: '2', cc: 3.0, gk: 3.0, ck: 3.0 },
    };

    const stats = calcGpaStats(grades);
    const totalCr = subA.credits + subB.credits;
    const expectedCpa4 = ((3.5 * subA.credits + 0.0 * subB.credits) / totalCr).toFixed(2);
    const expectedCpa10 = ((8.4 * subA.credits + 3.0 * subB.credits) / totalCr).toFixed(2);

    expect(stats.cpa).toBe(expectedCpa4);
    expect(stats.cpa10).toBe(expectedCpa10);
    expect(stats.semGPA['1']).toBe('3.50');
    expect(stats.semGPA10['1']).toBe('8.40');
    expect(stats.semGPA['2']).toBe('0.00');
    expect(stats.semGPA10['2']).toBe('3.00');

    const wrapped = computeCPA(grades);
    expect(wrapped.cpa10).toBe(expectedCpa10);
    expect(wrapped.semGPA10['1']).toBe('8.40');
    expect(wrapped.rawCredits).toBe(totalCr);
  });

  it('ranks higher hệ 10 member above lower hệ 10 member when hệ 4 CPA is equal', () => {
    const sorted = sortMembersByGpa([
      { id: 'low10', cpa: 3.5, cpa10: 8.05, rawCpa10: 8.05 },
      { id: 'top4', cpa: 3.8, cpa10: 8.6, rawCpa10: 8.6 },
      { id: 'high10', cpa: 3.5, cpa10: 8.42, rawCpa10: 8.42 },
      { id: 'mid10', cpa: 3.5, cpa10: 8.2, rawCpa10: 8.2 },
    ]);

    expect(sorted.map(m => m.id)).toEqual(['top4', 'high10', 'mid10', 'low10']);
  });

  it('uses rawCpa10 tie-breaker if rounded 2-decimal cpa and cpa10 both tie', () => {
    const sorted = sortMembersByGpa([
      { id: 'a', cpa: 3.5, cpa10: 8.33, rawCpa10: 8.331 },
      { id: 'b', cpa: 3.5, cpa10: 8.33, rawCpa10: 8.334 },
    ]);
    expect(sorted.map(m => m.id)).toEqual(['b', 'a']);
  });

  it('renders Hệ 10 under CPA and each semester GPA in GradesTable', () => {
    const grades = {
      [subA.id]: { status: 'Đã học', semester: '1', cc: 8.4, gk: 8.4, ck: 8.4 },
    };
    render(<GradesTable profile={{ fullName: 'Test SV' }} grades={grades} onSave={vi.fn()} canEdit={false} />);

    // Both CPA card and Học kỳ 1 card show Hệ 10: 8.40
    const matches = screen.getAllByText('Hệ 10: 8.40');
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });

  it('renders Hệ 10 under each semester pill in SemesterSelector', () => {
    render(
      <SemesterSelector
        semGPA={{ '1': '3.50', '2': '3.70' }}
        semGPA10={{ '1': '8.35', '2': '8.62' }}
        semesterNames={{ '1': 'HKI 2025–26', '2': 'HKII 2025–26' }}
        updateSemesterName={vi.fn()}
      />
    );

    expect(screen.getByText('Hệ 10: 8.35')).toBeTruthy();
    expect(screen.getByText('Hệ 10: 8.62')).toBeTruthy();
  });

  it('renders Hệ 10 and orders equal-CPA members by higher Hệ 10 first in GroupGPACard', () => {
    // Both members get B+ (he4 = 3.50), but Minh gets 8.4 while An gets 8.0
    const gradesLow10 = { [subA.id]: { status: 'Đã học', semester: '1', cc: 8.0, gk: 8.0, ck: 8.0 } };
    const gradesHigh10 = { [subA.id]: { status: 'Đã học', semester: '1', cc: 8.4, gk: 8.4, ck: 8.4 } };

    const members = [
      { id: 'u1', fullName: 'Nguyễn Văn An', status: 'active' },
      { id: 'u2', fullName: 'Trần Quang Minh', status: 'active' },
    ];
    const allGrades = { u1: gradesLow10, u2: gradesHigh10 };

    const { container } = render(
      <GroupGPACard myGrades={gradesLow10} allGrades={allGrades} members={members} />
    );

    const text = container.textContent || '';
    expect(text).toContain('Hệ 10: 8.00');
    expect(text).toContain('Hệ 10: 8.40');
    // Group average of 8.00 and 8.40 is 8.20
    expect(text).toContain('Hệ 10: 8.20');
    // Quang Minh (8.40) must appear before Văn An (8.00) in the Core Team ranking list
    expect(text.indexOf('Quang Minh')).toBeLessThan(text.indexOf('Văn An'));
  });

  it('switches per-member semester GPA chart when clicking a member in GroupGPACard ranking', () => {
    const gradesAn = {
      [subA.id]: { status: 'Đã học', semester: '1', cc: 8.0, gk: 8.0, ck: 8.0 },
    };
    const gradesMinh = {
      [subA.id]: { status: 'Đã học', semester: '1', cc: 9.2, gk: 9.2, ck: 9.2 },
      [subB.id]: { status: 'Đã học', semester: '2', cc: 8.6, gk: 8.6, ck: 8.6 },
    };
    const members = [
      { id: 'u1', fullName: 'Nguyễn Văn An', status: 'active' },
      { id: 'u2', fullName: 'Trần Quang Minh', status: 'active' },
    ];
    const allGrades: Record<string, any> = { u1: gradesAn, u2: gradesMinh };

    function AnalyticsHarness() {
      const [selectedId, setSelectedId] = React.useState('u1');
      const selected = members.find(m => m.id === selectedId) || members[0];
      const stats = computeCPA(allGrades[selected.id]);
      return (
        <>
          <GroupGPACard
            myGrades={gradesAn}
            allGrades={allGrades}
            members={members}
            selectedMemberId={selected.id}
            onSelectMember={(m: any) => setSelectedId(m.id)}
          />
          <SemesterSelector
            semGPA={stats.semGPA}
            semGPA10={stats.semGPA10}
            semesterNames={{ '1': 'HKI 2025–26', '2': 'HKII 2025–26' }}
            member={selected}
            memberCpa={stats.cpa}
            memberCpa10={stats.cpa10}
            readOnly
            emptyMessage="Không có dữ liệu"
          />
        </>
      );
    }

    render(<AnalyticsHarness />);
    expect(screen.getByText('GPA theo học kỳ · Nguyễn Văn An')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Quang Minh/i }));
    expect(screen.getByText('GPA theo học kỳ · Trần Quang Minh')).toBeTruthy();
    expect(screen.getByText('Hệ 10: 9.20')).toBeTruthy();
    expect(screen.getByText('Hệ 10: 8.60')).toBeTruthy();
  });

  it('computes and renders group average GPA per semester (hệ 4 & hệ 10) dividing by active semester members', () => {
    const gradesAn = {
      [subA.id]: { status: 'Đã học', semester: '1', cc: 8.0, gk: 8.0, ck: 8.0 }, // he4=3.5, he10=8.0
    };
    const gradesMinh = {
      [subA.id]: { status: 'Đã học', semester: '1', cc: 9.0, gk: 9.0, ck: 9.0 }, // he4=4.0, he10=9.0
      [subB.id]: { status: 'Đã học', semester: '2', cc: 8.6, gk: 8.6, ck: 8.6 }, // he4=3.7, he10=8.6
    };
    const members = [
      { id: 'u1', fullName: 'Nguyễn Văn An', status: 'active' },
      { id: 'u2', fullName: 'Trần Quang Minh', status: 'active' },
      { id: 'u3', fullName: 'Lê Chưa Có Điểm', status: 'active' },
    ];
    const allGrades = { u1: gradesAn, u2: gradesMinh, u3: {} };

    const pts = computeGroupSemesterGPA(allGrades, members);
    expect(pts).toEqual([
      { sem: '1', avg4: '3.75', avg10: '8.50', memberCount: 2 },
      { sem: '2', avg4: '3.70', avg10: '8.60', memberCount: 1 },
    ]);

    render(
      <GroupSemesterGPACard
        allGrades={allGrades}
        members={members}
        semesterNames={{ '1': 'HKI 2025–26', '2': 'HKII 2025–26' }}
      />
    );
    expect(screen.getByText('GPA trung bình cả nhóm theo kỳ')).toBeTruthy();
    expect(screen.getByText('3.75')).toBeTruthy();
    expect(screen.getByText('Hệ 10: 8.50 · 2 TV')).toBeTruthy();
    expect(screen.getByText('3.70')).toBeTruthy();
    expect(screen.getByText('Hệ 10: 8.60 · 1 TV')).toBeTruthy();
  });

  it('preserves original semester GPA on retakes, counts each retake in its own semester, and uses best grade once for CPA', () => {
    const grades = {
      [subA.id]: {
        status: 'Đã học',
        semester: '1',
        cc: 3.0,
        gk: 3.0,
        ck: 3.0,
        retakes: [
          { status: 'Đã học', semester: '2', cc: 3.5, gk: 3.5, ck: 3.5 },
          { status: 'Đã học', semester: '3', cc: 8.6, gk: 8.6, ck: 8.6 },
        ],
      },
    };

    const stats = calcGpaStats(grades);
    // Original Sem 1 preserves F (0.00 / 3.00)
    expect(stats.semGPA['1']).toBe('0.00');
    expect(stats.semGPA10['1']).toBe('3.00');
    // Sem 2 counts Retake #1 (0.00 / 3.50)
    expect(stats.semGPA['2']).toBe('0.00');
    expect(stats.semGPA10['2']).toBe('3.50');
    // Sem 3 counts Retake #2 (3.70 / 8.60)
    expect(stats.semGPA['3']).toBe('3.70');
    expect(stats.semGPA10['3']).toBe('8.60');
    // Cumulative CPA uses highest grade (3.70 / 8.60) ONCE
    expect(stats.cpa).toBe('3.70');
    expect(stats.cpa10).toBe('8.60');
    expect(stats.rawCredits).toBe(subA.credits);
    expect(stats.credits).toBe(subA.credits);
    expect(stats.done).toBe(1);
    expect(stats.failed).toHaveLength(0);
    expect(stats.retakeEntries).toHaveLength(1);
    expect(stats.retakeEntries[0].passed).toBe(true);
  });

  it('matches OneVNU 21-credit semester exactly (9.42 / 3.97) using direct he10 entry', () => {
    const grades = {
      PHY1050: { status: 'Đã học', semester: '1', he10: '9.7' },
      FLF1107: { status: 'Đã học', semester: '1', he10: '10.0' },
      PHY1107: { status: 'Đã học', semester: '1', he10: '9.0' },
      THL1057: { status: 'Đã học', semester: '1', he10: '9.1' },
      VNU1001: { status: 'Đã học', semester: '1', he10: '9.3' },
      HUS1022: { status: 'Đã học', semester: '1', he10: '8.9' },
      HUS1024: { status: 'Đã học', semester: '1', he10: '9.3' },
    };
    const stats = calcGpaStats(grades);
    expect(stats.credits).toBe(21);
    expect(stats.semGPA['1']).toBe('3.97');
    expect(stats.semGPA10['1']).toBe('9.42');
    expect(stats.cpa).toBe('3.97');
    expect(stats.cpa10).toBe('9.42');
  });

  it('auto-adds chained retake rows in GradesTable when a retake fails again, and stops once passed', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const grades = {
      [subA.id]: { status: 'Đã học', semester: '1', he10: '2.0' },
    };

    render(<GradesTable profile={{ fullName: 'Test SV' }} grades={grades} onSave={onSave} canEdit={true} />);

    // Enter edit mode from the failed-course panel
    fireEvent.click(screen.getByRole('button', { name: /Nhập điểm học lại/i }));
    expect(screen.getByText('Học lại lần 1')).toBeTruthy();
    expect(screen.queryByText('Học lại lần 2')).toBeNull();

    // Fail retake #1 in semester 2 -> retake #2 automatically appears underneath!
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 1 kỳ`), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 1 trạng thái`), { target: { value: 'Đã học' } });
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 1 hệ 10`), { target: { value: '3.0' } });

    expect(screen.getByText('Trượt tiếp')).toBeTruthy();
    expect(screen.getByText('Học lại lần 2')).toBeTruthy();

    // Pass retake #2 in semester 3 -> marked passed, no retake #3 row!
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 2 kỳ`), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 2 trạng thái`), { target: { value: 'Đã học' } });
    fireEvent.change(screen.getByLabelText(`${subA.code} học lại lần 2 hệ 10`), { target: { value: '8.6' } });

    expect(screen.getByText('✓ Đã qua môn')).toBeTruthy();
    expect(screen.queryByText('Học lại lần 3')).toBeNull();

    // Save and verify persisted retakes payload
    const saveBtns = screen.getAllByRole('button', { name: /^Lưu$/i });
    fireEvent.click(saveBtns[saveBtns.length - 1]);
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved[subA.id].retakes).toHaveLength(2);
    expect(saved[subA.id].retakes[0].semester).toBe('2');
    expect(saved[subA.id].retakes[0].he10).toBe('3');
    expect(saved[subA.id].retakes[1].semester).toBe('3');
    expect(saved[subA.id].retakes[1].he10).toBe('8.6');
  });

  it('produces unique non-colliding shortLabel values for RadarChartCard across all subject categories', () => {
    const grades: Record<string, any> = {};
    for (const sub of subjectDatabase) {
      if (!sub.excludeCPA) {
        grades[sub.id] = { status: 'Đã học', semester: '1', he10: '9.0' };
      }
    }
    const axes = computeCategoryWeightedGPA(grades);
    const shortLabels = axes.map(a => a.shortLabel);
    expect(axes.length).toBeGreaterThanOrEqual(4);
    expect(new Set(shortLabels).size).toBe(shortLabels.length);
    expect(shortLabels).not.toContain('Khối kiến thức…');

    render(<RadarChartCard myGrades={grades} />);
    expect(screen.getByText('Biểu đồ thế mạnh')).toBeTruthy();
  });
});
