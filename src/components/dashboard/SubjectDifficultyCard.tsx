import React, { useMemo, useState } from 'react';
import { Flame, Users, Award, AlertTriangle } from 'lucide-react';
import { computeSubjectDifficultyMatrix, type SubjectDifficultyItem } from '../../utils/gradeAnalytics';
import GlassDialog from '../ui/GlassDialog';

type SortMode = 'hardest' | 'highest' | 'fail';

export function SubjectDifficultyCard({ allGrades, members }: any) {
  const [sortMode, setSortMode] = useState<SortMode>('hardest');
  const [selectedSubject, setSelectedSubject] = useState<SubjectDifficultyItem | null>(null);

  const items = useMemo(() => {
    const raw = computeSubjectDifficultyMatrix(allGrades, members).filter(s => s.completedCount >= 1);
    if (sortMode === 'hardest') {
      return [...raw].sort((a, b) => a.avgHe10 - b.avgHe10 || b.failRate - a.failRate).slice(0, 8);
    }
    if (sortMode === 'fail') {
      return [...raw].sort((a, b) => b.failRate - a.failRate || a.avgHe10 - b.avgHe10).slice(0, 8);
    }
    return [...raw].sort((a, b) => b.avgHe10 - a.avgHe10).slice(0, 8);
  }, [allGrades, members, sortMode]);

  return (
    <div className="glass overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#EA4335]/15 flex items-center justify-center text-[#EA4335] shrink-0">
            <Flame className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-[var(--text-primary)] text-sm truncate">Ma trận độ khó môn học</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">Bấm vào môn để ghép cặp Mentor (A/A+) &amp; hỗ trợ</p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-1 rounded-xl border border-[var(--border-default)]">
          {[
            { id: 'hardest' as SortMode, label: 'Khó nhất' },
            { id: 'fail' as SortMode, label: 'Hay trượt' },
            { id: 'highest' as SortMode, label: 'Điểm cao' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortMode(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                sortMode === tab.id
                  ? 'bg-[#1A73E8] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4">
        {items.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
            Chưa có dữ liệu điểm môn học trong nhóm.
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
            {items.map(sub => {
              const barColor =
                sub.avgHe10 >= 8.5
                  ? 'bg-[#34A853]'
                  : sub.avgHe10 >= 7.0
                    ? 'bg-[#4285F4]'
                    : sub.avgHe10 >= 5.5
                      ? 'bg-[#FBBC05]'
                      : 'bg-[#EA4335]';
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubject(sub)}
                  className="w-full text-left p-3 rounded-xl bg-[var(--bg-subtle)] hover:border-[#4285F4]/40 border border-[var(--border-default)] transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {sub.code} · {sub.name}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 flex items-center gap-2 flex-wrap tabular-nums">
                        <span>{sub.completedCount} đã học</span>
                        {sub.learningCount > 0 && <span>· {sub.learningCount} đang học</span>}
                        <span className="text-emerald-400 font-semibold">· {sub.aRate}% A/A+</span>
                        {sub.failRate > 0 && (
                          <span className="text-red-400 font-semibold">· {sub.failRate}% trượt</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0 leading-tight tabular-nums">
                      <div className="text-xs font-black text-[var(--text-primary)]">{sub.avgHe4.toFixed(2)}</div>
                      <div className="text-[10px] font-semibold text-[var(--text-muted)]">Hệ 10: {sub.avgHe10.toFixed(2)}</div>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, (sub.avgHe10 / 10) * 100)}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <GlassDialog
        open={Boolean(selectedSubject)}
        onClose={() => setSelectedSubject(null)}
        title={selectedSubject ? `${selectedSubject.code} · ${selectedSubject.name}` : ''}
        subtitle={
          selectedSubject
            ? `TB nhóm: ${selectedSubject.avgHe4.toFixed(2)} (Hệ 10: ${selectedSubject.avgHe10.toFixed(2)}) · ${selectedSubject.completedCount} thành viên đã học`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {selectedSubject && (
          <div className="space-y-4">
            <div>
              <h4 className="text-xs font-bold uppercase text-emerald-400 flex items-center gap-1.5 mb-2">
                <Award className="w-3.5 h-3.5" /> Mentor gợi ý (Đạt A / A+ · {selectedSubject.mentors.length})
              </h4>
              {selectedSubject.mentors.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] italic">Chưa có thành viên đạt A/A+ môn này.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedSubject.mentors.map(m => (
                    <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{m.fullName}</span>
                      <span className="font-black text-emerald-400 tabular-nums">{m.he10}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-red-400 flex items-center gap-1.5 mb-2">
                <AlertTriangle className="w-3.5 h-3.5" /> Cần hỗ trợ ôn tập ({selectedSubject.struggling.length})
              </h4>
              {selectedSubject.struggling.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] italic">Không có thành viên nào dưới 5.5 ở môn này.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedSubject.struggling.map(m => (
                    <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-red-500/8 border border-red-500/20 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{m.fullName}</span>
                      <span className="font-black text-red-400 tabular-nums">
                        {m.he10} ({m.letter})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--border-default)] flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <Users className="w-3.5 h-3.5 shrink-0 text-[#4285F4]" />
              <span>Hiện có {selectedSubject.learningCount} thành viên đang học môn này trong kỳ.</span>
            </div>
          </div>
        )}
      </GlassDialog>
    </div>
  );
}
