import React, { useMemo, useId, useState } from 'react';
import { Users } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { computeGroupSemesterGPA } from '../../utils/dashboardUtils';

if (typeof window !== 'undefined' && !('ResizeObserver' in window)) {
  (window as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

export function GroupSemesterGPACard({ allGrades, members, semesterNames = {} }: any) {
  const gradId = useId().replace(/:/g, '');
  const [scale, setScale] = useState<'4' | '10'>('4');

  const semPoints = useMemo(
    () => computeGroupSemesterGPA(allGrades, members),
    [allGrades, members]
  );

  const chartData = useMemo(
    () =>
      semPoints.map(pt => ({
        sem: pt.sem,
        name: semesterNames[pt.sem] || `Học kỳ ${pt.sem}`,
        gpa: Number(parseFloat(pt.avg4).toFixed(2)) || 0,
        gpa10Num: Number(parseFloat(pt.avg10).toFixed(2)) || 0,
        gpa10: pt.avg10,
        memberCount: pt.memberCount,
      })),
    [semPoints, semesterNames]
  );

  return (
    <div className="glass overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#34A853]/15 flex items-center justify-center text-[#34A853] shrink-0">
            <Users className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-[var(--text-primary)] text-sm truncate">
              GPA trung bình cả nhóm theo kỳ
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Trung bình hệ 4.0 &amp; hệ 10 trên số thành viên có điểm từng học kỳ
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-[var(--bg-subtle)] p-0.5 rounded-xl border border-[var(--border-default)]">
            {(['4', '10'] as const).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                aria-pressed={scale === s}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                  scale === s ? 'bg-[#34A853] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Hệ {s}
              </button>
            ))}
          </div>
          <span className="badge badge-green tabular-nums">{semPoints.length} học kỳ</span>
        </div>
      </div>

      <div className="p-5">
        {semPoints.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
            Chưa có dữ liệu GPA theo học kỳ của nhóm.
          </div>
        ) : (
          <>
            <div className="w-full h-[210px]" aria-label="Biểu đồ GPA trung bình cả nhóm theo học kỳ">
              <ResponsiveContainer width="100%" height="100%" minWidth={180} minHeight={180}>
                <AreaChart data={chartData} margin={{ top: 14, right: 16, left: -16, bottom: 4 }}>
                  <defs>
                    <linearGradient id={`grpSemGreenGrad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34A853" stopOpacity={0.38} />
                      <stop offset="100%" stopColor="#34A853" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontWeight: 600 }}
                    axisLine={{ stroke: 'var(--border-default)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={scale === '10' ? [0, 10] : [0, 4]}
                    ticks={scale === '10' ? [0, 2.5, 5, 7.5, 10] : [0, 1, 2, 3, 4]}
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      borderRadius: '14px',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                    }}
                    formatter={(val: any, _name: any, item: any) => {
                      const g4 = item?.payload?.gpa;
                      const g10 = item?.payload?.gpa10;
                      const cnt = item?.payload?.memberCount;
                      return [
                        scale === '10'
                          ? `${Number(val).toFixed(2)} / 10 · Hệ 4: ${Number(g4).toFixed(2)} (${cnt} TV)`
                          : `${Number(val).toFixed(2)} / 4.0 · Hệ 10: ${g10} (${cnt} TV)`,
                        'TB nhóm',
                      ];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={scale === '10' ? 'gpa10Num' : 'gpa'}
                    stroke="#34A853"
                    strokeWidth={2.75}
                    fill={`url(#grpSemGreenGrad-${gradId})`}
                    dot={{ r: 5, fill: '#34A853', stroke: '#FFFFFF', strokeWidth: 2 }}
                    activeDot={{ r: 7, fill: '#4285F4', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 pt-3.5 border-t border-[var(--border-default)] flex flex-wrap gap-2">
              {semPoints.map(pt => (
                <div
                  key={pt.sem}
                  className="flex flex-col leading-tight px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      {semesterNames[pt.sem] || `Học kỳ ${pt.sem}`}:
                    </span>
                    <span className="text-xs font-extrabold text-[var(--semantic-green-text)] tabular-nums">
                      {pt.avg4}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-[var(--text-muted)] tabular-nums mt-0.5">
                    Hệ 10: {pt.avg10} · {pt.memberCount} TV
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
