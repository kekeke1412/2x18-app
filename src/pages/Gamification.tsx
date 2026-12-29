import { get, runTransaction, update } from 'firebase/database';
import { store } from '../services/firebaseStore';
import { buildSeasonArchiveUpdates } from '../services/seasonArchive.js';
// src/pages/Gamification.jsx
import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { db, ref } from '../firebase';
import { uid } from '../context/AppContext';
import { motion, AnimatePresence } from 'framer-motion';
import UserAvatar from '../components/UserAvatar';
import GlassDialog from '../components/ui/GlassDialog';
import { useMembers, useContributions, useGamifTitles, useGamifAwards, useGamifSeasons, useTasks, useReports, useDocs } from '../hooks/useDomainQueries';
import { RANKS, GAMIFICATION_RULES, POINT_VALUES } from '../utils/gamificationConfig';
import { calcGpaStats } from '../utils/gradeUtils';
import { computeGradeDistribution } from '../utils/gradeAnalytics';

interface AutoBadge {
  id: string;
  icon: string;
  name: string;
  desc: string;
  unlocked: boolean;
  progress: string;
}

export function computeAutoBadges({
  grades = {},
  tasks = [],
  reports = [],
  docs = {},
  userId = '',
}: {
  grades?: Record<string, any>;
  tasks?: any[];
  reports?: any[];
  docs?: Record<string, any>;
  userId?: string;
}): AutoBadge[] {
  const stats = calcGpaStats(grades);
  const dist = computeGradeDistribution(grades);
  const cpaNum = parseFloat(stats.cpa) || 0;
  const overcomeCount = (stats.retakeEntries || []).filter(
    (e: any) => e.passed && parseFloat(e.best?.he4 || '0') >= 3.0
  ).length;

  const uploadedDocs = Object.values(docs || {}).reduce((sum: number, list: any) => {
    const arr = Array.isArray(list) ? list : Object.values(list || {});
    return sum + arr.filter((d: any) => d?.uploadedBy === userId).length;
  }, 0);
  const approvedReports = (reports || []).filter(
    (r: any) => r?.authorId === userId && r?.status === 'approved'
  ).length;
  const knowledgeTotal = uploadedDocs + approvedReports;

  const onTimeTasks = (tasks || []).filter(
    (t: any) =>
      t?.done &&
      (t.userId === userId || (Array.isArray(t.assignees) && t.assignees.includes(userId))) &&
      (typeof t.rewardDelta !== 'number' || t.rewardDelta > 0)
  ).length;

  return [
    {
      id: 'scholar',
      icon: '🎓',
      name: 'Học giả Xuất sắc',
      desc: 'Đạt CPA tích lũy từ 3.60 trở lên',
      unlocked: cpaNum >= 3.6,
      progress: cpaNum > 0 ? `CPA ${cpaNum.toFixed(2)}/3.60` : 'Chưa có điểm',
    },
    {
      id: 'aplus_streak',
      icon: '🔥',
      name: 'Chuỗi A+',
      desc: 'Đạt điểm A+ từ 5 môn học trở lên',
      unlocked: dist.aPlusCount >= 5,
      progress: `${dist.aPlusCount}/5 môn A+`,
    },
    {
      id: 'comeback',
      icon: '💪',
      name: 'Vượt khó',
      desc: 'Học lại môn trượt F và đạt từ B (≥ 3.0) trở lên',
      unlocked: overcomeCount >= 1,
      progress: overcomeCount >= 1 ? `Đã vượt ${overcomeCount} môn` : '0/1 môn',
    },
    {
      id: 'knowledge',
      icon: '📚',
      name: 'Kho tri thức',
      desc: 'Đóng góp từ 3 tài liệu môn học hoặc báo cáo đã duyệt',
      unlocked: knowledgeTotal >= 3,
      progress: `${knowledgeTotal}/3 tài liệu`,
    },
    {
      id: 'ontime',
      icon: '⚡',
      name: 'Đúng hạn tuyệt đối',
      desc: 'Hoàn thành từ 5 task đúng hạn trở lên',
      unlocked: onTimeTasks >= 5,
      progress: `${onTimeTasks}/5 task`,
    },
  ];
}

const EMBLEMS = {
  'Đồng':'◈','Bạc':'◻','Vàng':'✦','Bạch Kim':'❋',
  'Kim Cương':'◆','Tinh Anh':'⬟','Huyền Thoại':'⊛','Cao Thủ':'⚜',
};

/* helpers (avoid findLast for older envs) */
function getRankInfo(pts) {
  const p = Math.max(0, Number(pts) || 0);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) { if (p >= RANKS[i].min) idx = i; }
  return RANKS[idx];
}
function getNextRank(pts) {
  const p = Math.max(0, Number(pts) || 0);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) { if (p >= RANKS[i].min) idx = i; }
  return idx < RANKS.length - 1 ? RANKS[idx + 1] : null;
}
function getRankProgress(pts) {
  const p = Math.max(0, Number(pts) || 0);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) { if (p >= RANKS[i].min) idx = i; }
  if (idx >= RANKS.length - 1) return 100;
  const cur = RANKS[idx], nxt = RANKS[idx + 1];
  return Math.round(((p - cur.min) / (nxt.min - cur.min)) * 100);
}
function toArr(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v === 'object') return Object.values(v).filter(Boolean);
  return [];
}


/* ── Rank Badge ── */
function RankBadge({ pts, size = 'sm' }) {
  const r   = getRankInfo(pts);
  const lbl = r.sub ? `${r.tier} ${r.sub}` : r.tier;
  const emb = EMBLEMS[r.tier] || '◆';
  const cfg = { sm:{fs:9,px:6,py:2,gap:3,esz:10}, md:{fs:11,px:10,py:3,gap:4,esz:13}, lg:{fs:14,px:14,py:5,gap:5,esz:17} };
  const c   = cfg[size] || cfg.sm;
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:c.gap, padding:`${c.py}px ${c.px}px`,
      borderRadius:7, background:r.bg, border:`1px solid ${r.glow}`, color:r.color,
      fontWeight:800, fontSize:c.fs, whiteSpace:'nowrap', boxShadow:`0 0 8px ${r.glow}`, letterSpacing:'0.02em' }}>
      <span style={{ fontSize:c.esz }}>{emb}</span>{lbl}
    </span>
  );
}

/* ── Avatar Helper (maps to UserAvatar) ── */
function Avatar({ m, size, isMe }: any) {
  return <UserAvatar user={m} size={size} isMe={isMe} />;
}

/* ── Leaderboard row (UI-08, UI-09, UI-13: theme-adaptive + WCAG AA contrast) ── */
function LbRow({ m, i, currentUser }: any) {
  const isMe = m.id === currentUser?.id;
  const medals = ['🥇','🥈','🥉'];
  return (
    <motion.div 
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05 }}
      className={`flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-default)] transition-colors ${
        isMe ? 'bg-[#1A73E8]/10' : 'hover:bg-[var(--bg-subtle)]/70'
      }`}
    >
      <div className="w-7 text-center font-black text-xs shrink-0"
        style={{ color: i < 3 ? ['#d97706','#64748b','#b45309'][i] : 'var(--text-secondary)' }}>
        {i < 3 ? medals[i] : `#${i+1}`}
      </div>
      <UserAvatar user={m} size={34} isMe={isMe} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-xs sm:text-sm font-bold truncate max-w-[160px] ${isMe ? 'text-[var(--semantic-blue-text)]' : 'text-[var(--text-primary)]'}`}>
            {m.fullName}
          </span>
          {isMe && <span className="text-[9px] font-black text-[var(--semantic-blue-text)] tracking-wider">BẠN</span>}
          {m.myTitles.map(t => (
            <span key={t.id} title={t.desc}
              style={{ fontSize:9, padding:'1px 6px', borderRadius:4, fontWeight:700,
                background:`${t.color}18`, border:`1px solid ${t.color}55`, color:t.color }}>
              {t.icon} {t.name}
            </span>
          ))}
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">{m.mssv}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0 pr-1">
        <RankBadge pts={m.points} size="sm" />
        <span className="text-sm font-black min-w-[44px] text-right tabular-nums text-[var(--text-primary)]">
          {m.points}
        </span>
      </div>
    </motion.div>
  );
}

/* ══════════════════════════════════════════════════════════════
   MAIN EXPORT
══════════════════════════════════════════════════════════════ */
export default function Gamification() {
  const { currentUser, isSuperAdmin, isCore, myGrades } = useApp();
  const { data: members = [] } = useMembers();
  const { data: contributions = {} } = useContributions();
  const { data: titles = [] } = useGamifTitles();
  const { data: awards = {} } = useGamifAwards();
  const { data: seasons = [] } = useGamifSeasons();
  const { data: tasks = [] } = useTasks();
  const { data: reports = [] } = useReports();
  const { data: docs = {} } = useDocs();
  const [tab, setTab]         = useState('current');
  const [selSeason, setSelSeason] = useState(null);

  const autoBadges = useMemo(
    () =>
      computeAutoBadges({
        grades: myGrades || {},
        tasks,
        reports,
        docs,
        userId: currentUser?.id || '',
      }),
    [myGrades, tasks, reports, docs, currentUser?.id]
  );

  const myPointLedger = useMemo(() => {
    const uidMe = currentUser?.id;
    if (!uidMe) return [];
    const entries: Array<{ id: string; label: string; delta: number; date: string; kind: string }> = [];

    (tasks || []).forEach((t: any) => {
      if (!t?.done) return;
      const isMine = t.rewardedBy === uidMe || t.userId === uidMe || (Array.isArray(t.assignees) && t.assignees.includes(uidMe));
      if (!isMine) return;
      const delta = typeof t.rewardDelta === 'number' ? t.rewardDelta : POINT_VALUES.TASK_ON_TIME;
      entries.push({
        id: `task-${t.id}`,
        label: `Task: ${t.task || t.code || 'Nhiệm vụ'}`,
        delta,
        date: t.doneAt || t.deadline || '',
        kind: delta >= 0 ? 'Hoàn thành đúng hạn' : 'Hoàn thành trễ hạn',
      });
    });

    (reports || []).forEach((r: any) => {
      if (r?.authorId === uidMe && (r.rewarded || r.status === 'approved')) {
        entries.push({
          id: `rep-${r.id}`,
          label: `Báo cáo: ${r.title || 'Tài liệu'}`,
          delta: POINT_VALUES.REPORT_APPROVED,
          date: r.approvedAt || r.createdAt || '',
          kind: 'Báo cáo được duyệt',
        });
      }
    });

    Object.entries(docs || {}).forEach(([sid, list]: [string, any]) => {
      toArr(list).forEach((d: any) => {
        if (d?.uploadedBy === uidMe) {
          entries.push({
            id: `doc-${sid}-${d.id}`,
            label: `Tài liệu (${sid}): ${d.name || 'Tệp'}`,
            delta: POINT_VALUES.UPLOAD_DOC,
            date: d.uploadedAt || '',
            kind: 'Đăng tài liệu môn học',
          });
        }
      });
    });

    return entries.slice(0, 15);
  }, [currentUser?.id, tasks, reports, docs]);

  /* admin state */
  const [showAdmin, setShowAdmin]   = useState(false);
  const [aTab, setATab]             = useState('award');
  const [newTitle, setNewTitle]     = useState({ name:'', icon:'🏅', color:'#ffd700', desc:'' });
  const [awardForm, setAwardForm]   = useState({ userId:'', titleId:'' });
  const [seasonName, setSeasonName] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const activeMembers = useMemo(() => (members || []).filter(m => m.status === 'active'), [members]);

  const ranked = useMemo(() => activeMembers.map(m => ({
    ...m,
    points:   Number(contributions?.[m.id]) || 0,
    rankInfo: getRankInfo(Number(contributions?.[m.id]) || 0),
    progress: getRankProgress(Number(contributions?.[m.id]) || 0),
    myTitles: toArr(awards[m.id]).map(tid => titles.find(t => t.id === tid && !t.archived)).filter(Boolean),
  })).sort((a,b) => b.points - a.points), [activeMembers, contributions, awards, titles]);

  const me     = ranked.find(m => m.id === currentUser?.id);
  const myRank = ranked.findIndex(m => m.id === currentUser?.id) + 1;
  const canAdmin = isSuperAdmin || isCore;

  const seasonRanked = useMemo(() => {
    if (!selSeason) return [];
    const s = seasons.find(x => x.id === selSeason);
    if (!s) return [];
    return activeMembers.map(m => ({
      ...m,
      points:   Number(s.snapshot?.[m.id]) || 0,
      rankInfo: getRankInfo(Number(s.snapshot?.[m.id]) || 0),
      myTitles: toArr(s.awardSnapshot?.[m.id]).map(tid =>
        toArr(s.titleSnapshot).find(t => t.id === tid) || titles.find(t => t.id === tid)
      ).filter(Boolean),
    })).sort((a,b) => b.points - a.points);
  }, [selSeason, seasons, activeMembers, titles]);

  /* ── admin handlers ── */
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const runAdmin = async operation => {
    if (adminBusy || !isCore) return;
    setAdminBusy(true); setAdminError('');
    try { await operation(); } catch (error) { setAdminError(error.message || 'Chưa lưu được thay đổi.'); }
    finally { setAdminBusy(false); }
  };
  const handleAddTitle = () => runAdmin(async () => {
    if (!newTitle.name.trim()) return;
    await store.add('gamif_titles', { ...newTitle, id: uid(), createdAt: new Date().toISOString() });
    setNewTitle({ name:'', icon:'🏅', color:'#ffd700', desc:'' });
  });
  const handleDeleteTitle = id => runAdmin(async () => {
    // Retain awarded/history references, hide the title from future selection.
    await store.change('gamif_titles', id, title => ({ ...title, archived: true }));
  });
  const handleAward = () => runAdmin(async () => {
    if (!awardForm.userId || !awardForm.titleId) return;
    await runTransaction(ref(db, `gamif_awards/${awardForm.userId}`), value => [...new Set([...toArr(value), awardForm.titleId])]);
    setAwardForm({ userId:'', titleId:'' });
  });
  const handleRevoke = (userId, titleId) => runAdmin(async () => {
    await get(ref(db, `gamif_awards/${userId}`));
    await runTransaction(ref(db, `gamif_awards/${userId}`), value => toArr(value).filter(id => id !== titleId));
  });
  const handleResetSeason = () => runAdmin(async () => {
    if (!seasonName.trim()) return;
    const season = { id: uid(), name: seasonName.trim(), createdAt: new Date().toISOString(), createdBy: currentUser?.fullName || 'Admin' };
    // Read only allowed sub-paths and apply atomic multi-path update (no root '/' read/write needed).
    const [seasonsSnap, contribSnap, awardsSnap, titlesSnap] = await Promise.all([
      get(ref(db, 'gamif_seasons')),
      get(ref(db, '2x18_contributions')),
      get(ref(db, 'gamif_awards')),
      get(ref(db, 'gamif_titles')),
    ]);
    const updates = buildSeasonArchiveUpdates(
      {
        seasons: seasonsSnap.val() || {},
        contributions: contribSnap.val() || {},
        awards: awardsSnap.val() || {},
        titles: titlesSnap.val() || {},
      },
      season
    );
    await update(ref(db), updates);
    setSeasonName(''); setConfirmReset(false); setShowAdmin(false);
  });

  /* ──────────────────── INPUT STYLE (UI-08: theme-adaptive CSS vars) ──────────────────── */
  const inputSt = {
    width:'100%', padding:'9px 12px', borderRadius:10, boxSizing: 'border-box' as any,
    background:'var(--bg-subtle)', border:'1px solid var(--border-default)', color:'var(--text-primary)', fontSize:13,
    outline:'none',
  };
  const btnPrimary = {
    width:'100%', padding:'10px', borderRadius:10, background:'var(--google-blue)',
    border:'none', color:'#fff', fontSize:13, fontWeight:800, cursor:'pointer',
  };

  /* ══════════════════════════════════════════════════════
     RENDER
  ══════════════════════════════════════════════════════ */
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.4 }}
      className="h-full flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] relative"
    >

      {adminError && <div role="alert" className="p-4 text-[var(--semantic-red-text)] font-semibold">{adminError}</div>}

      {/* ── HEADER (UI-08 & UI-09: theme-adaptive + >=4.5:1 contrast) ── */}
      <div className="relative z-10 px-4 sm:px-6 py-3.5 border-b border-[var(--border-default)] shrink-0 glass-nav">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="m-0 text-lg sm:text-xl font-black tracking-tight text-[var(--text-primary)]">
              ⚜ Chiến Tích &amp; Vinh Danh
            </h1>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tracking-wider">
              HỆ THỐNG RANK · NHÓM 2X18 · LIVE
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {canAdmin && (
              <button type="button" onClick={() => setShowAdmin(true)}
                className="px-3 py-1.5 text-xs font-extrabold text-[var(--semantic-yellow-text)] border border-amber-500/40 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 transition-colors">
                ⚙ QUẢN LÝ
              </button>
            )}
            <div className="flex bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-xl p-0.5 overflow-x-auto">
              {[['current','Kỳ này'],['history','Lịch sử'],['titles','Danh hiệu'],['howto','Cách tính']].map(([v,l]) => (
                <button type="button" key={v} onClick={() => setTab(v)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${
                    tab===v
                      ? 'bg-[#1A73E8] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}>{l}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── BODY (UI-05 & UI-13: extra bottom padding clears MobileBottomTabBar & FAB) ── */}
      <div className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 pt-5 pb-32 lg:pb-12 relative z-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >

        {/* ════════ CURRENT SEASON ════════ */}
        {tab === 'current' && (
          <>
            {/* My rank card */}
            {me && (() => {
              const next = getNextRank(me.points);
              return (
                <motion.div 
                  initial={{ scale: 0.95 }}
                  animate={{ scale: 1 }}
                  style={{ marginBottom:18, padding:'18px 22px', borderRadius:16,
                  background:`linear-gradient(135deg, ${me.rankInfo.bg} 0%, rgba(255,255,255,0.015) 100%)`,
                  border:`1px solid ${me.rankInfo.glow}`, boxShadow:`0 0 28px ${me.rankInfo.glow}`,
                  display:'flex', gap:18, alignItems:'center', flexWrap:'wrap' }}>
                  <UserAvatar user={me} size={54} isMe />
                  <div style={{ flex:1, minWidth:200 }}>
                    <div className="text-[11px] text-[var(--text-secondary)] font-extrabold tracking-wider mb-1.5">RANK CỦA BẠN</div>
                    <RankBadge pts={me.points} size="lg" />
                    <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                      <div className="flex-1 min-w-[100px] h-1.5 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${me.progress}%` }}
                          style={{ height:'100%', borderRadius:99, transition:'width .6s ease',
                          background:`linear-gradient(90deg, ${me.rankInfo.color}aa, ${me.rankInfo.color})` }}/>
                      </div>
                      <span className="text-[11px] text-[var(--text-secondary)] font-bold tabular-nums">{me.progress}%</span>
                      {next && <span className="text-[11px] text-[var(--text-secondary)]">→ {next.sub?`${next.tier} ${next.sub}`:next.tier} ({next.min - me.points} điểm)</span>}
                    </div>
                    {me.myTitles.length > 0 && (
                      <div style={{ marginTop:7, display:'flex', gap:5, flexWrap:'wrap' }}>
                        {me.myTitles.map(t => (
                          <span key={t.id} style={{ fontSize:10, padding:'2px 8px', borderRadius:5, fontWeight:700,
                            background:`${t.color}18`, border:`1px solid ${t.color}44`, color:t.color }}>
                            {t.icon} {t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-4xl font-black leading-none tabular-nums text-[var(--text-primary)]">{me.points}</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-1 font-semibold">điểm · #{myRank} / {ranked.length}</div>
                  </div>
                </motion.div>
              );
            })()}

            {/* Top 3 podium */}
            {ranked.length >= 3 && (
              <div className="mb-4 p-4 sm:p-5 rounded-2xl glass grid grid-cols-3 gap-2.5">
                {[ranked[1], ranked[0], ranked[2]].map((m, ci) => {
                  if (!m) return <div key={ci}/>;
                  const isMe  = m.id === currentUser?.id;
                  const meds  = ['🥈','🥇','🥉'];
                  const hts   = [56,72,46];
                  const podGrd = [
                    'linear-gradient(to top,rgba(148,163,184,0.28),transparent)',
                    'linear-gradient(to top,rgba(251,191,36,0.28),transparent)',
                    'linear-gradient(to top,rgba(184,115,51,0.25),transparent)',
                  ];
                  const podBdr = ['rgba(148,163,184,0.4)','rgba(251,191,36,0.45)','rgba(184,115,51,0.35)'];
                  return (
                    <div key={m.id} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5,
                      marginTop: ci===1 ? 0 : 14 }}>
                      <UserAvatar user={m} size={ci===1?50:38} isMe={isMe} />
                      <div className="text-center">
                        <div className={`text-xs font-bold truncate max-w-[96px] ${isMe ? 'text-[var(--semantic-blue-text)]' : 'text-[var(--text-primary)]'}`}>
                          {m.fullName?.split(' ').pop() || '??'}
                        </div>
                        <RankBadge pts={m.points} size="sm" />
                        <div className="text-sm font-black mt-0.5 tabular-nums text-[var(--text-primary)]">{m.points}</div>
                      </div>
                      <div style={{ width:'100%', height:hts[ci], borderRadius:'8px 8px 0 0',
                        background:podGrd[ci], border:`1px solid ${podBdr[ci]}`, borderBottom:'none',
                        display:'flex', alignItems:'flex-end', justifyContent:'center', paddingBottom:6 }}>
                        <span style={{ fontSize:18 }}>{meds[ci]}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Auto Achievements & Personal Point Ledger */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
              <div className="glass p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                    🏅 Huy hiệu thành tích tự động
                  </h3>
                  <span className="text-[11px] font-bold text-emerald-400 tabular-nums">
                    {autoBadges.filter(b => b.unlocked).length}/{autoBadges.length} đã mở
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {autoBadges.map(b => (
                    <div
                      key={b.id}
                      title={b.desc}
                      className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all ${
                        b.unlocked
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-default)] opacity-60'
                      }`}
                    >
                      <span className="text-lg shrink-0">{b.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[var(--text-primary)] truncate">{b.name}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate">{b.progress}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                    📜 Lịch sử cộng / trừ điểm của bạn
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {myPointLedger.length} hoạt động
                  </span>
                </div>
                {myPointLedger.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
                    Chưa có hoạt động cộng/trừ điểm nào được ghi nhận.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                    {myPointLedger.map(item => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[var(--text-primary)] truncate">{item.label}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">{item.kind}</div>
                        </div>
                        <span
                          className={`font-black tabular-nums shrink-0 ${
                            item.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {item.delta >= 0 ? `+${item.delta}` : item.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Full list */}
            <div className="glass overflow-hidden">
              {ranked.map((m, i) => <LbRow key={m.id} m={m} i={i} currentUser={currentUser} />)}
            </div>
          </>
        )}

        {/* ════════ HISTORY (UI-08 & UI-09: theme-adaptive) ════════ */}
        {tab === 'history' && (
          <div>
            {seasons.length === 0 ? (
              <div className="text-center py-14 text-[var(--text-secondary)]">
                <div className="text-4xl mb-2.5">📭</div>
                <div className="text-sm font-medium">Chưa có kỳ học nào được lưu</div>
                {canAdmin && <div className="text-xs mt-1 text-[var(--text-muted)]">Vào &quot;Quản lý → Reset kỳ&quot; để lưu kỳ hiện tại</div>}
              </div>
            ) : (
              <>
                <div className="flex gap-2 mb-4 flex-wrap">
                  {seasons.map(s => (
                    <button type="button" key={s.id} onClick={() => setSelSeason(s.id === selSeason ? null : s.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all text-left ${
                        selSeason===s.id
                          ? 'bg-[#1A73E8]/15 border-[#1A73E8]/50 text-[var(--semantic-blue-text)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}>
                      <div>📅 {s.name}</div>
                      <div className="text-[10px] font-normal text-[var(--text-secondary)] mt-0.5">
                        {new Date(s.createdAt).toLocaleDateString('vi-VN')} · {s.createdBy}
                      </div>
                    </button>
                  ))}
                </div>
                {selSeason ? (
                  <div className="glass overflow-hidden">
                    <div className="px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/60 text-xs font-extrabold text-[var(--text-secondary)]">
                      {seasons.find(s=>s.id===selSeason)?.name} — Snapshot cuối kỳ
                    </div>
                    {seasonRanked.map((m, i) => {
                      const isMe = m.id === currentUser?.id;
                      const medals = ['🥇','🥈','🥉'];
                      return (
                        <div key={m.id} className={`flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-default)] ${
                          isMe ? 'bg-[#1A73E8]/10' : ''
                        }`}>
                          <div className="w-7 text-center font-black text-xs shrink-0"
                            style={{ color: i<3 ? ['#d97706','#64748b','#b45309'][i] : 'var(--text-secondary)' }}>
                            {i<3 ? medals[i] : `#${i+1}`}
                          </div>
                          <Avatar m={m} size={32} isMe={isMe} />
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-bold truncate ${isMe ? 'text-[var(--semantic-blue-text)]' : 'text-[var(--text-primary)]'}`}>
                              {m.fullName} {isMe && <span className="text-[9px] text-[var(--semantic-blue-text)] font-black">BẠN</span>}
                            </div>
                            {m.myTitles.length>0 && (
                              <div className="flex gap-1 mt-0.5 flex-wrap">
                                {m.myTitles.map(t => t && (
                                  <span key={t.id} style={{ fontSize:9, padding:'1px 5px', borderRadius:4,
                                    background:`${t.color}18`, border:`1px solid ${t.color}44`, color:t.color, fontWeight:700 }}>
                                    {t.icon} {t.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <RankBadge pts={m.points} size="sm" />
                            <span className="text-sm font-black min-w-[40px] text-right tabular-nums text-[var(--text-primary)]">{m.points}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-8 text-[var(--text-secondary)] text-xs">
                    Chọn một kỳ học để xem bảng xếp hạng
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ════════ TITLES SHOWCASE ════════ */}
        {tab === 'titles' && (
          <div>
            {titles.length === 0 ? (
              <div className="text-center py-14 text-[var(--text-secondary)]">
                <div className="text-4xl mb-2.5">🏅</div>
                <div className="text-sm font-medium">Chưa có danh hiệu nào được tạo</div>
                {canAdmin && <div className="text-xs mt-1 text-[var(--text-muted)]">Vào &quot;Quản lý&quot; để thêm danh hiệu</div>}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
                {titles.filter(t => !t.archived).map(t => {
                  const holders = Object.entries(awards)
                    .filter(([, tids]) => toArr(tids).includes(t.id))
                    .map(([uid]) => activeMembers.find(m => m.id === uid))
                    .filter(Boolean);
                  return (
                    <div key={t.id} className="p-4 rounded-2xl border" style={{
                      background:`${t.color}0D`, borderColor:`${t.color}44`,
                    }}>
                      <div className="flex items-center gap-2.5 mb-2">
                        <span className="text-3xl">{t.icon}</span>
                        <div>
                          <div className="text-sm font-black text-[var(--text-primary)]">{t.name}</div>
                          <div className="text-[11px] text-[var(--text-secondary)] font-semibold">Danh hiệu độc quyền</div>
                        </div>
                      </div>
                      {t.desc && <div className="text-xs text-[var(--text-secondary)] mb-2.5 leading-relaxed">{t.desc}</div>}
                      {holders.length > 0 ? (
                        <div>
                          <div className="text-[10px] text-[var(--text-secondary)] font-extrabold tracking-wider mb-1.5 uppercase">
                            Người sở hữu ({holders.length})
                          </div>
                          <div className="flex gap-1.5 flex-wrap">
                            {holders.map(m => (
                              <div key={m.id} className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                                <Avatar m={m} size={16} />
                                <span className="text-xs font-medium text-[var(--text-primary)]">{m.fullName?.split(' ').pop() || '??'}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-[var(--text-secondary)]">Chưa ai sở hữu</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════ HOW TO ════════ */}
        {tab === 'howto' && (
          <div>
            <h3 className="m-0 mb-3 text-xs font-black text-[var(--text-secondary)] tracking-wider uppercase">
              Bảng Hạng — 20 Bậc
            </h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2 mb-6">
              {RANKS.map(r => (
                <div key={r.id} style={{ padding:'9px 12px', borderRadius:12, background:r.bg, border:`1px solid ${r.glow}`,
                  display:'flex', alignItems:'center', gap:8 }}>
                  <span style={{ fontSize:15, color:r.color }}>{EMBLEMS[r.tier]||'◆'}</span>
                  <div>
                    <div className="text-xs font-extrabold text-[var(--text-primary)]">{r.tier}{r.sub?` ${r.sub}`:''}</div>
                    <div className="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums">{r.min}–{r.max===Infinity?'∞':r.max} điểm</div>
                  </div>
                </div>
              ))}
            </div>
            <h3 className="m-0 mb-3 text-xs font-black text-[var(--text-secondary)] tracking-wider uppercase">
              Cách Tích Điểm
            </h3>
            <div className="flex flex-col gap-2">
              {GAMIFICATION_RULES.map(rule => {
                const isNeg = rule.amount < 0;
                return (
                  <div key={rule.key} className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${
                    isNeg
                      ? 'bg-red-500/8 border-red-500/25'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-default)]'
                  }`}>
                    <span className="text-lg shrink-0">{rule.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className={`text-xs font-bold ${isNeg ? 'text-[var(--semantic-red-text)]' : 'text-[var(--text-primary)]'}`}>{rule.action}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{rule.note}</div>
                    </div>
                    <span className={`text-sm font-black tabular-nums shrink-0 ${isNeg ? 'text-[var(--semantic-red-text)]' : 'text-[var(--semantic-green-text)]'}`}>{rule.pts}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-[var(--text-secondary)] leading-relaxed">
              💡 <strong className="text-[var(--semantic-yellow-text)]">Lưu ý:</strong> Mọi quy tắc trên đồng bộ trực tiếp với hệ thống tính điểm tự động (chống cộng lặp vô hạn). Các khoản thưởng/phạt đặc biệt khác do Ban Điều Hành (Core Team) cộng/trừ thủ công.
            </div>
          </div>
        )}
        </motion.div>
        </AnimatePresence>
      </div>

      {/* ══════════ ADMIN MODAL via GlassDialog Top Layer (UI-02, UI-08, UI-10) ══════════ */}
      <GlassDialog
        open={Boolean(showAdmin && canAdmin)}
        onClose={() => { setShowAdmin(false); setConfirmReset(false); }}
        title="⚙ Quản lý Gamification"
        maxWidthClass="max-w-lg"
      >
        <div>
            {/* modal tabs */}
            <div className="flex gap-1 mb-4 bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-xl p-1">
              {[['award','🏅 Trao danh hiệu'],['titles','✏️ Quản lý danh hiệu'],['season','🔄 Reset kỳ']].map(([v,l]) => (
                <button type="button" key={v} onClick={()=>setATab(v)}
                  className={`flex-1 py-2 px-2 text-xs font-extrabold rounded-lg transition-all ${
                    aTab===v
                      ? 'bg-[#1A73E8] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}>{l}</button>
              ))}
            </div>

            {/* ─── Award tab ─── */}
            {aTab === 'award' && (
              <div>
                <div className="p-3.5 bg-[var(--bg-subtle)] rounded-xl border border-[var(--border-default)] mb-3.5">
                  <div className="text-xs font-extrabold text-[var(--text-secondary)] mb-2.5">Trao danh hiệu cho thành viên</div>
                  <div className="flex flex-col gap-2">
                    <select value={awardForm.userId} onChange={e=>setAwardForm(f=>({...f,userId:e.target.value}))} style={inputSt}>
                      <option value="">Chọn thành viên…</option>
                      {activeMembers.map(m=><option key={m.id} value={m.id}>{m.fullName} ({m.mssv})</option>)}
                    </select>
                    <select value={awardForm.titleId} onChange={e=>setAwardForm(f=>({...f,titleId:e.target.value}))} style={inputSt}>
                      <option value="">Chọn danh hiệu…</option>
                      {titles.filter(t => !t.archived).map(t=><option key={t.id} value={t.id}>{t.icon} {t.name}</option>)}
                    </select>
                    <button type="button" onClick={handleAward} style={btnPrimary}>Trao danh hiệu</button>
                  </div>
                </div>
                <div className="text-[11px] font-extrabold text-[var(--text-secondary)] mb-2 tracking-wider uppercase">DANH HIỆU ĐÃ TRAO</div>
                <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                  {Object.entries(awards).flatMap(([uid, tids]) => {
                    const m = activeMembers.find(x=>x.id===uid);
                    if (!m || !toArr(tids).length) return [];
                    return toArr(tids).map(tid => {
                      const t = titles.find(x=>x.id===tid);
                      if (!t) return null;
                      return (
                        <div key={uid+tid} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                          <span className="text-base">{t.icon}</span>
                          <span className="flex-1 text-xs font-semibold text-[var(--text-primary)] truncate">{m.fullName}</span>
                          <span className="text-[11px] text-[var(--text-secondary)]">{t.name}</span>
                          {canAdmin && (
                            <button type="button" onClick={()=>handleRevoke(uid,tid)}
                              className="px-2 py-1 rounded-md text-[10px] font-extrabold bg-red-500/12 border border-red-500/35 text-[var(--semantic-red-text)]">
                              Thu hồi
                            </button>
                          )}
                        </div>
                      );
                    }).filter(Boolean);
                  })}
                  {Object.values(awards).every(a=>!toArr(a).length) && (
                    <div className="text-xs text-[var(--text-secondary)] text-center py-3.5">Chưa có danh hiệu nào được trao</div>
                  )}
                </div>
              </div>
            )}

            {/* ─── Titles management ─── */}
            {aTab === 'titles' && (
              <div>
                <div className="p-3.5 bg-[var(--bg-subtle)] rounded-xl border border-[var(--border-default)] mb-3.5">
                  <div className="text-xs font-extrabold text-[var(--text-secondary)] mb-2.5">Thêm danh hiệu mới</div>
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input value={newTitle.icon} onChange={e=>setNewTitle(f=>({...f,icon:e.target.value}))}
                        placeholder="🏅" maxLength={4}
                        style={{ ...inputSt, width:50, textAlign:'center', fontSize:18, padding:'6px' }} />
                      <input value={newTitle.name} onChange={e=>setNewTitle(f=>({...f,name:e.target.value}))}
                        placeholder="Tên danh hiệu…"
                        style={{ ...inputSt, flex:1 }} />
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[var(--text-secondary)] font-bold">MÀU</span>
                        <input type="color" value={newTitle.color} onChange={e=>setNewTitle(f=>({...f,color:e.target.value}))}
                          style={{ width:32, height:32, borderRadius:6, border:'none', cursor:'pointer', padding:0, background:'none' }} />
                      </div>
                    </div>
                    <input value={newTitle.desc} onChange={e=>setNewTitle(f=>({...f,desc:e.target.value}))}
                      placeholder="Mô tả ngắn (tuỳ chọn)…" style={inputSt} />
                    {newTitle.name.trim() && (
                      <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)]">
                        <span className="text-[11px] text-[var(--text-secondary)]">Xem trước:</span>
                        <span style={{ fontSize:12, padding:'2px 8px', borderRadius:5, fontWeight:800,
                          background:`${newTitle.color}18`, border:`1px solid ${newTitle.color}44`, color:newTitle.color }}>
                          {newTitle.icon} {newTitle.name}
                        </span>
                      </div>
                    )}
                    <button type="button" onClick={handleAddTitle}
                      style={{ ...btnPrimary, background:'var(--google-green)' }}>+ Thêm danh hiệu</button>
                  </div>
                </div>
                <div className="text-[11px] font-extrabold text-[var(--text-secondary)] mb-2 tracking-wider uppercase">
                  DANH HIỆU HIỆN CÓ ({titles.length})
                </div>
                <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto custom-scrollbar">
                  {titles.filter(t => !t.archived).map(t => (
                    <div key={t.id} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border" style={{
                      background:`${t.color}0D`, borderColor:`${t.color}38` }}>
                      <span className="text-lg">{t.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-extrabold text-[var(--text-primary)]">{t.name}</div>
                        {t.desc && <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{t.desc}</div>}
                      </div>
                      {isSuperAdmin && (
                        <button type="button" onClick={()=>handleDeleteTitle(t.id)}
                          className="px-2 py-1 rounded-md text-[10px] font-extrabold bg-red-500/12 border border-red-500/35 text-[var(--semantic-red-text)]">
                          Xóa
                        </button>
                      )}
                    </div>
                  ))}
                  {titles.length===0 && <div className="text-xs text-[var(--text-secondary)] text-center py-3.5">Chưa có danh hiệu</div>}
                </div>
              </div>
            )}

            {/* ─── Season reset ─── */}
            {aTab === 'season' && (
              <div>
                <div className="p-3.5 bg-amber-500/10 rounded-xl border border-amber-500/30 mb-3.5">
                  <div className="text-xs font-black text-[var(--semantic-yellow-text)] mb-1">⚠ Reset Kỳ Học</div>
                  <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Thao tác này sẽ <strong className="text-[var(--text-primary)]">lưu snapshot toàn bộ điểm + danh hiệu</strong> kỳ hiện tại,
                    sau đó <strong className="text-[var(--semantic-red-text)]">reset điểm về 0 và xóa danh hiệu đã trao</strong>. Không thể hoàn tác.
                  </div>
                </div>
                <input value={seasonName} onChange={e=>setSeasonName(e.target.value)}
                  placeholder="Tên kỳ học (vd: Kỳ I 2025-2026)…"
                  style={{ ...inputSt, marginBottom:10 }} />
                {!confirmReset ? (
                  <button type="button" onClick={()=>seasonName.trim()&&setConfirmReset(true)}
                    disabled={!seasonName.trim()}
                    className="w-full py-2.5 rounded-xl text-xs font-extrabold border border-red-500/40 bg-red-500/12 text-[var(--semantic-red-text)] disabled:opacity-40 transition-all">
                    Lưu Snapshot &amp; Reset Kỳ
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button type="button" onClick={()=>setConfirmReset(false)}
                      className="flex-1 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)] text-xs font-extrabold">
                      Huỷ
                    </button>
                    <button type="button" onClick={handleResetSeason} disabled={adminBusy}
                      className="flex-[2] py-2.5 rounded-xl bg-[#D93025] hover:bg-[#B31412] text-white text-xs font-black disabled:opacity-50">
                      ✓ Xác nhận Reset
                    </button>
                  </div>
                )}
                {seasons.length > 0 && (
                  <div className="mt-4">
                    <div className="text-[11px] text-[var(--text-secondary)] font-extrabold tracking-wider mb-2 uppercase">Các kỳ đã lưu</div>
                    <div className="flex flex-col gap-1.5">
                      {seasons.map(s => (
                        <div key={s.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
                          <span className="text-sm">📅</span>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold text-[var(--text-primary)] truncate">{s.name}</div>
                            <div className="text-[10px] text-[var(--text-secondary)]">{new Date(s.createdAt).toLocaleDateString('vi-VN')} · {s.createdBy}</div>
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] font-semibold">
                            {Object.keys(s.snapshot||{}).length} thành viên
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
        </div>
      </GlassDialog>
    </motion.div>
  );
}
