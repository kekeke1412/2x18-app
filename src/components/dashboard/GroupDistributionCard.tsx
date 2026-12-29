import React, { useMemo } from 'react';
import { PieChart, TrendingUp, TrendingDown } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { computeGroupDistributionAndPercentiles } from '../../utils/gradeAnalytics';

export function GroupDistributionCard({ allGrades, members, focusMemberId, focusMemberName }: any) {
  const stats = useMemo(
    () => computeGroupDistributionAndPercentiles(allGrades, members, focusMemberId),
    [allGrades, members, focusMemberId]
  );

  return (
    <div className="glass overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#4285F4]/15 flex items-center justify-center text-[#4285F4] shrink-0">
            <PieChart className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-[var(--text-primary)] text-sm truncate">Phân bố xếp loại &amp; Phân vị nhóm</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Trung vị, tứ phân vị Q1/Q3 và phát hiện biến động GPA
            </p>
          </div>
        </div>
        {stats.focusPercentile !== null && (
          <span className="badge badge-blue tabular-nums shrink-0">
            {focusMemberName ? `${focusMemberName.split(' ').slice(-1)[0]}: ` : ''}
            Top {Math.max(1, 100 - stats.focusPercentile + 1)}%
          </span>
        )}
      </div>

      <div className="p-5 space-y-4">
        {stats.totalWithGrades === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
            Chưa có dữ liệu CPA của nhóm để thống kê phân bố.
          </div>
        ) : (
          <>
            <div className="w-full h-36" aria-label="Biểu đồ phân bố xếp loại CPA toàn nhóm">
              <ResponsiveContainer width="100%" height="100%" minWidth={160} minHeight={120}>
                <BarChart data={stats.brackets} margin={{ top: 10, right: 8, left: -24, bottom: 0 }} barSize={36}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontWeight: 700 }}
                    axisLine={{ stroke: 'var(--border-default)' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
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
                    }}
                    formatter={(val: any, _n: any, item: any) => [`${val} thành viên (${item?.payload?.range || ''})`, 'Số lượng']}
                  />
                  <Bar dataKey="count" radius={[8, 8, 2, 2]}>
                    {stats.brackets.map((b, idx) => (
                      <Cell key={idx} fill={b.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Quartile summary: Q1 / Median / Q3 */}
            <div className="grid grid-cols-3 gap-2.5 tabular-nums">
              {[
                { label: 'Q1 (25%)', val: stats.q1.toFixed(2), cls: 'text-amber-400' },
                { label: 'Trung vị (Median)', val: stats.median.toFixed(2), cls: 'text-[#4285F4]' },
                { label: 'Q3 (75%)', val: stats.q3.toFixed(2), cls: 'text-[#34A853]' },
              ].map(item => (
                <div key={item.label} className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-center">
                  <div className="text-[10px] font-bold text-[var(--text-secondary)] uppercase">{item.label}</div>
                  <div className={`text-base font-black mt-0.5 ${item.cls}`}>{item.val}</div>
                </div>
              ))}
            </div>

            {/* Most Improved & Sharp Drops */}
            {(stats.mostImproved || stats.sharpDrops.length > 0) && (
              <div className="pt-2 border-t border-[var(--border-default)] space-y-2 text-xs">
                {stats.mostImproved && (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
                    <span className="flex items-center gap-1.5 text-emerald-400 font-semibold truncate">
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      Bứt phá nhất: <strong className="text-[var(--text-primary)]">{stats.mostImproved.fullName}</strong>
                    </span>
                    <span className="font-black text-emerald-400 tabular-nums shrink-0">
                      +{stats.mostImproved.delta.toFixed(2)} (Kỳ {stats.mostImproved.prevSem}→{stats.mostImproved.currSem})
                    </span>
                  </div>
                )}
                {stats.sharpDrops.slice(0, 2).map(drop => (
                  <div key={drop.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-red-500/8 border border-red-500/20">
                    <span className="flex items-center gap-1.5 text-red-400 font-semibold truncate">
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      Cần hỏi thăm: <strong className="text-[var(--text-primary)]">{drop.fullName}</strong>
                    </span>
                    <span className="font-black text-red-400 tabular-nums shrink-0">
                      {drop.delta.toFixed(2)} (Kỳ {drop.prevSem}→{drop.currSem})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
