import React, { useMemo, useState } from 'react';
import {
  Award,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  TrendingUp,
  Target,
  BarChart3,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { subjectDatabase } from '../../data';
import { calcGpaStats } from '../../utils/gradeUtils';
import {
  computeDegreeAudit,
  computeGraduationStanding,
  calcTargetGpaNeeded,
  computeImprovementROI,
  computeGradeDistribution,
  simulateWhatIf,
  RETAKE_DEMOTION_THRESHOLD_PCT,
} from '../../utils/gradeAnalytics';

export function GradeAnalyticsPanel({ grades = {}, compact = false }: { grades?: Record<string, any>; compact?: boolean }) {
  const [plannedCredits, setPlannedCredits] = useState(18);
  const [whatIfOverrides, setWhatIfOverrides] = useState<Record<string, string>>({});
  const [customSubjectId, setCustomSubjectId] = useState('');

  const gpaStats = useMemo(() => calcGpaStats(grades), [grades]);
  const standing = useMemo(
    () => computeGraduationStanding(gpaStats.cpa, gpaStats.retakeCredits),
    [gpaStats.cpa, gpaStats.retakeCredits]
  );
  const degreeAudit = useMemo(() => computeDegreeAudit(grades), [grades]);
  const roiList = useMemo(() => computeImprovementROI(grades, 4.0, 5), [grades]);
  const dist = useMemo(() => computeGradeDistribution(grades), [grades]);

  const learningSubjects = useMemo(
    () => subjectDatabase.filter(s => !s.excludeCPA && grades?.[s.id]?.status === 'Đang học'),
    [grades]
  );

  const simulated = useMemo(
    () => simulateWhatIf(grades, whatIfOverrides),
    [grades, whatIfOverrides]
  );
  const hasSim = Object.keys(whatIfOverrides).length > 0;

  const planGi = useMemo(
    () => calcTargetGpaNeeded(gpaStats.rawPoints, gpaStats.rawCredits, plannedCredits, 3.2),
    [gpaStats.rawPoints, gpaStats.rawCredits, plannedCredits]
  );
  const planXs = useMemo(
    () => calcTargetGpaNeeded(gpaStats.rawPoints, gpaStats.rawCredits, plannedCredits, 3.6),
    [gpaStats.rawPoints, gpaStats.rawCredits, plannedCredits]
  );

  const activeSimSubjects = useMemo(() => {
    const ids = new Set<string>([
      ...learningSubjects.map(s => s.id),
      ...Object.keys(whatIfOverrides),
    ]);
    return [...ids]
      .map(id => subjectDatabase.find(s => s.id === id))
      .filter(Boolean) as typeof subjectDatabase;
  }, [learningSubjects, whatIfOverrides]);

  const standingTone =
    standing.finalRank === 'Xuất sắc'
      ? 'text-emerald-400 bg-emerald-500/12 border-emerald-500/30'
      : standing.finalRank === 'Giỏi'
        ? 'text-blue-400 bg-blue-500/12 border-blue-500/30'
        : standing.finalRank === 'Khá'
          ? 'text-amber-400 bg-amber-500/12 border-amber-500/30'
          : 'text-red-400 bg-red-500/12 border-red-500/30';

  const maxBucketCount = Math.max(1, ...dist.buckets.map(b => b.count));

  return (
    <div className="space-y-4 no-print">
      {/* Row 1: Standing + 5% Retake Demotion Guard + Target CPA Planner */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">Xếp loại bằng &amp; Ngưỡng 5% học lại</h4>
                <p className="text-[11px] text-[var(--text-secondary)]">Theo Điều 33 Quy chế 3626/QĐ-ĐHQGHN</p>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-xl text-xs font-black border ${standingTone}`}>
              {standing.finalRank}
            </span>
          </div>

          {standing.demotedByRetake ? (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong>Cảnh báo hạ bậc bằng tốt nghiệp:</strong> Tín chỉ học lại đạt{' '}
                <strong className="tabular-nums">{standing.retakeCredits} TC ({standing.retakePct}%)</strong>, vượt ngưỡng{' '}
                <strong>{RETAKE_DEMOTION_THRESHOLD_PCT}%</strong> ({standing.rawRank} → {standing.finalRank}).
              </div>
            </div>
          ) : standing.retakeStatus === 'warning' ? (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Gần ngưỡng hạ bằng 5%:</strong> Hiện có{' '}
                <strong className="tabular-nums">{standing.retakeCredits}/6 TC</strong> học lại ({standing.retakePct}%). Hạn chế học lại thêm để bảo toàn hạng bằng!
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Tín chỉ học lại: <strong className="text-[var(--text-primary)] tabular-nums">{standing.retakeCredits} TC ({standing.retakePct}%)</strong> — An toàn (ngưỡng hạ bằng &gt; 5% ≈ 7 TC).
              </span>
            </div>
          )}

          {/* Target GPA Calculator */}
          <div className="pt-2 border-t border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[#4285F4]" />
                Hoạch định GPA kỳ tới
              </span>
              <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>Số TC dự kiến:</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={plannedCredits}
                  onChange={e => setPlannedCredits(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                  aria-label="Số tín chỉ dự kiến kỳ tới"
                  className="w-14 text-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] px-1.5 py-0.5 text-xs font-bold text-[var(--text-primary)] tabular-nums"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Đạt Giỏi (3.20)', plan: planGi, accent: 'text-blue-400' },
                { label: 'Đạt Xuất sắc (3.60)', plan: planXs, accent: 'text-emerald-400' },
              ].map(({ label, plan, accent }) => (
                <div key={label} className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                  <div className="text-[10px] font-bold text-[var(--text-secondary)] uppercase">{label}</div>
                  <div className={`text-sm font-black mt-0.5 tabular-nums ${plan.feasible ? accent : 'text-red-400'}`}>
                    {plan.alreadyMet
                      ? '✓ Đã đạt'
                      : plan.feasible
                        ? `Cần GPA ≥ ${plan.requiredGpa.toFixed(2)}`
                        : `Cần ${plan.requiredGpa.toFixed(2)} (> 4.0)`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Degree Audit Card: 5 elective groups + 3 condition courses */}
        <div className="glass p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#4285F4]/15 flex items-center justify-center text-[#4285F4]">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">Kiểm toán tín chỉ tốt nghiệp</h4>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Còn thiếu <strong className="tabular-nums">{degreeAudit.remainingCredits}</strong> / {degreeAudit.totalRequired} TC tích lũy
                </p>
              </div>
            </div>
            <span className={`badge ${degreeAudit.allConditionsMet ? 'badge-green' : 'badge-yellow'}`}>
              {degreeAudit.allConditionsMet ? 'Đủ ĐK chung' : 'Thiếu môn ĐK'}
            </span>
          </div>

          <div className="space-y-2">
            {degreeAudit.electives.map(el => {
              const pct = Math.min(100, Math.round((el.earned / el.required) * 100));
              return (
                <div key={el.group} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">{el.label}</span>
                    <span className="font-bold tabular-nums text-[var(--text-primary)]">
                      {el.earned}/{el.required} TC
                      {el.learning > 0 && <span className="text-[10px] text-amber-400 ml-1">(+{el.learning} đang học)</span>}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${el.complete ? 'bg-[#34A853]' : 'bg-[#4285F4]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[var(--border-default)] flex flex-wrap gap-1.5">
            {degreeAudit.conditions.map(c => (
              <span
                key={c.id}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border ${
                  c.passed
                    ? 'bg-emerald-500/12 text-emerald-400 border-emerald-500/30'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]'
                }`}
              >
                {c.passed ? '✓' : '○'} {c.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Grade Distribution + What-If Simulator & Improvement ROI */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Letter Grade Distribution & Stability */}
          <div className="glass p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 flex items-center justify-center text-purple-400">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">Phân bổ điểm chữ &amp; Độ ổn định</h4>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {dist.totalGradedSubjects} môn đã có điểm · Độ lệch chuẩn kỳ σ = {dist.semStdDev.toFixed(2)}
                  </p>
                </div>
              </div>
              {dist.semDeltaLast !== null && (
                <span className={`badge tabular-nums ${dist.semDeltaLast >= 0 ? 'badge-green' : 'badge-red'}`}>
                  {dist.semDeltaLast >= 0 ? '↑' : '↓'} {Math.abs(dist.semDeltaLast).toFixed(2)} vs kỳ trước
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              {dist.buckets.map(b => {
                const widthPct = Math.round((b.count / maxBucketCount) * 100);
                const barColor =
                  b.letter === 'A+' || b.letter === 'A'
                    ? 'bg-[#34A853]'
                    : b.letter === 'B+' || b.letter === 'B'
                      ? 'bg-[#4285F4]'
                      : b.letter === 'C+' || b.letter === 'C'
                        ? 'bg-[#FBBC05]'
                        : 'bg-[#EA4335]';
                return (
                  <div key={b.letter} className="flex items-center gap-2 text-xs">
                    <span className="w-6 font-black text-[var(--text-primary)] tabular-nums">{b.letter}</span>
                    <div className="flex-1 h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${b.count ? Math.max(6, widthPct) : 0}%` }} />
                    </div>
                    <span className="w-24 text-right text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {b.count} môn · {b.credits} TC
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* What-If CPA Simulator & Top Improvement ROI */}
          <div className="glass p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-400">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">Mô phỏng What-If &amp; Cải thiện CPA</h4>
                  <p className="text-[11px] text-[var(--text-secondary)]">Thử điểm giả lập — không ghi đè điểm thật</p>
                </div>
              </div>
              {hasSim && (
                <button
                  type="button"
                  onClick={() => setWhatIfOverrides({})}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]"
                >
                  <RotateCcw className="w-3 h-3" /> Đặt lại
                </button>
              )}
            </div>

            {hasSim && (
              <div className="p-3 rounded-xl bg-[#4285F4]/10 border border-[#4285F4]/30 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">CPA Dự kiến sau giả lập</div>
                  <div className="text-lg font-black text-[var(--text-primary)] tabular-nums">
                    {simulated.projectedCpa4}{' '}
                    <span className="text-xs font-bold text-[var(--text-secondary)]">(Hệ 10: {simulated.projectedCpa10})</span>
                  </div>
                </div>
                <div className={`text-right text-xs font-black tabular-nums ${simulated.delta4 >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  <div>{simulated.delta4 >= 0 ? '+' : ''}{simulated.delta4.toFixed(2)} (Hệ 4)</div>
                  <div>{simulated.delta10 >= 0 ? '+' : ''}{simulated.delta10.toFixed(2)} (Hệ 10)</div>
                </div>
              </div>
            )}

            {/* Add any subject to simulate */}
            <div className="flex gap-2">
              <select
                aria-label="Chọn môn học để mô phỏng"
                value={customSubjectId}
                onChange={e => setCustomSubjectId(e.target.value)}
                className="flex-1 min-w-0 text-xs rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] px-2.5 py-2 text-[var(--text-primary)] outline-none"
              >
                <option value="">+ Chọn môn bất kỳ để thử điểm…</option>
                {subjectDatabase.filter(s => !s.excludeCPA).map(s => (
                  <option key={s.id} value={s.id}>{s.code} · {s.name} ({s.credits} TC)</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!customSubjectId}
                onClick={() => {
                  if (!customSubjectId) return;
                  setWhatIfOverrides(prev => ({ ...prev, [customSubjectId]: prev[customSubjectId] || '9.0' }));
                  setCustomSubjectId('');
                }}
                className="px-3 py-2 rounded-xl bg-[#1A73E8] hover:bg-[#1557B0] disabled:opacity-40 text-white text-xs font-bold shrink-0"
              >
                Thử
              </button>
            </div>

            {activeSimSubjects.length > 0 && (
              <div className="space-y-2 max-h-36 overflow-y-auto pr-1 custom-scrollbar">
                {activeSimSubjects.map(sub => {
                  const val = whatIfOverrides[sub.id] ?? '';
                  return (
                    <div key={sub.id} className="flex items-center gap-2 p-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{sub.name}</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">{sub.code} · {sub.credits} TC</div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        placeholder="Hệ 10"
                        aria-label={`Điểm giả lập ${sub.code}`}
                        value={val}
                        onChange={e => {
                          const raw = e.target.value;
                          setWhatIfOverrides(prev => {
                            if (raw === '') {
                              const next = { ...prev };
                              delete next[sub.id];
                              return next;
                            }
                            return { ...prev, [sub.id]: raw };
                          });
                        }}
                        className="w-16 text-center text-xs font-bold rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] px-1.5 py-1 text-[var(--text-primary)] tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {/* Top Improvement ROI recommendations */}
            {roiList.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-default)] space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-[var(--text-secondary)] flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-emerald-400" />
                  Top môn học cải thiện nâng CPA mạnh nhất (nếu lên A+)
                </div>
                {roiList.map(item => (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-xs py-1">
                    <span className="truncate text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">{item.code}</strong> ({item.currentLetter} · {item.credits}TC)
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-emerald-400 tabular-nums">+{item.deltaCpa.toFixed(2)} CPA</span>
                      <button
                        type="button"
                        onClick={() => setWhatIfOverrides(prev => ({ ...prev, [item.id]: '9.2' }))}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#4285F4]/15 text-[#4285F4] hover:bg-[#4285F4]/25"
                      >
                        Thử A+
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
