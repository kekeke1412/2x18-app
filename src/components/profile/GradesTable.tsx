import React, { useState, useMemo } from 'react';
import { CheckCircle, Download, Edit3, Save, XCircle, RotateCcw, Trash2, Upload, Printer, Sliders } from 'lucide-react';
import { subjectDatabase, electiveLimits } from '../../data';
import { calcGpaStats, exportGradesToCSV, calcGradeResult, isActiveElectiveSelection, normalizeRetakes, WEIGHT_PRESETS, normalizeWeights } from '../../utils/gradeUtils';
import { parseOneVnuTranscriptText } from '../../utils/gradeAnalytics';
import { SEMESTERS } from '../../constants/profileConstants';
import GlassDialog from '../ui/GlassDialog';
import { GradeAnalyticsPanel } from './GradeAnalyticsPanel';

const fmtScoreCell = (v) => (v !== '' && v !== null && v !== undefined ? v : '—');
const isEmptyRetake = (rt) =>
  !rt ||
  (!rt.semester &&
    (!rt.status || rt.status === 'Chưa học') &&
    fmtScoreCell(rt.he10) === '—' &&
    fmtScoreCell(rt.cc) === '—' &&
    fmtScoreCell(rt.gk) === '—' &&
    fmtScoreCell(rt.ck) === '—');

function GradeRow({ subject, grades, onGradeChange, isEditing, isDimmed }) {
  const g = grades[subject.id] || {};
  const isExclude = subject.excludeCPA;

  let st = g.status || 'Chưa học';
  if (isDimmed) st = 'Không học';

  const statusOpts = isExclude
    ? ['Chưa học', 'Đang học', 'Đạt', 'Chưa đạt', 'Không học']
    : ['Chưa học', 'Đang học', 'Đã học', 'Được miễn', 'Không học'];

  const r = isExclude ? { he10: '—', chu: '—', he4: '—' } : calcGradeResult(g);
  const directHe10Val = g.he10 !== undefined && g.he10 !== null && g.he10 !== ''
    ? g.he10
    : (r.he10 !== '—' ? r.he10 : '');

  const gradeColor = (v) => {
    const n = parseFloat(v);
    if (isNaN(n)) return 'text-gray-600';
    if (n >= 8.5) return 'text-green-400'; if (n >= 7.0) return 'text-blue-400';
    if (n >= 5.5) return 'text-yellow-400'; return 'text-red-400';
  };

  const inp = (field) => (
    <input type="number" min="0" max="10" step="0.1"
      aria-label={`${subject.code} ${field.toUpperCase()}`}
      value={g[field] ?? ''}
      onChange={e => {
        const raw = e.target.value;
        onGradeChange(subject.id, 'he10', '');
        if (raw === '') { onGradeChange(subject.id, field, ''); return; }
        const num = parseFloat(raw);
        if (Number.isNaN(num)) return;
        const clamped = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
        onGradeChange(subject.id, field, String(clamped));
      }}
      className="w-14 text-center text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500" />
  );

  const canEnterGrades = isEditing && !isExclude && !isDimmed && (st === 'Đã học' || st === 'Đang học');

  return (
    <tr className={`border-b border-gray-800/40 hover:bg-white/[0.02] transition-colors ${isDimmed ? 'opacity-30 grayscale pointer-events-none' : ''}`}>
      <td className="px-3 py-2.5 text-center text-xs text-gray-600">{subject.idx || ''}</td>
      <td className="px-4 py-2.5">
        <div className="text-xs font-semibold text-gray-200 leading-tight">{subject.name}</div>
        <div className="text-[10px] text-gray-600 mt-0.5 flex items-center gap-2 flex-wrap">
          <span>{subject.code} · {subject.credits}TC {isExclude && '· (Không tính CPA)'}</span>
          {canEnterGrades && (
            <select
              aria-label={`${subject.code} tỷ trọng CC-GK-CK`}
              value={normalizeWeights(g.weights).map(w => Math.round(w * 100)).join('-')}
              onChange={e => {
                const found = WEIGHT_PRESETS.find(p => p.label === e.target.value);
                if (found) {
                  onGradeChange(subject.id, 'weights', found.value);
                  onGradeChange(subject.id, 'he10', '');
                }
              }}
              className="text-[10px] bg-[#252525] border border-gray-700/80 rounded px-1 py-0.5 text-gray-300 outline-none focus:border-blue-500"
              title="Tỷ trọng CC - GK - CK"
            >
              {WEIGHT_PRESETS.map(p => (
                <option key={p.label} value={p.label}>Tỷ trọng {p.label}</option>
              ))}
            </select>
          )}
        </div>
      </td>
      <td className="px-2 py-2.5 text-center">
        {isEditing && !isDimmed ? (
          <select value={g.semester || ''} onChange={e => onGradeChange(subject.id, 'semester', e.target.value)}
            className="text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500 w-12">
            <option value="">—</option>
            {SEMESTERS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : <span className="text-xs text-gray-400">{g.semester ? `Kỳ ${g.semester}` : '—'}</span>}
      </td>
      <td className="px-2 py-2.5">
        {isEditing && !isDimmed ? (
          <select value={st} onChange={e => {
            const newStatus = e.target.value;
            onGradeChange(subject.id, 'status', newStatus);
            if (newStatus === 'Chưa học' || newStatus === 'Không học') {
              onGradeChange(subject.id, 'he10', '');
              onGradeChange(subject.id, 'cc', '');
              onGradeChange(subject.id, 'gk', '');
              onGradeChange(subject.id, 'ck', '');
            }
          }}
            className="text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500">
            <option value="">—</option>
            {statusOpts.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : (
          <span className={`text-xs font-medium ${st === 'Đã học' || st === 'Đạt' ? 'text-green-400' : st === 'Đang học' ? 'text-yellow-400' :
              st === 'Được miễn' ? 'text-blue-400' : 'text-gray-600'}`}>
            {st}
          </span>
        )}
      </td>
      <td className="px-1 py-2.5 text-center">{canEnterGrades ? inp('cc') : <span className="text-xs text-gray-400">{fmtScoreCell(g.cc)}</span>}</td>
      <td className="px-1 py-2.5 text-center">{canEnterGrades ? inp('gk') : <span className="text-xs text-gray-400">{fmtScoreCell(g.gk)}</span>}</td>
      <td className="px-1 py-2.5 text-center">{canEnterGrades ? inp('ck') : <span className="text-xs text-gray-400">{fmtScoreCell(g.ck)}</span>}</td>
      <td className={`px-2 py-2.5 text-center font-bold text-sm tabular-nums ${gradeColor(r.he10)}`}>
        {canEnterGrades ? (
          <input
            type="number"
            min="0"
            max="10"
            step="0.1"
            aria-label={`${subject.code} điểm hệ 10`}
            value={directHe10Val}
            onChange={e => {
              const raw = e.target.value;
              if (raw === '') {
                onGradeChange(subject.id, 'he10', '');
                return;
              }
              const num = parseFloat(raw);
              if (Number.isNaN(num)) return;
              const clamped = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
              onGradeChange(subject.id, 'he10', String(clamped));
            }}
            className="w-16 text-center text-xs bg-[#252525] border border-gray-700 rounded-lg px-1.5 py-1 text-white outline-none focus:border-blue-500 font-bold"
          />
        ) : (
          (st === 'Đã học' || st === 'Đang học') && r.he10 !== '—' ? r.he10 : (isExclude && (st === 'Đạt' || st === 'Chưa đạt') ? st : '—')
        )}
      </td>
      <td className={`px-2 py-2.5 text-center font-bold text-xs ${gradeColor(r.he10)}`}>{(st === 'Đã học' || st === 'Đang học') && r.chu !== '—' ? r.chu : '—'}</td>
      <td className={`px-2 py-2.5 text-center font-bold text-xs ${gradeColor(r.he4)}`}>{(st === 'Đã học' || st === 'Đang học') && r.he4 !== '—' ? r.he4 : '—'}</td>
    </tr>
  );
}

export function GradesTable({ profile, grades, onSave, canEdit }) {
  const [draftGrades, setDraftGrades] = useState(null);
  const [editBaseline, setEditBaseline] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importSemester, setImportSemester] = useState('');
  const [isApplyingImport, setIsApplyingImport] = useState(false);

  // LOG-08: When editing, work on an isolated draft so remote Firebase snapshots never overwrite unsaved input
  const localGrades = isEditing && draftGrades ? draftGrades : grades;
  const hasRemoteUpdate = isEditing && editBaseline !== null && editBaseline !== grades;

  const startEditing = () => {
    setDraftGrades(structuredClone(grades || {}));
    setEditBaseline(grades);
    setIsEditing(true);
  };

  const reloadRemoteDraft = () => {
    setDraftGrades(structuredClone(grades || {}));
    setEditBaseline(grades);
  };

  const handleChange = (subjectId, field, value) => {
    setDraftGrades(prev => {
      const base = prev || grades || {};
      return {
        ...base,
        [subjectId]: { ...(base[subjectId] || {}), [field]: value },
      };
    });
  };

  const handleRetakeChange = (subjectId, retakeIdx, field, value) => {
    setDraftGrades(prev => {
      const base = prev || grades || {};
      const subGrade = base[subjectId] || {};
      const list = [...normalizeRetakes(subGrade.retakes)];
      while (list.length <= retakeIdx) {
        list.push({ status: 'Chưa học', semester: '', he10: '', cc: '', gk: '', ck: '' });
      }
      const nextItem = { ...list[retakeIdx], [field]: value };
      if (field === 'cc' || field === 'gk' || field === 'ck') {
        nextItem.he10 = '';
      }
      if (field === 'status' && value === 'Chưa học') {
        nextItem.he10 = '';
        nextItem.cc = '';
        nextItem.gk = '';
        nextItem.ck = '';
      }
      list[retakeIdx] = nextItem;
      return {
        ...base,
        [subjectId]: { ...subGrade, retakes: list },
      };
    });
  };

  const handleRemoveRetake = (subjectId, retakeIdx) => {
    setDraftGrades(prev => {
      const base = prev || grades || {};
      const subGrade = base[subjectId] || {};
      const list = normalizeRetakes(subGrade.retakes).filter((_, i) => i !== retakeIdx);
      return {
        ...base,
        [subjectId]: { ...subGrade, retakes: list.length ? list : null },
      };
    });
  };

  const handleSave = async () => {
    const cleaned = Object.fromEntries(
      Object.entries(localGrades || {}).map(([sid, subGrade]: [string, any]) => {
        if (!subGrade || typeof subGrade !== 'object' || !('retakes' in subGrade)) {
          return [sid, subGrade];
        }
        const pruned = normalizeRetakes(subGrade.retakes).filter(rt => !isEmptyRetake(rt));
        return [sid, { ...subGrade, retakes: pruned.length ? pruned : null }];
      })
    );
    if (await onSave(cleaned) !== false) {
      setIsEditing(false);
      setDraftGrades(null);
      setEditBaseline(null);
    }
  };

  const gpaStats = useMemo(() => calcGpaStats(localGrades), [localGrades]);
  const parsedImportRows = useMemo(
    () => parseOneVnuTranscriptText(importText, localGrades, importSemester),
    [importText, localGrades, importSemester]
  );

  const handleApplyImport = async () => {
    if (!parsedImportRows.length || isApplyingImport) return;
    setIsApplyingImport(true);
    try {
      const next = structuredClone(localGrades || {});
      for (const row of parsedImportRows) {
        const prev = next[row.subjectId] || {};
        next[row.subjectId] = {
          ...prev,
          status: row.status,
          ...(row.semester ? { semester: row.semester } : {}),
          ...(row.he10 !== '—' ? { he10: String(parseFloat(row.he10)) } : {}),
        };
      }
      if (isEditing) {
        setDraftGrades(next);
        setShowImport(false);
        setImportText('');
      } else {
        const saved = await onSave(next);
        if (saved !== false) {
          setShowImport(false);
          setImportText('');
        }
      }
    } finally {
      setIsApplyingImport(false);
    }
  };

  return (
    <div className="print-transcript">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-5">
        {[
          {
            label: 'CPA Tích lũy (Hệ 4)',
            value: gpaStats.cpa,
            sub: gpaStats.cpa10 !== '—' ? `Hệ 10: ${gpaStats.cpa10}` : undefined,
            color: 'text-green-400',
          },
          { label: 'Tín chỉ đạt', value: `${gpaStats.credits}/133`, color: 'text-blue-400' },
          {
            label: 'TC trượt (Điểm F)', value: gpaStats.failed?.length
              ? `${gpaStats.failed.reduce((s, f) => s + f.credits, 0)} TC`
              : '0 TC',
            color: gpaStats.failed?.length ? 'text-red-400' : 'text-gray-500'
          },
          { label: 'Đang học', value: `${gpaStats.learning} môn`, color: 'text-yellow-400' },
          { label: 'Đã hoàn thành', value: `${gpaStats.done} môn`, color: 'text-purple-400' },
        ].map(s => (
          <div key={s.label} className="bg-[#1a1a1a] border border-gray-800/60 rounded-2xl p-4">
            <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">{s.label}</div>
            <div className={`text-2xl font-black tabular-nums ${s.color}`}>{s.value}</div>
            {s.sub && <div className="text-[11px] font-semibold text-gray-400 mt-1 tabular-nums">{s.sub}</div>}
          </div>
        ))}
      </div>

      {Object.keys(gpaStats.semGPA).length > 0 && (
        <div className="flex gap-3 mb-5 overflow-x-auto pb-1 custom-scrollbar">
          {Object.entries(gpaStats.semGPA).sort(([a], [b]) => Number(a) - Number(b)).map(([k, v]) => (
            <div key={k} className="bg-[#1a1a1a] border border-gray-800/60 rounded-xl px-5 py-3 text-center shrink-0">
              <div className="text-[10px] text-gray-500 font-bold uppercase">Học kỳ {k}</div>
              <div className="text-xl font-black text-green-400 tabular-nums">{v}</div>
              <div className="text-[11px] font-semibold text-gray-400 mt-0.5 tabular-nums">
                Hệ 10: {gpaStats.semGPA10?.[k] || '—'}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-col gap-1.5 text-[11px] text-gray-500 bg-[#1a1a1a] border border-gray-800/60 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2">
          <CheckCircle className="w-3.5 h-3.5 text-green-400 shrink-0" />
          <span>Theo quy chế ĐHQGHN (3626/QĐ-ĐHQGHN): điểm <strong className="text-red-400">F</strong> vẫn tính vào mẫu số CPA (0.0) cho đến khi học lại đạt điểm cao hơn; không tính vào tín chỉ tích lũy hay số môn hoàn thành.</span>
        </div>
        <div className="flex items-center gap-2">
          <CheckCircle className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span>Các môn Thể chất, QPAN, Kỹ năng bổ trợ chỉ ghi nhận <strong className="text-blue-400">Đạt/Chưa đạt</strong> và không tính vào CPA.</span>
        </div>
      </div>

      {isEditing && hasRemoteUpdate && (
        <div className="mb-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
          <span>Bảng điểm có cập nhật mới từ máy chủ. Bản nháp đang sửa của bạn vẫn được giữ nguyên.</span>
          <button
            type="button"
            onClick={reloadRemoteDraft}
            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 font-bold text-amber-200 shrink-0"
          >
            Tải bản mới
          </button>
        </div>
      )}


      <div className="bg-[#1a1a1a] border border-gray-800/60 rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-gray-800/60 sticky top-0 bg-[#1a1a1a] z-10">
          <h3 className="font-bold text-white text-sm">Bảng điểm · {subjectDatabase.length} môn</h3>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setShowAnalytics(prev => !prev)}
              className={`flex items-center gap-1.5 text-xs border px-3 py-1.5 rounded-xl transition-all font-bold ${
                showAnalytics
                  ? 'text-white bg-purple-600 border-purple-500'
                  : 'text-purple-400 border-purple-500/25 hover:bg-purple-500/10'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> Phân tích &amp; Mô phỏng
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="flex items-center gap-1.5 text-xs text-cyan-400 border border-cyan-500/25 px-3 py-1.5 rounded-xl hover:bg-cyan-500/10 transition-all font-bold"
              >
                <Upload className="w-3.5 h-3.5" /> Nhập OneVNU
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 text-xs text-gray-300 border border-gray-700 px-3 py-1.5 rounded-xl hover:bg-white/5 transition-all font-bold"
            >
              <Printer className="w-3.5 h-3.5" /> In / PDF
            </button>
            <button onClick={() => exportGradesToCSV(profile, localGrades)}
              className="flex items-center gap-1.5 text-xs text-green-400 border border-green-500/20 px-3 py-1.5 rounded-xl hover:bg-green-500/10 transition-all font-bold">
              <Download className="w-3.5 h-3.5" /> Xuất CSV
            </button>
            {canEdit && !isEditing && (
              <button onClick={startEditing}
                className="flex items-center gap-1.5 text-xs text-blue-400 border border-blue-500/20 px-3 py-1.5 rounded-xl hover:bg-blue-500/10 transition-all font-bold">
                <Edit3 className="w-3.5 h-3.5" /> Sửa
              </button>
            )}
            {canEdit && isEditing && (
              <button onClick={handleSave}
                className="flex items-center gap-1.5 text-xs text-white bg-blue-600 hover:bg-blue-500 px-3 py-1.5 rounded-xl transition-all font-bold">
                <Save className="w-3.5 h-3.5" /> Lưu
              </button>
            )}
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <div className={`w-2 h-2 rounded-full ${isEditing ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
              {isEditing ? 'Đang chỉnh sửa' : 'Chỉ xem'}
            </div>
          </div>
        </div>
        {showAnalytics && (
          <div className="p-4 sm:p-5 border-b border-gray-800/60 bg-[#141414]">
            <GradeAnalyticsPanel grades={localGrades} />
          </div>
        )}
        <div className="overflow-x-auto overflow-y-auto max-h-[55vh] custom-scrollbar">
          <table className="w-full text-sm text-left">
            <thead className="text-[10px] font-black uppercase text-gray-500 bg-[#1e1e1e] sticky top-0 z-10">
              <tr>
                <th className="px-3 py-3 text-center border-b border-gray-800">#</th>
                <th className="px-4 py-3 border-b border-gray-800 min-w-[200px]">Môn học</th>
                <th className="px-2 py-3 text-center border-b border-gray-800">Kỳ</th>
                <th className="px-2 py-3 border-b border-gray-800">Trạng thái</th>
                <th className="px-1 py-3 text-center border-b border-gray-800">CC</th>
                <th className="px-1 py-3 text-center border-b border-gray-800">GK</th>
                <th className="px-1 py-3 text-center border-b border-gray-800">CK</th>
                <th className="px-2 py-3 text-center border-b border-gray-800">Hệ 10</th>
                <th className="px-2 py-3 text-center border-b border-gray-800">Chữ</th>
                <th className="px-2 py-3 text-center border-b border-gray-800">Hệ 4</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const groups = [];
                const groupMap = {};
                subjectDatabase.forEach((sub, i) => {
                  const key = sub.type;
                  if (!groupMap[key]) {
                    groupMap[key] = { label: key, subjects: [] };
                    groups.push(groupMap[key]);
                  }
                  groupMap[key].subjects.push({ ...sub, idx: i + 1 });
                });

                const groupCredits = {};
                subjectDatabase.forEach(sub => {
                  if (sub.electiveGroup) {
                    if (isActiveElectiveSelection(sub, localGrades[sub.id])) {
                      groupCredits[sub.electiveGroup] = (groupCredits[sub.electiveGroup] || 0) + sub.credits;
                    }
                  }
                });

                const groupColors = [
                  'text-sky-400 bg-sky-500/10 border-sky-500/20',
                  'text-violet-400 bg-violet-500/10 border-violet-500/20',
                  'text-amber-400 bg-amber-500/10 border-amber-500/20',
                  'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                  'text-rose-400 bg-rose-500/10 border-rose-500/20',
                  'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
                  'text-orange-400 bg-orange-500/10 border-orange-500/20',
                  'text-pink-400 bg-pink-500/10 border-pink-500/20',
                ];

                return groups.map((group, gi) => {
                  const colorCls = groupColors[gi % groupColors.length];
                  const totalCredits = group.subjects.reduce((s, sub) => s + sub.credits, 0);
                  return (
                    <React.Fragment key={group.label}>
                      <tr className="bg-[#1e1e1e]">
                        <td colSpan={10} className="px-4 py-2 border-y border-gray-800/60">
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg border ${colorCls}`}>
                              {group.label}
                            </span>
                            <span className="text-[10px] text-gray-600 font-medium">
                              {group.subjects.length} môn · {totalCredits} tín chỉ
                            </span>
                          </div>
                        </td>
                      </tr>
                      {group.subjects.map(sub => {
                        const limit = sub.electiveGroup ? electiveLimits[sub.electiveGroup] : 0;
                        const currentCr = sub.electiveGroup ? (groupCredits[sub.electiveGroup] || 0) : 0;
                        const gSub = localGrades[sub.id];
                        const isActive = isActiveElectiveSelection(sub, gSub);
                        const isDimmed = Boolean(sub.electiveGroup && currentCr >= limit && !isActive && gSub?.status !== 'Đã học');

                        return (
                          <GradeRow key={sub.id} subject={sub} grades={localGrades}
                            onGradeChange={handleChange} isEditing={isEditing} isDimmed={isDimmed} />
                        );
                      })}
                    </React.Fragment>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {gpaStats.retakeEntries && gpaStats.retakeEntries.length > 0 && (
        <div className="mt-5 bg-[#1a1a1a] border border-red-500/20 rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-red-500/5 border-b border-red-500/20">
            <div className="flex items-center gap-2.5">
              {gpaStats.failed.length > 0 ? (
                <XCircle className="w-4 h-4 text-red-400 shrink-0" />
              ) : (
                <CheckCircle className="w-4 h-4 text-green-400 shrink-0" />
              )}
              <div>
                <span className={`font-bold text-sm ${gpaStats.failed.length > 0 ? 'text-red-300' : 'text-green-300'}`}>
                  {gpaStats.failed.length > 0
                    ? `Môn trượt & Học lại (${gpaStats.failed.length} môn đang nợ · ${gpaStats.failed.reduce((s, f) => s + f.credits, 0)} TC)`
                    : `Lịch sử học lại (Đã qua toàn bộ ${gpaStats.retakeEntries.length} môn)`}
                </span>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Nhập kỳ &amp; điểm học lại ngay bên dưới để giữ nguyên GPA kỳ trượt cũ và tính đúng GPA kỳ học lại. Nếu trượt tiếp, dòng mới sẽ tự mở bên dưới.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canEdit && !isEditing && (
                <button
                  type="button"
                  onClick={startEditing}
                  className="flex items-center gap-1.5 text-xs text-blue-400 border border-blue-500/25 px-3 py-1.5 rounded-xl hover:bg-blue-500/10 transition-all font-bold"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Nhập điểm học lại
                </button>
              )}
              {canEdit && isEditing && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="flex items-center gap-1.5 text-xs text-white bg-blue-600 hover:bg-blue-500 px-3 py-1.5 rounded-xl transition-all font-bold"
                >
                  <Save className="w-3.5 h-3.5" /> Lưu
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-[10px] font-black uppercase text-gray-500 bg-[#1e1e1e]">
                <tr>
                  <th className="px-4 py-2.5 border-b border-gray-800 min-w-[210px]">Môn học / Lần học</th>
                  <th className="px-2 py-2.5 text-center border-b border-gray-800">Kỳ</th>
                  <th className="px-2 py-2.5 border-b border-gray-800">Trạng thái</th>
                  <th className="px-1 py-2.5 text-center border-b border-gray-800">CC</th>
                  <th className="px-1 py-2.5 text-center border-b border-gray-800">GK</th>
                  <th className="px-1 py-2.5 text-center border-b border-gray-800">CK</th>
                  <th className="px-2 py-2.5 text-center border-b border-gray-800">Hệ 10</th>
                  <th className="px-2 py-2.5 text-center border-b border-gray-800">Chữ</th>
                  <th className="px-2 py-2.5 text-center border-b border-gray-800">Hệ 4</th>
                  {isEditing && <th className="px-2 py-2.5 text-center border-b border-gray-800 w-9" />}
                </tr>
              </thead>
              <tbody>
                {gpaStats.retakeEntries.map(entry => {
                  const savedRetakes = entry.retakes || [];
                  const lastRt = savedRetakes[savedRetakes.length - 1];
                  const lastRtRes = lastRt && lastRt.status === 'Đã học' ? calcGradeResult(lastRt) : null;
                  const lastRtFailed = Boolean(lastRtRes && !Number.isNaN(parseFloat(lastRtRes.he4)) && parseFloat(lastRtRes.he4) < 1.0);
                  const needsNextRow = isEditing && (savedRetakes.length === 0 || lastRtFailed);
                  const displayRetakes = needsNextRow
                    ? [...savedRetakes, { status: 'Chưa học', semester: '', he10: '', cc: '', gk: '', ck: '' }]
                    : savedRetakes;

                  const scoreInput = (rtIdx, rt, field) => (
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      aria-label={`${entry.code} học lại lần ${rtIdx + 1} ${field.toUpperCase()}`}
                      value={rt[field] ?? ''}
                      onChange={e => {
                        const raw = e.target.value;
                        if (raw === '') { handleRetakeChange(entry.id, rtIdx, field, ''); return; }
                        const num = parseFloat(raw);
                        if (Number.isNaN(num)) return;
                        const clamped = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
                        handleRetakeChange(entry.id, rtIdx, field, String(clamped));
                      }}
                      className="w-14 text-center text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500"
                    />
                  );

                  const retakeGradeColor = (v) => {
                    const n = parseFloat(v);
                    if (Number.isNaN(n)) return 'text-gray-600';
                    if (n >= 8.5) return 'text-green-400';
                    if (n >= 7.0) return 'text-blue-400';
                    if (n >= 5.5) return 'text-yellow-400';
                    return 'text-red-400';
                  };

                  return (
                    <React.Fragment key={entry.id}>
                      {/* Original failed attempt row (kept intact for original semester GPA) */}
                      <tr className="border-b border-gray-800/40 bg-red-500/[0.03]">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-gray-200">{entry.name}</span>
                            {entry.passed ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/25">
                                ✓ Đã qua môn
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/25">
                                Lần 1 · Trượt
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-gray-500 mt-0.5">
                            {entry.code} · {entry.credits} TC · Giữ nguyên điểm gốc ở {entry.original.semester ? `Kỳ ${entry.original.semester}` : 'kỳ cũ'}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-center text-xs text-gray-400">
                          {entry.original.semester ? `Kỳ ${entry.original.semester}` : '—'}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-medium text-red-400">Đã học (F)</td>
                        <td className="px-1 py-2.5 text-center text-xs text-gray-500">{fmtScoreCell(localGrades[entry.id]?.cc)}</td>
                        <td className="px-1 py-2.5 text-center text-xs text-gray-500">{fmtScoreCell(localGrades[entry.id]?.gk)}</td>
                        <td className="px-1 py-2.5 text-center text-xs text-gray-500">{fmtScoreCell(localGrades[entry.id]?.ck)}</td>
                        <td className="px-2 py-2.5 text-center text-sm font-bold text-red-400 tabular-nums">{entry.original.he10}</td>
                        <td className="px-2 py-2.5 text-center text-xs font-bold text-red-400">{entry.original.chu}</td>
                        <td className="px-2 py-2.5 text-center text-xs font-bold text-red-400 tabular-nums">{entry.original.he4}</td>
                        {isEditing && <td />}
                      </tr>

                      {/* Retake rows (auto-adds next row underneath if previous retake also failed!) */}
                      {displayRetakes.map((rt, rtIdx) => {
                        const rtStatus = rt.status || 'Chưa học';
                        const rtRes = calcGradeResult(rt);
                        const rtDirectHe10 = rt.he10 !== undefined && rt.he10 !== null && rt.he10 !== ''
                          ? rt.he10
                          : (rtRes.he10 !== '—' ? rtRes.he10 : '');
                        const rtHe4Num = parseFloat(rtRes.he4);
                        const isScored = (rtStatus === 'Đã học' || rtStatus === 'Đang học') && rtRes.he10 !== '—';
                        const rtPassed = rtStatus === 'Đã học' && !Number.isNaN(rtHe4Num) && rtHe4Num >= 1.0;
                        const rtFailed = rtStatus === 'Đã học' && !Number.isNaN(rtHe4Num) && rtHe4Num < 1.0;
                        const canEnterRt = isEditing && (rtStatus === 'Đã học' || rtStatus === 'Đang học');
                        const isPlaceholderRow = rtIdx >= savedRetakes.length;

                        return (
                          <tr
                            key={`${entry.id}-retake-${rtIdx}`}
                            className={`border-b border-gray-800/40 transition-colors ${
                              rtPassed
                                ? 'bg-green-500/[0.04]'
                                : rtFailed
                                  ? 'bg-red-500/[0.04]'
                                  : 'bg-[#171717] hover:bg-white/[0.02]'
                            }`}
                          >
                            <td className="px-4 py-2.5 pl-8">
                              <div className="flex items-center gap-2 flex-wrap">
                                <RotateCcw className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                <span className="text-xs font-semibold text-gray-300">
                                  Học lại lần {rtIdx + 1}
                                </span>
                                {rtPassed && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-500/15 text-green-400">
                                    Đạt
                                  </span>
                                )}
                                {rtFailed && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/15 text-red-400">
                                    Trượt tiếp
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              {isEditing ? (
                                <select
                                  aria-label={`${entry.code} học lại lần ${rtIdx + 1} kỳ`}
                                  value={rt.semester || ''}
                                  onChange={e => handleRetakeChange(entry.id, rtIdx, 'semester', e.target.value)}
                                  className="text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500 w-12"
                                >
                                  <option value="">—</option>
                                  {SEMESTERS.map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                              ) : (
                                <span className="text-xs text-gray-400">{rt.semester ? `Kỳ ${rt.semester}` : '—'}</span>
                              )}
                            </td>
                            <td className="px-2 py-2.5">
                              {isEditing ? (
                                <select
                                  aria-label={`${entry.code} học lại lần ${rtIdx + 1} trạng thái`}
                                  value={rtStatus}
                                  onChange={e => handleRetakeChange(entry.id, rtIdx, 'status', e.target.value)}
                                  className="text-xs bg-[#252525] border border-gray-700 rounded-lg px-1 py-1 text-white outline-none focus:border-blue-500"
                                >
                                  {['Chưa học', 'Đang học', 'Đã học'].map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  className={`text-xs font-medium ${
                                    rtStatus === 'Đã học'
                                      ? rtPassed ? 'text-green-400' : 'text-red-400'
                                      : rtStatus === 'Đang học'
                                        ? 'text-yellow-400'
                                        : 'text-gray-500'
                                  }`}
                                >
                                  {rtStatus}
                                </span>
                              )}
                            </td>
                            <td className="px-1 py-2.5 text-center">
                              {canEnterRt ? scoreInput(rtIdx, rt, 'cc') : <span className="text-xs text-gray-400">{fmtScoreCell(rt.cc)}</span>}
                            </td>
                            <td className="px-1 py-2.5 text-center">
                              {canEnterRt ? scoreInput(rtIdx, rt, 'gk') : <span className="text-xs text-gray-400">{fmtScoreCell(rt.gk)}</span>}
                            </td>
                            <td className="px-1 py-2.5 text-center">
                              {canEnterRt ? scoreInput(rtIdx, rt, 'ck') : <span className="text-xs text-gray-400">{fmtScoreCell(rt.ck)}</span>}
                            </td>
                            <td className={`px-2 py-2.5 text-center font-bold text-sm tabular-nums ${retakeGradeColor(rtRes.he10)}`}>
                              {canEnterRt ? (
                                <input
                                  type="number"
                                  min="0"
                                  max="10"
                                  step="0.1"
                                  aria-label={`${entry.code} học lại lần ${rtIdx + 1} hệ 10`}
                                  value={rtDirectHe10}
                                  onChange={e => {
                                    const raw = e.target.value;
                                    if (raw === '') { handleRetakeChange(entry.id, rtIdx, 'he10', ''); return; }
                                    const num = parseFloat(raw);
                                    if (Number.isNaN(num)) return;
                                    const clamped = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
                                    handleRetakeChange(entry.id, rtIdx, 'he10', String(clamped));
                                  }}
                                  className="w-16 text-center text-xs bg-[#252525] border border-gray-700 rounded-lg px-1.5 py-1 text-white outline-none focus:border-blue-500 font-bold"
                                />
                              ) : (
                                isScored ? rtRes.he10 : '—'
                              )}
                            </td>
                            <td className={`px-2 py-2.5 text-center font-bold text-xs ${retakeGradeColor(rtRes.he10)}`}>
                              {isScored ? rtRes.chu : '—'}
                            </td>
                            <td className={`px-2 py-2.5 text-center font-bold text-xs tabular-nums ${retakeGradeColor(rtRes.he4)}`}>
                              {isScored ? rtRes.he4 : '—'}
                            </td>
                            {isEditing && (
                              <td className="px-2 py-2.5 text-center">
                                {!isPlaceholderRow && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveRetake(entry.id, rtIdx)}
                                    aria-label={`Xóa học lại lần ${rtIdx + 1}`}
                                    className="p-1 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 bg-red-500/5 border-t border-red-500/10 text-[10px] text-gray-400">
            ℹ GPA từng kỳ tính đúng theo kỳ học của mỗi lần học (kỳ gốc giữ nguyên F, kỳ học lại tính điểm lần học lại). CPA tích lũy lấy điểm cao nhất của môn đó (chỉ tính 1 lần tín chỉ).
          </div>
        </div>
      )}

      {/* OneVNU / CSV Quick Import Dialog */}
      <GlassDialog
        open={showImport}
        onClose={() => setShowImport(false)}
        title="Nhập điểm nhanh từ OneVNU / CSV"
        subtitle="Dán văn bản sao chép từ bảng điểm hoặc chọn file CSV — tự động khớp theo mã môn"
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-secondary)]">
              Nhận diện: <strong className="text-[var(--text-primary)]">{parsedImportRows.length}</strong> môn học
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border-default)] text-xs font-bold text-[var(--text-secondary)]"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!parsedImportRows.length || isApplyingImport}
                onClick={handleApplyImport}
                className="px-4 py-2 rounded-xl bg-[#1A73E8] hover:bg-[#1557B0] disabled:opacity-40 text-white text-xs font-bold"
              >
                {isApplyingImport ? 'Đang lưu…' : `Áp dụng ${parsedImportRows.length} môn`}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-2">
              <span>Gán mặc định học kỳ:</span>
              <select
                value={importSemester}
                onChange={e => setImportSemester(e.target.value)}
                className="rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] px-2 py-1 text-xs font-bold text-[var(--text-primary)]"
              >
                <option value="">Giữ nguyên / Tự nhận</option>
                {SEMESTERS.map(s => <option key={s} value={s}>Kỳ {s}</option>)}
              </select>
            </label>
            <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-bold text-[#4285F4] cursor-pointer px-3 py-1.5 rounded-xl bg-[#4285F4]/10 border border-[#4285F4]/25">
              <Upload className="w-3.5 h-3.5" /> Chọn file CSV/TXT
              <input
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setImportText(String(reader.result || ''));
                  reader.readAsText(file);
                }}
              />
            </label>
          </div>

          <textarea
            rows={5}
            value={importText}
            onChange={e => setImportText(e.target.value)}
            placeholder={'Ví dụ dán mỗi dòng 1 môn:\nPHY1050 3 9.70\nFLF1107 5 10.00\nPHY1107 3 9.00\nHUS1022 2 8.90'}
            className="w-full rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] p-3 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[#4285F4]"
          />

          {parsedImportRows.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--border-default)] custom-scrollbar">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg-subtle)] text-[10px] uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Môn học</th>
                    <th className="px-2 py-2 text-center">Kỳ</th>
                    <th className="px-2 py-2 text-center">Cũ → Mới (Hệ 10)</th>
                    <th className="px-2 py-2 text-center">Chữ / Hệ 4</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {parsedImportRows.map(row => (
                    <tr key={row.subjectId}>
                      <td className="px-3 py-2">
                        <div className="font-bold text-[var(--text-primary)]">{row.code}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate max-w-[200px]">{row.name}</div>
                      </td>
                      <td className="px-2 py-2 text-center text-[var(--text-secondary)]">{row.semester ? `Kỳ ${row.semester}` : '—'}</td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        <span className="text-[var(--text-muted)]">{row.previousHe10}</span>
                        <span className="mx-1">→</span>
                        <span className={`font-black ${row.isChanged ? 'text-emerald-400' : 'text-[var(--text-primary)]'}`}>{row.he10}</span>
                      </td>
                      <td className="px-2 py-2 text-center font-bold text-[#4285F4] tabular-nums">{row.chu} ({row.he4})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </GlassDialog>
    </div>
  );
}
