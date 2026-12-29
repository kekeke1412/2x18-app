import React, { useMemo, useId, useState } from 'react';
import { TrendingUp } from 'lucide-react';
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
import { computeCPA, cpaColor } from '../../utils/dashboardUtils';
import { useOptionalApp } from '../../context/AppContext';
import UserAvatar from '../UserAvatar';

export function sortMembersByGpa<T extends { cpa: number; cpa10?: number; rawCpa10?: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (b.cpa !== a.cpa) return b.cpa - a.cpa;
    const a10 = Number.isFinite(a.cpa10) ? (a.cpa10 as number) : -1;
    const b10 = Number.isFinite(b.cpa10) ? (b.cpa10 as number) : -1;
    if (b10 !== a10) return b10 - a10;
    const aRaw10 = Number.isFinite(a.rawCpa10) ? (a.rawCpa10 as number) : -1;
    const bRaw10 = Number.isFinite(b.rawCpa10) ? (b.rawCpa10 as number) : -1;
    return bRaw10 - aRaw10;
  });
}

export function GroupGPACard({ myGrades, allGrades, members, selectedMemberId, onSelectMember }: any) {
  const app: any = useOptionalApp();
  const isCore = Boolean(app?.isCore);
  const patternId = useId().replace(/:/g, '');
  const [scale, setScale] = useState<'4' | '10'>('4');

  const { myCPA, myCPA10, groupCPA, groupCPA10, memberCPAs } = useMemo(() => {
    const me = computeCPA(myGrades);
    const cpas = members
      .map((m: any) => {
        const g = allGrades[m.id] || {};
        const stats = computeCPA(g);
        const cpa = parseFloat(stats.cpa);
        const cpa10 = parseFloat(stats.cpa10);
        const rawCpa10 = stats.rawCredits > 0 ? stats.rawPoints10 / stats.rawCredits : 0;
        return {
          ...m,
          cpa,
          cpa10: Number.isNaN(cpa10) ? 0 : cpa10,
          rawCpa10,
        };
      })
      .filter((m: any) => !Number.isNaN(m.cpa) && m.cpa > 0);

    const grpAvg = cpas.length
      ? (
          Math.round((cpas.reduce((s: number, m: any) => s + m.cpa, 0) / cpas.length + Number.EPSILON) * 100) /
          100
        ).toFixed(2)
      : '0.00';

    const grpAvg10 = cpas.length
      ? (
          Math.round((cpas.reduce((s: number, m: any) => s + m.cpa10, 0) / cpas.length + Number.EPSILON) * 100) /
          100
        ).toFixed(2)
      : '0.00';

    return {
      myCPA: me.cpa,
      myCPA10: me.cpa10,
      groupCPA: grpAvg,
      groupCPA10: grpAvg10,
      memberCPAs: sortMembersByGpa(cpas),
    };
  }, [myGrades, allGrades, members]);

  const parsedMy = parseFloat(myCPA);
  const myVal = Number.isNaN(parsedMy) ? 0 : parsedMy;
  const parsedMy10 = parseFloat(myCPA10);
  const myVal10 = Number.isNaN(parsedMy10) ? 0 : parsedMy10;
  const parsedGrp = parseFloat(groupCPA);
  const grpVal = Number.isNaN(parsedGrp) ? 0 : parsedGrp;
  const parsedGrp10 = parseFloat(groupCPA10);
  const grpVal10 = Number.isNaN(parsedGrp10) ? 0 : parsedGrp10;
  const diff = (Math.round((myVal - grpVal + Number.EPSILON) * 100) / 100).toFixed(2);
  const isAbove = myVal >= grpVal;

  const chartData = [
    {
      name: '● Bạn',
      cpa: Number((Math.round((myVal + Number.EPSILON) * 100) / 100).toFixed(2)),
      cpa10Num: Number((Math.round((myVal10 + Number.EPSILON) * 100) / 100).toFixed(2)),
      cpa10: myVal10.toFixed(2),
      fill: '#4285F4',
    },
    {
      name: '▲ Nhóm TB',
      cpa: Number((Math.round((grpVal + Number.EPSILON) * 100) / 100).toFixed(2)),
      cpa10Num: Number((Math.round((grpVal10 + Number.EPSILON) * 100) / 100).toFixed(2)),
      cpa10: grpVal10.toFixed(2),
      fill: `url(#grpStripe-${patternId})`,
    },
  ];

  return (
    <div className="glass overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#34A853]/15 flex items-center justify-center text-[#34A853]">
            <TrendingUp className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <h3 className="font-bold text-[var(--text-primary)] text-sm">So sánh GPA nhóm</h3>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-bold tabular-nums">
          <div className="flex items-center bg-[var(--bg-subtle)] p-0.5 rounded-xl border border-[var(--border-default)]">
            {(['4', '10'] as const).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                aria-pressed={scale === s}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                  scale === s ? 'bg-[#1A73E8] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Hệ {s}
              </button>
            ))}
          </div>
          <div className="text-right leading-tight">
            <div className="text-[#4285F4]">● Bạn: {myVal.toFixed(2)}</div>
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Hệ 10: {myVal10.toFixed(2)}</div>
          </div>
          <div className="text-right leading-tight">
            <div className="text-[#34A853]">▲ Nhóm: {grpVal.toFixed(2)}</div>
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Hệ 10: {grpVal10.toFixed(2)}</div>
          </div>
        </div>
      </div>

      <div className="p-5">
        <div className="w-full h-36 mb-3" aria-label="Biểu đồ cột so sánh CPA cá nhân và trung bình nhóm">
          <ResponsiveContainer width="100%" height="100%" minWidth={160} minHeight={120}>
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }} barSize={44}>
              <defs>
                <pattern
                  id={`grpStripe-${patternId}`}
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="8" height="8" fill="#34A853" fillOpacity="0.82" />
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#FFFFFF" strokeWidth="2" strokeOpacity="0.32" />
                </pattern>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontWeight: 700 }}
                axisLine={{ stroke: 'var(--border-default)' }}
                tickLine={false}
              />
              <YAxis
                domain={scale === '10' ? [0, 10] : [0, 4]}
                ticks={scale === '10' ? [0, 5, 10] : [0, 2, 4]}
                tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(66, 133, 244, 0.06)' }}
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  borderRadius: '14px',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
                formatter={(val: any, _name: any, item: any) => {
                  const c4 = item?.payload?.cpa;
                  const c10 = item?.payload?.cpa10;
                  return [
                    scale === '10'
                      ? `${Number(val).toFixed(2)} / 10 · Hệ 4: ${Number(c4).toFixed(2)}`
                      : `${Number(val).toFixed(2)} / 4.0${c10 ? ` · Hệ 10: ${c10}` : ''}`,
                    'CPA',
                  ];
                }}
              />
              <Bar dataKey={scale === '10' ? 'cpa10Num' : 'cpa'} radius={[10, 10, 4, 4]}>
                {chartData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div
          className={`text-center text-xs font-bold px-3.5 py-2.5 rounded-2xl tabular-nums ${
            myVal === 0
              ? 'text-[var(--text-secondary)] bg-[var(--bg-subtle)]'
              : isAbove
                ? 'badge-green w-full justify-center py-2.5 text-xs'
                : 'badge-yellow w-full justify-center py-2.5 text-xs'
          }`}
        >
          {myVal === 0
            ? '— Chưa có điểm để so sánh'
            : isAbove
              ? `↑ Cao hơn TB nhóm ${diff} điểm 🎉`
              : `↓ Thấp hơn TB nhóm ${Math.abs(parseFloat(diff)).toFixed(2)} điểm`}
        </div>

        {isCore && memberCPAs.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[var(--border-default)] space-y-1.5 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                Danh sách GPA nhóm (Core Team)
              </div>
              {onSelectMember && (
                <span className="text-[10px] text-[var(--text-muted)]">
                  Bấm tên xem đồ thị kỳ
                </span>
              )}
            </div>
            {memberCPAs.map((m: any, i: number) => {
              const isSelected = Boolean(selectedMemberId && selectedMemberId === m.id);
              const rowClass = `w-full flex items-center gap-2 px-2 py-1.5 rounded-xl border text-left transition-colors ${
                onSelectMember ? 'cursor-pointer' : ''
              } ${
                isSelected
                  ? 'bg-[#4285F4]/12 border-[#4285F4]/40'
                  : 'border-transparent hover:bg-[var(--bg-subtle)]'
              }`;

              const content = (
                <>
                  <span className="text-[10px] text-[var(--text-muted)] w-4 tabular-nums shrink-0">{i + 1}.</span>
                  <UserAvatar user={m} size={22} />
                  <span
                    className={`text-xs flex-1 truncate ${
                      isSelected ? 'font-bold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {(m.fullName || '').split(' ').slice(-2).join(' ')}
                  </span>
                  <div className="text-right leading-tight">
                    <div className={`text-xs font-black tabular-nums ${cpaColor(String(m.cpa))}`}>
                      {m.cpa.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
                      Hệ 10: {m.cpa10.toFixed(2)}
                    </div>
                  </div>
                  <div className="w-16 h-1.5 bg-[var(--bg-subtle)] rounded-full overflow-hidden shrink-0">
                    <div
                      className="h-full rounded-full bg-[#4285F4]"
                      style={{ width: `${(m.cpa / 4) * 100}%` }}
                    />
                  </div>
                </>
              );

              return onSelectMember ? (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMember(m)}
                  aria-pressed={isSelected}
                  className={rowClass}
                >
                  {content}
                </button>
              ) : (
                <div key={m.id} className={rowClass}>
                  {content}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-3 pt-3 border-t border-[var(--border-default)] flex justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
          <span>{isCore ? 'Chi tiết CPA từng thành viên' : 'Trung bình ẩn danh toàn nhóm'}</span>
          <span>
            {memberCPAs.length}/{members.length} có dữ liệu
          </span>
        </div>
      </div>
    </div>
  );
}
