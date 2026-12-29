// src/pages/Subjects.jsx
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  BookOpen, Search, ShieldCheck, User, ChevronDown, ChevronUp,
  FileText, X, Star, MessageSquare, Send, Plus, Trash2, Check, Edit3, Link, Users,
  CheckCircle2, Circle, Clock, Book, Pin, Sparkles, Award, ExternalLink
} from 'lucide-react';
import { subjectDatabase } from '../data';
import { useApp } from '../context/AppContext';
import { uploadToDrive } from '../services/googleApi';
import { motion, AnimatePresence } from 'framer-motion';
import UserAvatar from '../components/UserAvatar';
import GlassDialog from '../components/ui/GlassDialog';
import { safeExternalUrl, isImeComposing } from '../utils/stringUtils';
import { UPLOAD_ACCEPT_ATTR, validateUploadFile } from '../utils/fileValidation';
import { useSmeMap, useDocs, useSubjectTasks, useSubjectComments, useMembers, useReports } from '../hooks/useDomainQueries';
import { computeSubjectDifficultyMatrix } from '../utils/gradeAnalytics';
import { renderLatexString, safeSetMathHTML } from '../utils/sanitizeHtml';

const STANDARD_CHECKLIST_TEMPLATE = [
  'Tổng hợp slide & giáo trình trọng tâm',
  'Hoàn thành bài tập các chương',
  'Giải đề giữa kỳ / cuối kỳ các năm trước',
  'Hệ thống công thức & lý thuyết cốt lõi',
];

function MathInlineChunk({ latex }: { latex: string }) {
  const refEl = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    void safeSetMathHTML(refEl.current, renderLatexString(latex, false));
  }, [latex]);
  return <span ref={refEl} className="inline-block align-middle mx-0.5" />;
}

function CommentTextWithMath({ text }: { text: string }) {
  const raw = String(text || '');
  if (!raw.includes('$')) return <>{raw}</>;
  const parts = raw.split(/(\$[^$\n]+\$)/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith('$') && part.endsWith('$') && part.length > 2 ? (
          <MathInlineChunk key={idx} latex={part.slice(1, -1)} />
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

const progressColor = p => p>=80?'#22c55e':p>=50?'#3b82f6':p>=25?'#f59e0b':'#ef4444';

// Safe array coerce (handles Firebase object-as-array)
const toArr = v => {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v === 'object') return Object.values(v).filter(Boolean);
  return [];
};

const ProgressBar = ({ value, height=6 }) => (
  <div className="bg-gray-800 rounded-full overflow-hidden" style={{height}}>
    <motion.div 
      initial={{ width: 0 }}
      animate={{ width: `${Math.min(100,value)}%` }}
      transition={{ duration: 1, ease: "easeOut" }}
      className="h-full rounded-full"
      style={{background:progressColor(value)}}
    />
  </div>
);

// ── Member Checklist Progress Modal ────────────────────────────────────────
function MemberProgressModal({ member, subjectId, subjectName, onClose }) {
  const { data: subjectTasks = {} } = useSubjectTasks();
  const tasks = toArr(subjectTasks?.[subjectId]);
  const done  = tasks.filter(t => t.doneBy?.[member?.id]).length;
  const pct   = tasks.length > 0 ? Math.round(done / tasks.length * 100) : 0;

  const initials = (member?.fullName || '?').split(' ').filter(Boolean).map(w=>w[0]).slice(-2).join('').toUpperCase();

  return (
    <GlassDialog
      open={true}
      onClose={onClose}
      title={member?.fullName || 'Tiến độ thành viên'}
      subtitle={subjectName}
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--border-default)]">
          {safeExternalUrl(member?.avatarUrl)
            ? <img src={safeExternalUrl(member?.avatarUrl)!} alt="" className="w-10 h-10 rounded-xl object-cover border border-[var(--border-default)] shrink-0"/>
            : <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-bold text-sm shrink-0">{initials}</div>
          }
          <div className="flex-1 min-w-0">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs text-[var(--text-secondary)]">Tiến độ checklist</span>
              <span className="text-sm font-black" style={{color:progressColor(pct)}}>{pct}%</span>
            </div>
            <ProgressBar value={pct} height={6}/>
            <div className="text-[10px] text-[var(--text-secondary)] mt-1">{done}/{tasks.length} mục đã hoàn thành</div>
          </div>
        </div>

        {tasks.length === 0 ? (
          <div className="text-center py-8 text-[var(--text-secondary)] text-sm">SME chưa tạo checklist cho môn này.</div>
        ) : (
          <div className="space-y-1.5">
            {tasks.map((t) => {
              const checked = !!t.doneBy?.[member?.id];
              return (
                <div key={t.id}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-colors ${
                    checked
                      ? 'bg-green-500/8 border-green-500/20'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-default)]'
                  }`}>
                  <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                    checked ? 'bg-green-500' : 'bg-[var(--bg-surface)] border border-[var(--border-default)]'
                  }`}>
                    {checked && <Check className="w-2.5 h-2.5 text-white"/>}
                  </div>
                  <span className={`text-xs flex-1 leading-snug ${checked ? 'text-[var(--text-secondary)] line-through' : 'text-[var(--text-primary)]'}`}>
                    {t.title}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </GlassDialog>
  );
}
// ── Group Progress Modal ──────────────────────────────────────────────
function GroupProgressModal({ subjectId, subjectName, learners, onClose }) {
  const { data: subjectTasks = {} } = useSubjectTasks();
  const tasks = toArr(subjectTasks?.[subjectId]);
  const totalLearners = learners.length;

  return (
    <GlassDialog
      open={true}
      onClose={onClose}
      title="Thống kê Checklist Nhóm"
      subtitle={`${subjectName} · ${totalLearners} thành viên`}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-3">
        {tasks.length === 0 ? (
          <div className="text-center py-8 text-[var(--text-secondary)] text-sm">Chưa có checklist.</div>
        ) : totalLearners === 0 ? (
          <div className="text-center py-8 text-[var(--text-secondary)] text-sm">Chưa có thành viên nào đang/đã học môn này.</div>
        ) : (
          tasks.map(t => {
            const doneMembers = learners.filter(m => t.doneBy?.[m.id]);
            const doneCount = doneMembers.length;
            const pct = Math.round((doneCount / totalLearners) * 100);
            return (
              <div key={t.id} className="bg-[var(--bg-subtle)] p-3 rounded-xl border border-[var(--border-default)]">
                <div className="flex justify-between items-start mb-2 gap-2">
                  <span className="text-sm text-[var(--text-primary)] font-medium leading-snug">{t.title}</span>
                  <span className="text-xs font-bold shrink-0" style={{color:progressColor(pct)}}>{pct}%</span>
                </div>
                <ProgressBar value={pct} height={4} />
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[10px] text-[var(--text-secondary)]">{doneCount}/{totalLearners} đã hoàn thành</span>
                  <div className="flex -space-x-1.5">
                    {doneMembers.slice(0, 7).map(m => (
                      <div key={m.id} title={m.fullName} className="relative">
                        <UserAvatar user={m} size={20} className="border-2 border-[var(--bg-surface)]" />
                      </div>
                    ))}
                    {doneMembers.length > 7 && (
                      <div className="w-5 h-5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] flex items-center justify-center text-[8px] font-bold text-[var(--text-secondary)]">
                        +{doneMembers.length - 7}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </GlassDialog>
  );
}

// ── Add Doc Modal ──────────────────────────────────────────────────────────
function AddDocModal({ subject, onClose, onAdd }) {
  const { requireGoogleAuth, toast } = useApp();
  const [form, setForm] = useState({ name:'', url:'', type:'Slide bài giảng', private:false });
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  const setF  = (k,v) => setForm(f=>({...f,[k]:v}));
  const valid = form.name.trim() && (form.url.trim() || selectedFile);

  const handleAdd = async () => {
    let finalUrl = form.url.trim();
    if (selectedFile) {
      const check = validateUploadFile(selectedFile);
      if (!check.ok) return toast(check.error, 'error');
      setIsUploading(true);
      try {
        const token = await requireGoogleAuth();
        if (!token) return setIsUploading(false);
        const driveOpts = { makePublic: !form.private };
        try {
          finalUrl = await uploadToDrive(token, selectedFile, `2X18_${subject.code}`, message => toast(message, 'info'), driveOpts);
        } catch (uploadErr) {
          if (uploadErr.message === 'EXPIRED_TOKEN') {
            const newToken = await requireGoogleAuth(true);
            if (newToken) finalUrl = await uploadToDrive(newToken, selectedFile, `2X18_${subject.code}`, message => toast(message, 'info'), driveOpts);
            else throw new Error('Phiên Google hết hạn. Vui lòng đăng nhập lại.');
          } else {
            throw uploadErr;
          }
        }
      } catch (err) {
        setIsUploading(false);
        return toast(err.message || 'Lỗi upload Drive', 'error');
      }
      setIsUploading(false);
    } else if (finalUrl && !safeExternalUrl(finalUrl)) {
      return toast('Liên kết không hợp lệ (chỉ chấp nhận http/https).', 'error');
    }
    setIsUploading(true);
    const saved = await onAdd(subject.id, { ...form, url: finalUrl });
    setIsUploading(false);
    if (saved) onClose();
    else { setForm(f => ({ ...f, url: finalUrl })); setSelectedFile(null); }
  };

  return (
    <GlassDialog
      open={true}
      onClose={onClose}
      title={`Thêm tài liệu · ${subject?.code || ''}`}
      maxWidthClass="max-w-sm"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} disabled={isUploading} className="flex-1 py-2.5 border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]">Hủy</button>
          <button type="button" disabled={!valid || isUploading} onClick={handleAdd}
            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2">
            {isUploading ? <><Clock className="w-4 h-4 animate-spin"/> Đang tải...</> : 'Thêm tài liệu'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">Tên tài liệu *</label>
          <input className="input-dark" placeholder="VD: Slide tuần 1–4..."
            value={form.name} onChange={e=>setF('name',e.target.value)} autoFocus/>
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] font-medium flex items-center gap-1 mb-1">
            Tài liệu đính kèm *
          </label>
          <div className="relative">
            <input type="file" accept={UPLOAD_ACCEPT_ATTR} onChange={e => {
              const file = e.target.files[0];
              if (!file) { setSelectedFile(null); return; }
              const check = validateUploadFile(file);
              if (!check.ok) {
                e.target.value = '';
                setSelectedFile(null);
                return toast(check.error, 'error');
              }
              setSelectedFile(file);
              setF('url', '');
              if (!form.name.trim()) {
                const nameWithoutExt = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
                setF('name', nameWithoutExt);
              }
            }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" disabled={isUploading}/>
            <div className={`w-full h-11 px-4 flex items-center border rounded-xl text-sm transition-all ${selectedFile ? 'bg-blue-500/10 border-blue-500/30 text-blue-400' : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)]'}`}>
              <span className="truncate">{selectedFile ? selectedFile.name : 'Chọn file (≤ 25 MB)...'}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 my-2">
            <div className="h-px bg-[var(--border-default)] flex-1"></div>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold uppercase">Hoặc dán link Drive</span>
            <div className="h-px bg-[var(--border-default)] flex-1"></div>
          </div>
          <input className="input-dark" placeholder="https://drive.google.com/..." disabled={isUploading}
            value={form.url} onChange={e=>{setF('url',e.target.value); setSelectedFile(null);}}/>
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">Loại</label>
          <select className="input-dark" value={form.type} onChange={e=>setF('type',e.target.value)}>
            {['Slide bài giảng','Bài tập','Đề thi','Tóm tắt lý thuyết','Giáo trình','Paper','Khác'].map(t=><option key={t}>{t}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-[var(--text-secondary)] pt-1">
          <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={form.private}
            onChange={e=>setF('private',e.target.checked)}/>
          Tài liệu nội bộ (chỉ SME/Core thấy trong app)
        </label>
        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
          {form.private
            ? 'Lưu ở nhánh nội bộ và KHÔNG bật chia sẻ công khai trên Google Drive — hãy cấp quyền theo email trong Drive nếu cần.'
            : 'File tải lên Google Drive sẽ được bật chia sẻ nhanh bằng đường link (ai có link đều xem được).'}
        </p>
      </div>
    </GlassDialog>
  );
}

// ── Subject Task Panel (Checklist) ─────────────────────────────────────────
function SubjectTaskPanel({ subjectId, isSme, currentUser, onOpenStats }) {
  const { addSubjectTask, editSubjectTask, deleteSubjectTask, tickSubjectTask } = useApp();
  const { data: subjectTasks = {} } = useSubjectTasks();
  const tasks = toArr(subjectTasks[subjectId]);

  const [adding,   setAdding]   = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [editId,   setEditId]   = useState(null);
  const [editText, setEditText] = useState('');

  const myDone   = tasks.filter(t=>t.doneBy?.[currentUser?.id]).length;
  const progress = tasks.length > 0 ? Math.round(myDone / tasks.length * 100) : 0;

  const doAdd = () => {
    if (!newTitle.trim()) return;
    addSubjectTask(subjectId, { title:newTitle.trim(), createdBy:currentUser?.fullName });
    setNewTitle(''); setAdding(false);
  };
  const doAddTemplate = async () => {
    const existing = new Set(tasks.map(t => String(t.title || '').trim().toLowerCase()));
    for (const item of STANDARD_CHECKLIST_TEMPLATE) {
      if (!existing.has(item.toLowerCase())) {
        await addSubjectTask(subjectId, { title: item, createdBy: currentUser?.fullName });
      }
    }
  };
  const doEdit = (t) => { editSubjectTask(subjectId, {...t, title:editText}); setEditId(null); };

  return (
    <div className="p-4 border-b border-gray-800/60">
      <div className="flex items-center justify-between mb-2 flex-wrap gap-1.5">
        <h4 className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5"/> Checklist học ({myDone}/{tasks.length})
        </h4>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold" style={{color:progressColor(progress)}}>{progress}%</span>
          {isSme && (
            <>
              <button type="button" onClick={doAddTemplate}
                title="Thêm nhanh 4 mục checklist ôn thi chuẩn"
                className="text-[10px] text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-lg hover:bg-emerald-500/10">
                <Sparkles className="w-3 h-3 inline mr-0.5"/> Mẫu ôn thi
              </button>
              <button onClick={()=>setAdding(v=>!v)}
                className="text-[10px] text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded-lg hover:bg-blue-500/10">
                <Plus className="w-3 h-3 inline"/> Thêm mục
              </button>
            </>
          )}
          {onOpenStats && (
            <button onClick={onOpenStats}
              className="text-[10px] text-purple-400 border border-purple-500/20 px-2 py-0.5 rounded-lg hover:bg-purple-500/10">
              Thống kê
            </button>
          )}
        </div>
      </div>

      <ProgressBar value={progress} height={4}/>

      {adding && isSme && (
        <div className="flex gap-2 mt-2">
          <input className="input-dark flex-1 py-1.5 text-xs"
            placeholder="Tên chương / mục / dạng bài..."
            value={newTitle} onChange={e=>setNewTitle(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !isImeComposing(e)) doAdd(); }} autoFocus/>
          <button onClick={doAdd} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold">OK</button>
          <button onClick={()=>setAdding(false)} className="p-1.5 text-gray-500 hover:text-white"><X className="w-4 h-4"/></button>
        </div>
      )}

      <div className="space-y-1 mt-2 max-h-44 overflow-y-auto custom-scrollbar pr-1">
        {tasks.length === 0 ? (
          <div className="text-[10px] text-gray-600 italic py-2 text-center">
            {isSme ? 'Thêm chương / mục / dạng bài để thành viên theo dõi tiến độ.' : 'SME chưa thêm checklist cho môn này.'}
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            {tasks.map((t, i) => {
              const done = !!t.doneBy?.[currentUser?.id];
              return (
                <motion.div 
                  layout key={t.id} 
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: i * 0.02 }}
                  className={`group flex items-center gap-2 p-2 rounded-lg ${done?'bg-green-500/5 border border-green-500/10':'bg-[#111] border border-gray-800'}`}
                >
                  <input type="checkbox" checked={done}
                    onChange={e=>tickSubjectTask(subjectId,t.id,currentUser?.id,e.target.checked)}
                    className="w-3.5 h-3.5 accent-green-500 cursor-pointer shrink-0"/>
                  {editId===t.id && isSme ? (
                    <>
                      <input className="flex-1 bg-transparent text-xs text-white outline-none border-b border-blue-500"
                        value={editText} onChange={e=>setEditText(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && !isImeComposing(e)) doEdit(t); }} autoFocus/>
                      <button onClick={()=>doEdit(t)} className="text-green-400"><Check className="w-3 h-3"/></button>
                      <button onClick={()=>setEditId(null)} className="text-gray-500"><X className="w-3 h-3"/></button>
                    </>
                  ) : (
                    <>
                      <span className={`flex-1 text-xs leading-snug ${done?'line-through text-gray-500':'text-gray-300'}`}>
                        {t.title}
                      </span>
                      {isSme && (
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button onClick={()=>{setEditId(t.id);setEditText(t.title);}}
                            className="text-gray-600 hover:text-blue-400"><Edit3 className="w-3 h-3"/></button>
                          <button onClick={()=>deleteSubjectTask(subjectId,t.id)}
                            className="text-gray-600 hover:text-red-400"><Trash2 className="w-3 h-3"/></button>
                        </div>
                      )}
                    </>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

// ── Subject Card ───────────────────────────────────────────────────────────
function SubjectCard({ sub, grade, sme, isCore, isSme, onChangeSme, onUpload, docs: docsProp, members, currentUser, rateDoc, grades, onViewProgress, onOpenStats, subjectStat, linkedReports = [] }: any) {
  const { addSubjectComment, pinSubjectComment, deleteDoc } = useApp();
  const { data: subjectTasks = {} } = useSubjectTasks();
  const { data: subjectComments = {} } = useSubjectComments();
  const [expanded,   setExpanded]   = useState(false);
  const [comment,    setComment]    = useState('');

  const tasks    = toArr(subjectTasks[sub.id]);
  const myDone   = tasks.filter(t=>t.doneBy?.[currentUser?.id]).length;
  const progress = tasks.length > 0 ? Math.round(myDone / tasks.length * 100) : 0;
  const comments = useMemo(
    () => [...toArr(subjectComments[sub.id])].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))),
    [subjectComments, sub.id]
  );
  const isActiveSme = isSme && grade?.status === 'Đang học';
  const smeMember = members.find(m => m.id === sme || m.fullName === sme);
  const docs = toArr(docsProp).filter(d => {
    if (!d.private) return true;
    return isCore || isSme || currentUser?.id === d.uploadedBy;
  });

  const learnerMap = useMemo(() => {
    const map = { 'Đang học': [], 'Đã học': [], 'Được miễn': [] };
    (members || []).forEach(m => {
      if (!m?.id) return;
      const st = grades?.[m.id]?.[sub.id]?.status;
      if (st === 'Đạt') map['Đã học'].push(m);
      else if (map[st]) map[st].push(m);
    });
    return map;
  }, [members, grades, sub.id]);

  const allLearners = [...learnerMap['Đang học'], ...learnerMap['Đã học'], ...learnerMap['Được miễn']];

  const handleComment = () => {
    if (!comment.trim()) return;
    addSubjectComment(sub.id, comment.trim());
    setComment('');
  };

  const statusBadge = {
    'Đang học':'badge-blue','Đã học':'badge-green','Đạt':'badge-green',
    'Chưa học':'badge-gray','Được miễn':'badge-purple',
  }[grade?.status||'Chưa học'] || 'badge-gray';

  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      className={`bg-[#1a1a1a] border rounded-2xl overflow-hidden transition-all flex flex-col ${expanded?'border-blue-500/30':'border-gray-800/60'}`}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-[10px] font-black text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-md border border-blue-500/20">{sub.code}</span>
              <span className={`badge ${statusBadge}`}>{grade?.status||'Chưa học'}</span>
              {isSme && <span className="badge badge-yellow">Phụ trách</span>}
            </div>
            <h3 className="font-bold text-white text-sm leading-tight">{sub.name}</h3>
            <div className="text-xs text-gray-600 mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{sub.credits} TC · {sub.type}</span>
              {subjectStat && subjectStat.completedCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 tabular-nums">
                  TB nhóm: {subjectStat.avgHe10.toFixed(1)} ({subjectStat.avgHe4.toFixed(2)})
                </span>
              )}
              {subjectStat && subjectStat.mentors?.length > 0 && (
                <span className="text-[10px] font-bold text-amber-400 inline-flex items-center gap-0.5" title={`Mentor A/A+: ${subjectStat.mentors.map(m => m.fullName).join(', ')}`}>
                  <Award className="w-3 h-3" /> {subjectStat.mentors.length} A/A+
                </span>
              )}
            </div>
          </div>
          <button onClick={()=>setExpanded(v=>!v)} className="p-1.5 hover:bg-[#252525] rounded-lg text-gray-500 shrink-0 border border-gray-800">
            {expanded?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
          </button>
        </div>

        <div className="mt-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-gray-500">Tiến độ của bạn</span>
            <span className="font-bold" style={{color:progressColor(progress)}}>{progress}%</span>
          </div>
          <ProgressBar value={progress}/>
        </div>

        {/* UI-06: flex-wrap + min-w-0 truncate so + Thêm tài liệu never clips on 360px */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          {(grade?.status === 'Đã học' || grade?.status === 'Đạt') && !isCore ? (
            <div className="flex items-center gap-1.5 py-1 px-2.5 bg-green-500/10 border border-green-500/20 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
              <span className="text-[10px] font-black text-green-500 uppercase tracking-wider">Môn này đã xong!</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <UserAvatar user={smeMember} size={24} />
              {isCore ? (
                <select value={smeMember?.id || sme || ''} onChange={e=>onChangeSme(sub.id,e.target.value)} className="min-w-0 flex-1 max-w-full truncate text-xs bg-[#252525] text-white border border-gray-700 rounded-lg px-2 py-1 outline-none">
                  <option value="">-- Chọn SME --</option>
                  {members.map(m=><option key={m.id} value={m.id}>{m.fullName}</option>)}
                </select>
              ) : <span className="text-xs text-gray-400 truncate">{smeMember?.fullName || sme || 'Chưa có SME'}</span>}
            </div>
          )}
          {(isActiveSme || isCore) && (
            <button type="button" onClick={()=>onUpload(sub)} className="flex items-center gap-1 text-[10px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1.5 rounded-lg shrink-0 whitespace-nowrap">
              <Plus className="w-3 h-3"/> Thêm tài liệu
            </button>
          )}
        </div>

        {(learnerMap['Đang học'].length > 0 || learnerMap['Đã học'].length > 0) && (
          <div className="mt-3 pt-3 border-t border-gray-800/40 space-y-2">
            {learnerMap['Đang học'].length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] text-blue-400 font-bold uppercase tracking-tighter">Đang học:</span>
                <div className="flex -space-x-1.5">
                  {learnerMap['Đang học'].slice(0, 5).map(m => (
                    <div key={m.id} onClick={isCore ? () => onViewProgress({ ...m, subjectId: sub.id, subjectName: sub.name }) : undefined}
                      className={`relative ${isCore ? 'cursor-pointer hover:z-10' : ''}`}>
                      <UserAvatar user={m} size={20} className="border-2 border-[#1a1a1a]" />
                    </div>
                  ))}
                  {learnerMap['Đang học'].length > 5 && (
                    <div className="w-5 h-5 rounded-full bg-gray-800 border-2 border-[#1a1a1a] flex items-center justify-center text-[8px] font-bold text-gray-400">
                      +{learnerMap['Đang học'].length - 5}
                    </div>
                  )}
                </div>
              </div>
            )}
            {learnerMap['Đã học'].length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] text-green-400 font-bold uppercase tracking-tighter">Đã học:</span>
                <div className="flex -space-x-1.5">
                  {learnerMap['Đã học'].slice(0, 5).map(m => (
                    <div key={m.id} onClick={isCore ? () => onViewProgress({ ...m, subjectId: sub.id, subjectName: sub.name }) : undefined}
                      className={`relative ${isCore ? 'cursor-pointer hover:z-10' : ''}`}>
                      <UserAvatar user={m} size={20} className="border-2 border-[#1a1a1a]" />
                      <div className="absolute -bottom-0.5 -right-0.5 w-2 h-2 bg-green-500 rounded-full border border-[#1a1a1a] flex items-center justify-center">
                        <Check className="w-1.5 h-1.5 text-white" strokeWidth={4} />
                      </div>
                    </div>
                  ))}
                  {learnerMap['Đã học'].length > 5 && (
                    <div className="w-5 h-5 rounded-full bg-gray-800 border-2 border-[#1a1a1a] flex items-center justify-center text-[8px] font-bold text-gray-400">
                      +{learnerMap['Đã học'].length - 5}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="border-t border-gray-800/60 bg-[#141414] overflow-hidden">
            <SubjectTaskPanel subjectId={sub.id} isSme={isSme||isCore} currentUser={currentUser} onOpenStats={isCore || isSme ? () => onOpenStats({ subjectId: sub.id, subjectName: sub.name, learners: [...learnerMap['Đang học'], ...learnerMap['Đã học']] }) : undefined}/>
            
            {allLearners.length > 0 && (
              <div className="p-4 border-b border-gray-800/60 space-y-3">
                <h4 className="text-xs font-bold text-gray-400">Thành viên ({allLearners.length})</h4>
                
                {['Đã học', 'Đang học', 'Được miễn'].map(status => {
                  const list = learnerMap[status];
                  if (!list.length) return null;
                  const color = status === 'Đã học' ? 'text-green-400' : status === 'Đang học' ? 'text-blue-400' : 'text-purple-400';
                  return (
                    <div key={status} className="space-y-1.5">
                      <div className={`text-[10px] font-black uppercase tracking-widest ${color}`}>{status}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {list.map(m => (
                          <div key={m.id} onClick={isCore ? () => onViewProgress({ ...m, subjectId: sub.id, subjectName: sub.name }) : undefined}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border border-gray-800 bg-[#111] ${isCore?'cursor-pointer hover:border-blue-500/30 transition-all':''}`}>
                            <UserAvatar user={m} size={16} />
                            <span className="text-[10px] text-gray-300">{m.fullName}</span>
                            {status === 'Đã học' && <CheckCircle2 className="w-3 h-3 text-green-500" />}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-4 border-b border-gray-800/60">
              <h4 className="text-xs font-bold text-gray-400 mb-2">Tài liệu ({docs.length})</h4>
              <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar">
                {docs.map(d => {
                  const safeUrl = safeExternalUrl(d.url);
                  return (
                    <div key={d.id} className="flex items-center gap-2 px-2.5 py-1.5 bg-[#111] hover:bg-[#15151b] rounded-xl border border-gray-800/40 group/doc transition-all">
                      <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0"/>
                      <div className="flex-1 min-w-0">
                        {safeUrl ? (
                          <a href={safeUrl} target="_blank" rel="noopener noreferrer" 
                             className="text-[11px] font-bold text-gray-200 hover:text-blue-400 hover:underline truncate block">
                            {d.name}
                          </a>
                        ) : (
                          <span className="text-[11px] font-bold text-gray-200 truncate block">{d.name}</span>
                        )}
                      </div>
                      {/* Hover items */}
                      <div className="flex items-center gap-2 shrink-0 md:opacity-0 md:group-hover/doc:opacity-100 transition-opacity">
                        <div className="flex gap-0.5">
                          {[1,2,3,4,5].map(s=>(
                            <Star key={s} onClick={()=>rateDoc(sub.id,d.id,s)} 
                              className={`w-2.5 h-2.5 cursor-pointer transition-transform hover:scale-125 ${
                                s<=(d.ratings?.[currentUser?.id]||0)?'text-yellow-400':'text-gray-700'
                              }`} 
                              fill={s<=(d.ratings?.[currentUser?.id]||0)?'currentColor':'none'}/>
                          ))}
                        </div>
                        {(isCore || isSme || currentUser?.id === d.uploadedBy) && (
                          <button 
                            onClick={() => { if (window.confirm(`Chuyển tài liệu "${d.name}" vào thùng rác?`)) deleteDoc(sub.id, d.id); }}
                            className="p-1 hover:text-red-400 text-gray-500 transition-colors"
                            title="Chuyển vào thùng rác"
                          >
                            <Trash2 className="w-3 h-3"/>
                          </button>
                        )}
                      </div>
                      {/* Compact uploader name */}
                      <span className="text-[9px] text-gray-600 shrink-0 md:group-hover/doc:hidden truncate max-w-[60px]">
                        {d.uploadedByName ? d.uploadedByName.split(' ').slice(-1)[0] : 'SME'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {linkedReports.length > 0 && (
              <div className="p-4 border-b border-gray-800/60">
                <h4 className="text-xs font-bold text-gray-400 mb-2">Báo cáo / Nghiên cứu liên quan ({linkedReports.length})</h4>
                <div className="space-y-1.5">
                  {linkedReports.map(rep => {
                    const safeUrl = safeExternalUrl(rep.link);
                    return (
                      <div key={rep.id} className="flex items-center gap-2 px-2.5 py-1.5 bg-[#111] rounded-xl border border-gray-800/40 text-[11px]">
                        <ExternalLink className="w-3 h-3 text-teal-400 shrink-0" />
                        {safeUrl ? (
                          <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-gray-200 hover:text-teal-300 truncate flex-1">
                            {rep.title}
                          </a>
                        ) : (
                          <span className="font-semibold text-gray-300 truncate flex-1">{rep.title}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-gray-400">Hỏi đáp SME</h4>
                <span className="text-[10px] text-gray-600">Hỗ trợ công thức $LaTeX$</span>
              </div>
              <div className="space-y-2 mb-2 max-h-36 overflow-y-auto custom-scrollbar">
                {comments.map(c=>(
                  <div key={c.id} className={`p-2 rounded-lg border text-xs text-gray-300 ${c.pinned ? 'bg-amber-500/8 border-amber-500/30' : 'bg-[#1a1a1a] border-gray-800'}`}>
                    <div className="flex items-center justify-between gap-2 font-bold text-blue-400 mb-1">
                      <span className="flex items-center gap-1.5">
                        {c.pinned && <Pin className="w-3 h-3 text-amber-400" />}
                        {c.user}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-gray-500 font-normal">{c.time}</span>
                        {(isCore || isSme) && pinSubjectComment && (
                          <button
                            type="button"
                            onClick={() => pinSubjectComment(sub.id, c.id, !c.pinned)}
                            title={c.pinned ? 'Bỏ ghim bình luận' : 'Ghim bình luận quan trọng'}
                            className={`p-0.5 rounded transition-colors ${c.pinned ? 'text-amber-400 hover:text-gray-400' : 'text-gray-600 hover:text-amber-400'}`}
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="leading-relaxed break-words">
                      <CommentTextWithMath text={c.text} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={comment} onChange={e=>setComment(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !isImeComposing(e)) handleComment(); }} placeholder="Nhập bình luận (có thể dùng $E_g = 1.12 eV$)..." className="input-dark flex-1 text-xs py-1.5 px-3"/>
                <button onClick={handleComment} className="p-1.5 bg-blue-600 text-white rounded-lg"><Send className="w-4 h-4"/></button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function Subjects() {
  const { currentUser, isCore, setSme, addDoc, rateDoc, grades, myGrades, ensureAllGradesLoaded } = useApp();
  useEffect(() => {
    if (isCore) ensureAllGradesLoaded?.();
  }, [isCore, ensureAllGradesLoaded]);
  const { data: smeMap = {} } = useSmeMap();
  const { data: docs = {} } = useDocs();
  const { data: members = [] } = useMembers();
  const { data: reports = [] } = useReports();
  const activeMembers = useMemo(() => members.filter((m: any) => m.status === 'active'), [members]);
  const [search,      setSearch]     = useState('');
  const [filterType,  setFilterType] = useState('learning');
  const [docTypeFilter, setDocTypeFilter] = useState('all');
  const [uploadSub,   setUploadSub]  = useState(null);
  const [memberProgress, setMemberProgress] = useState(null);
  const [groupProgress, setGroupProgress] = useState(null);

  const isUserSme = (subId: string) =>
    Boolean(currentUser && (smeMap[subId] === currentUser.id || smeMap[subId] === currentUser.fullName));

  const subjectStatsById = useMemo(() => {
    if (!isCore) return {};
    const matrix = computeSubjectDifficultyMatrix(grades, activeMembers);
    return Object.fromEntries(matrix.map(item => [item.id, item]));
  }, [isCore, grades, activeMembers]);

  const approvedReportsBySub = useMemo(() => {
    const map: Record<string, any[]> = {};
    (reports || []).forEach((r: any) => {
      if (r?.status === 'approved' && r?.subjectId) {
        if (!map[r.subjectId]) map[r.subjectId] = [];
        map[r.subjectId].push(r);
      }
    });
    return map;
  }, [reports]);

  // Global document index across all 70 subjects
  const allDocsFlattened = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: Array<{ doc: any; subject: any }> = [];
    subjectDatabase.forEach(sub => {
      const userIsSme = Boolean(
        currentUser && (smeMap[sub.id] === currentUser.id || smeMap[sub.id] === currentUser.fullName)
      );
      const subDocs = toArr(docs[sub.id]).filter(d => {
        if (!d.private) return true;
        return isCore || userIsSme || currentUser?.id === d.uploadedBy;
      });
      subDocs.forEach(d => {
        if (docTypeFilter !== 'all' && d.type !== docTypeFilter) return;
        if (
          q &&
          !String(d.name || '').toLowerCase().includes(q) &&
          !sub.code.toLowerCase().includes(q) &&
          !sub.name.toLowerCase().includes(q) &&
          !String(d.type || '').toLowerCase().includes(q)
        ) {
          return;
        }
        list.push({ doc: d, subject: sub });
      });
    });
    return list;
  }, [docs, search, docTypeFilter, isCore, currentUser, smeMap]);

  const filtered = subjectDatabase.filter(sub => {
    const q = search.toLowerCase();
    const match = sub.name.toLowerCase().includes(q) || sub.code.toLowerCase().includes(q);
    if (!match) return false;
    const myStatus = myGrades[sub.id]?.status;
    if (filterType==='done') return myStatus==='Đã học'||myStatus==='Đạt'||myStatus==='Được miễn';
    if (filterType==='learning') return myStatus==='Đang học';
    if (filterType==='sme') return isUserSme(sub.id);
    return true;
  }).sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' }));


  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.4 }} className="h-full bg-[#121212] text-gray-200 flex flex-col overflow-hidden">
      <div className="px-6 py-5 border-b border-gray-800/60 bg-[#141414] shrink-0">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div><h1 className="text-xl font-black text-white">Môn học & SME</h1><p className="text-xs text-gray-500">Quản lý lộ trình học tập và hỗ trợ từ chuyên gia</p></div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-gray-600 absolute left-3 top-1/2 -translate-y-1/2"/>
            <input className="w-full bg-[#1a1a1a] border border-gray-700 rounded-xl py-2 pl-9 pr-4 text-sm" placeholder="Tìm môn học..." value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
        </div>
        <div className="flex gap-2 mt-4 overflow-x-auto pb-1">
          {[['learning','Đang học'],['done','Đã hoàn thành'],['sme','Phụ trách'],['all',`Tất cả (${subjectDatabase.length})`],['docs',`Kho tài liệu (${allDocsFlattened.length})`]].map(([k,l])=>(
            <button key={k} onClick={()=>setFilterType(k)} className={`px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${filterType===k?'bg-blue-600 text-white':'text-gray-500 hover:bg-[#222]'}`}>{l}</button>
          ))}
        </div>
        {filterType === 'docs' && (
          <div className="flex gap-1.5 mt-3 overflow-x-auto pb-1">
            {['all', 'Đề thi', 'Slide bài giảng', 'Tóm tắt lý thuyết', 'Bài tập', 'Giáo trình', 'Paper', 'Khác'].map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setDocTypeFilter(t)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                  docTypeFilter === t
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#1a1a1a] text-gray-400 hover:text-white border border-gray-800'
                }`}
              >
                {t === 'all' ? 'Mọi loại' : t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-28 lg:pb-6">
        {filterType === 'docs' ? (
          allDocsFlattened.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-[#1a1a1a] border border-dashed border-gray-800 rounded-2xl text-center px-4">
              <FileText className="w-10 h-10 text-gray-700 mb-3" />
              <p className="text-sm text-gray-400 font-medium">Không tìm thấy tài liệu phù hợp trong toàn bộ 70 môn.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {allDocsFlattened.map(({ doc: d, subject: sub }) => {
                const safeUrl = safeExternalUrl(d.url);
                return (
                  <div key={`${sub.id}-${d.id}`} className="p-3.5 rounded-2xl bg-[#1a1a1a] border border-gray-800/70 hover:border-blue-500/30 transition-all flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 flex items-center justify-center text-blue-400 shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {safeUrl ? (
                        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-white hover:text-blue-400 hover:underline line-clamp-2">
                          {d.name}
                        </a>
                      ) : (
                        <div className="text-xs font-bold text-white line-clamp-2">{d.name}</div>
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[10px] text-gray-400">
                        <span className="font-bold text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded">{sub.code}</span>
                        {d.type && <span className="px-1.5 py-0.5 rounded bg-gray-800 text-gray-300">{d.type}</span>}
                        <span>· {d.uploadedByName || 'SME'}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 bg-[#1a1a1a] border border-dashed border-gray-800 rounded-2xl text-center px-4">
            <BookOpen className="w-10 h-10 text-gray-700 mb-3"/>
            <p className="text-sm text-gray-400 font-medium">
              {filterType === 'learning'
                ? 'Chưa có môn nào ở trạng thái "Đang học".'
                : filterType === 'done'
                  ? 'Chưa có môn nào hoàn thành.'
                  : filterType === 'sme'
                    ? 'Bạn chưa được gán làm SME môn học nào.'
                    : 'Không tìm thấy môn học phù hợp.'}
            </p>
            {filterType !== 'all' && (
              <button onClick={() => setFilterType('all')}
                className="mt-3 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all">
                Xem tất cả {subjectDatabase.length} môn học
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <AnimatePresence mode="popLayout">
              {filtered.map(s => (
                <SubjectCard key={s.id} sub={s} grade={myGrades[s.id]} sme={smeMap[s.id]} isCore={isCore} isSme={isUserSme(s.id)} onChangeSme={(sid,n)=>setSme({subjectId:sid,userId:n})} onUpload={setUploadSub} docs={docs[s.id]} members={activeMembers} currentUser={currentUser} rateDoc={rateDoc} grades={grades} onViewProgress={setMemberProgress} onOpenStats={setGroupProgress} subjectStat={subjectStatsById[s.id]} linkedReports={approvedReportsBySub[s.id] || []}/>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <AnimatePresence>
        {uploadSub && <AddDocModal subject={uploadSub} onClose={()=>setUploadSub(null)} onAdd={(sid,f)=>addDoc(sid,f)} />}
        {memberProgress && <MemberProgressModal member={memberProgress} subjectId={memberProgress.subjectId} subjectName={memberProgress.subjectName} onClose={()=>setMemberProgress(null)} />}
        {groupProgress && <GroupProgressModal subjectId={groupProgress.subjectId} subjectName={groupProgress.subjectName} learners={groupProgress.learners} onClose={()=>setGroupProgress(null)} />}
      </AnimatePresence>
    </motion.div>
  );
}
