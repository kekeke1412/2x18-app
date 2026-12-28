import React, { useState, useRef, useEffect, useId } from 'react';
import { TrendingUp, Check, X, Edit3 } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { isImeComposing } from '../../utils/stringUtils';
import UserAvatar from '../UserAvatar';

if (typeof window !== 'undefined' && !('ResizeObserver' in window)) {
  (window as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

export function SemesterSelector({
  semGPA,
  semGPA10,
  semesterNames,
  updateSemesterName,
  member,
  memberCpa,
  memberCpa10,
  readOnly = false,
  emptyMessage,
  className = 'mb-6',
}: any) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const gradId = useId().replace(/:/g, '');

  useEffect(() => {
    if (editing !== null && inputRef.current) inputRef.current.focus();
  }, [editing]);

  const sems = Object.keys(semGPA || {}).sort((a, b) => Number(a) - Number(b));
  if (!sems.length && !emptyMessage) return null;

  const commit = (sem: string) => {
    if (draft.trim()) updateSemesterName?.(sem, draft.trim());
    setEditing(null);
  };

  const chartData = sems.map(sem => ({
    sem,
    name: semesterNames[sem] || `Học kỳ ${sem}`,
    gpa: Number(parseFloat(semGPA[sem]).toFixed(2)) || 0,
    gpa10: semGPA10?.[sem] || '—',
  }));

  return (
    <div className={`glass overflow-hidden ${className}`}>
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {member ? (
            <UserAvatar user={member} size={32} />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-[#4285F4]/15 flex items-center justify-center text-[#4285F4] shrink-0">
              <TrendingUp className="w-4 h-4" strokeWidth={1.85} />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-bold text-[var(--text-primary)] text-sm truncate">
              {member ? `GPA theo học kỳ · ${member.fullName || 'Thành viên'}` : 'GPA theo học kỳ'}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {member
                ? `CPA: ${memberCpa || '—'}${memberCpa10 && memberCpa10 !== '—' ? ` · Hệ 10: ${memberCpa10}` : ''} · Bấm vào tên ở danh sách xếp hạng để chuyển người`
                : 'Biểu đồ xu hướng hệ 4.0 · Nhấn vào nhãn học kỳ bên dưới để đổi tên'}
            </p>
          </div>
        </div>
        <span className="badge badge-blue tabular-nums shrink-0">{sems.length} học kỳ</span>
      </div>

      <div className="p-5">
        {sems.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
            {emptyMessage}
          </div>
        ) : (
          <>
            <div
              className="w-full h-[210px]"
              aria-label={
                member
                  ? `Biểu đồ xu hướng GPA theo học kỳ của ${member.fullName || 'thành viên'}`
                  : 'Biểu đồ xu hướng GPA theo học kỳ'
              }
            >
              <ResponsiveContainer width="100%" height="100%" minWidth={180} minHeight={180}>
                <AreaChart data={chartData} margin={{ top: 14, right: 16, left: -16, bottom: 4 }}>
                  <defs>
                    <linearGradient id={`googleBlueGrad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4285F4" stopOpacity={0.38} />
                      <stop offset="100%" stopColor="#34A853" stopOpacity={0.04} />
                    </linearGradient>
                    <pattern
                      id={`diagPattern-${gradId}`}
                      width="8"
                      height="8"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <line x1="0" y1="0" x2="0" y2="8" stroke="#4285F4" strokeWidth="1.5" strokeOpacity="0.18" />
                    </pattern>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontWeight: 600 }}
                    axisLine={{ stroke: 'var(--border-default)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 4]}
                    ticks={[0, 1, 2, 3, 4]}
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
                      const g10 = item?.payload?.gpa10;
                      const suffix = g10 && g10 !== '—' ? ` · Hệ 10: ${g10}` : '';
                      return [`${Number(val).toFixed(2)} / 4.0${suffix}`, 'GPA'];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="gpa"
                    stroke="#4285F4"
                    strokeWidth={2.75}
                    fill={`url(#googleBlueGrad-${gradId})`}
                    dot={{ r: 5, fill: '#4285F4', stroke: '#FFFFFF', strokeWidth: 2 }}
                    activeDot={{ r: 7, fill: '#34A853', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Accessible semester pills with direct values & rename controls */}
            <div className="mt-4 pt-3.5 border-t border-[var(--border-default)] flex flex-wrap gap-2">
              {sems.map(sem => {
                const isEd = !readOnly && editing === sem;
                const gpa = semGPA[sem];
                const gpa10 = semGPA10?.[sem];
                return (
                  <div
                    key={sem}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]"
                  >
                    {isEd ? (
                      <div className="flex items-center gap-1">
                        <input
                          ref={inputRef}
                          aria-label={`Đổi tên học kỳ ${sem}`}
                          className="text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[#4285F4] rounded-lg px-2 py-0.5 w-24 outline-none"
                          value={draft}
                          onChange={e => setDraft(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              if (isImeComposing(e)) return;
                              commit(sem);
                            }
                            if (e.key === 'Escape') setEditing(null);
                          }}
                          maxLength={20}
                        />
                        <button
                          type="button"
                          onClick={() => commit(sem)}
                          aria-label="Lưu tên học kỳ"
                          className="min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center rounded-lg text-[var(--semantic-green-text)] hover:bg-[var(--bg-surface)]"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          aria-label="Hủy đổi tên"
                          className="min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--semantic-red-text)] hover:bg-[var(--bg-surface)]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : readOnly ? (
                      <div className="flex flex-col leading-tight py-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                            {semesterNames[sem] || `Học kỳ ${sem}`}:
                          </span>
                          <span className="text-xs font-extrabold text-[var(--semantic-blue-text)] tabular-nums">{gpa}</span>
                        </div>
                        {gpa10 && gpa10 !== '—' && (
                          <span className="text-[10px] font-semibold text-[var(--text-muted)] tabular-nums mt-0.5">
                            Hệ 10: {gpa10}
                          </span>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(sem);
                          setDraft(semesterNames[sem] || `Học kỳ ${sem}`);
                        }}
                        className="group flex items-center gap-2 text-left min-h-[36px] py-0.5"
                        title="Nhấn để đổi tên học kỳ"
                      >
                        <div className="flex flex-col leading-tight">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                              {semesterNames[sem] || `Học kỳ ${sem}`}:
                            </span>
                            <span className="text-xs font-extrabold text-[var(--semantic-blue-text)] tabular-nums">{gpa}</span>
                          </div>
                          {gpa10 && gpa10 !== '—' && (
                            <span className="text-[10px] font-semibold text-[var(--text-muted)] tabular-nums mt-0.5">
                              Hệ 10: {gpa10}
                            </span>
                          )}
                        </div>
                        <Edit3 className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-75 group-hover:opacity-100 group-hover:text-[var(--semantic-blue-text)] transition-all shrink-0" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
