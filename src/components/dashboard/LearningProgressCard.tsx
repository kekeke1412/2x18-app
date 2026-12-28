import React, { useMemo } from 'react';
import { BarChart2 } from 'lucide-react';
import { calcGpaStats } from '../../utils/gradeUtils';
import ProgressRing from '../ui/ProgressRing';

const REQUIRED_CREDITS = 133;

export function LearningProgressCard({ myGrades, allGrades, members }: any) {
  const { myPct, groupPct, myCredits, myDone, myLearning, myFailedCount } = useMemo(() => {
    const myStats = calcGpaStats(myGrades);
    const myP = Math.min(100, Math.round((myStats.credits / REQUIRED_CREDITS) * 100));

    let totalCreditPct = 0;
    let countProg = 0;
    (members || []).forEach((m: any) => {
      const g = allGrades?.[m.id] || {};
      const stats = calcGpaStats(g);
      if (stats.credits > 0 || stats.done > 0) {
        totalCreditPct += Math.min(100, (stats.credits / REQUIRED_CREDITS) * 100);
        countProg++;
      }
    });
    const grpP = countProg > 0 ? Math.round(totalCreditPct / countProg) : 0;

    return {
      myPct: myP,
      groupPct: grpP,
      myCredits: myStats.credits,
      myDone: myStats.done,
      myLearning: myStats.learning,
      myFailedCount: myStats.failed?.length || 0,
    };
  }, [myGrades, allGrades, members]);

  const segments = [
    {
      label: 'Hoàn thành',
      marker: '●',
      count: myDone,
      textColor: 'text-[#34A853]',
      bg: 'bg-[#34A853]/12 border-[#34A853]/25',
    },
    {
      label: 'Đang học',
      marker: '▲',
      count: myLearning,
      textColor: 'text-[#4285F4]',
      bg: 'bg-[#4285F4]/12 border-[#4285F4]/25',
    },
    {
      label: 'Còn lại (TC)',
      marker: '■',
      count: Math.max(0, REQUIRED_CREDITS - myCredits),
      textColor: myFailedCount > 0 ? 'text-[#EA4335]' : 'text-[var(--text-secondary)]',
      bg: 'bg-[var(--bg-subtle)] border-[var(--border-default)]',
    },
  ];

  const showGroupCompare = (members || []).length > 1;

  return (
    <div className="glass overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[#4285F4]/15 flex items-center justify-center text-[#4285F4]">
          <BarChart2 className="w-4 h-4" strokeWidth={1.85} />
        </div>
        <h3 className="font-bold text-[var(--text-primary)] text-sm">Tiến độ tích lũy tín chỉ</h3>
      </div>

      <div className="p-5 space-y-4">
        <div className={`grid ${showGroupCompare ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
            <ProgressRing
              value={myPct}
              max={100}
              size={54}
              thickness={6}
              color="#4285F4"
              label="Tiến độ tích lũy tín chỉ cá nhân"
              valueText={`${myPct}% (${myCredits}/${REQUIRED_CREDITS} TC)`}
            >
              <span className="text-xs font-black text-[#4285F4]">{myPct}%</span>
            </ProgressRing>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[var(--text-primary)]">Cá nhân bạn</div>
              <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                {myCredits}/{REQUIRED_CREDITS} TC đạt
              </div>
            </div>
          </div>

          {showGroupCompare && (
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <ProgressRing
                value={groupPct}
                max={100}
                size={54}
                thickness={6}
                color="#34A853"
                label="Tiến độ tích lũy trung bình của nhóm"
                valueText={`${groupPct}% (${members.length} thành viên)`}
              >
                <span className="text-xs font-black text-[#34A853]">{groupPct}%</span>
              </ProgressRing>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--text-primary)]">TB nhóm</div>
                <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {members.length} thành viên
                </div>
              </div>
            </div>
          )}
        </div>

        {showGroupCompare && myPct > 0 && (
          <div
            className={`text-center text-xs font-bold px-3.5 py-2.5 rounded-2xl tabular-nums ${
              myPct >= groupPct
                ? 'badge-green w-full justify-center py-2.5 text-xs'
                : 'badge-yellow w-full justify-center py-2.5 text-xs'
            }`}
          >
            {myPct >= groupPct
              ? `↑ Bạn tích lũy nhanh hơn TB nhóm ${myPct - groupPct}%`
              : `↓ Bạn chậm hơn TB nhóm ${groupPct - myPct}% tín chỉ`}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5 pt-2">
          {segments.map(s => (
            <div key={s.label} className={`text-center p-2.5 rounded-2xl border ${s.bg}`}>
              <div className={`text-lg font-black tabular-nums ${s.textColor}`}>{s.count}</div>
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                <span aria-hidden="true" className="mr-1">
                  {s.marker}
                </span>
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
