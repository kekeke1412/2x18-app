// src/pages/Tasks.jsx
import React, { useState } from 'react';
import {
  ClipboardList, Clock, FileText, Plus, CheckCircle2, Circle,
  AlertCircle, Folder, Trash2, X, Link, Pencil,
  ChevronDown, ChevronUp, BookOpen, Sparkles, Loader2, User as UserIcon,
  Download, LayoutGrid, List, Flag
} from 'lucide-react';
import { suggestTaskAssignment } from '../services/aiService';
import { subjectDatabase } from '../data';
import { useApp } from '../context/AppContext';
import { uploadToDrive } from '../services/googleApi';
import { daysDiffLocal, localDateStr, safeExternalUrl, isImeComposing } from '../utils/stringUtils';
import { downloadTasksIcs } from '../utils/taskIcs';
import { UPLOAD_ACCEPT_ATTR, validateUploadFile } from '../utils/fileValidation';
import {
  useMembers, useTasks, useSmeMap, useDocs, useSubjectTasks
} from '../hooks/useDomainQueries';
import { motion, AnimatePresence } from 'framer-motion';
import GlassDialog from '../components/ui/GlassDialog';

// Safe array coerce – Firebase may return object with numeric keys
const toArr = v => {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v === 'object') return Object.values(v).filter(Boolean);
  return [];
};

const progressColor = p => p>=80?'#22c55e':p>=50?'#3b82f6':p>=25?'#f59e0b':'#ef4444';

const ProgressBar = ({ value, height=5 }) => (
  <div className="bg-gray-800 rounded-full overflow-hidden" style={{height}}>
    <motion.div 
      initial={{ width: 0 }}
      animate={{ width: `${Math.min(100,value)}%` }}
      transition={{ duration: 1, ease: "easeOut" }}
      className="h-full rounded-full"
      style={{ background:progressColor(value) }} 
    />
  </div>
);

export default function Tasks() {
  const {
    currentUser, grades: allGrades,
    addTask:    ctxAddTask,
    editTask:   ctxEditTask,
    deleteTask: ctxDeleteTask,
    toggleTask: ctxToggleTask,
    addDoc:     ctxAddDoc,
    deleteDoc:  ctxDeleteDoc,
    getMemberById,
    toast,
  } = useApp();

  const { data: members = [] } = useMembers();
  const { data: tasks = [] } = useTasks();
  const { data: smeMap = {} } = useSmeMap();
  const { data: subjectTasks = {} } = useSubjectTasks();
  const { data: docs = {} } = useDocs();

  const activeMembers = members.filter((m: any) => m.status === 'active');
  const isCore = currentUser?.role === 'core' || currentUser?.role === 'super_admin';
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const myGrades = allGrades[currentUser?.id] || {};
  const isAssignedToMe = (t: any) =>
    t.userId === currentUser?.id || (Array.isArray(t.assignees) && t.assignees.includes(currentUser?.id));
  const myTasks = tasks.filter(isAssignedToMe);
  const grades = myGrades;

  const profile: any = currentUser || {};
  const myName  = profile.fullName || '';

  const [activeTab,  setActiveTab]  = useState('tasks');
  const [taskScope,  setTaskScope]  = useState('mine'); // 'mine' | 'assigned' | 'all' (Core/Admin)
  const [viewMode,   setViewMode]   = useState<'list' | 'kanban'>('list');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const taskPageKey = `${activeTab}|${taskScope}|${priorityFilter}`;
  const [pagination, setPagination] = useState({ key: taskPageKey, count: 25 });
  const visibleLimit = pagination.key === taskPageKey ? pagination.count : 25;
  const [isAdding,   setIsAdding]   = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [editForm, setEditForm] = useState<any>({ code: '', title: '', date: '', type: 'Bắt buộc', priority: 'medium', assignees: [] });
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [uploadSub,  setUploadSub]  = useState(null);
  const [expandProg, setExpandProg] = useState({});
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState(null);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  
  // State for adding task (extended for Admin/Core: multi-assignee, priority, subtasks)
  const [newTask,    setNewTask]     = useState<any>({ 
    code: '', 
    title: '', 
    date: '', 
    type: 'Bắt buộc',
    priority: 'medium',
    assignees: currentUser?.id ? [currentUser.id] : [],
    subtasks: [],
  });

  // Môn đang học của tôi
  const userSubjects = subjectDatabase.filter(s => grades[s.id]?.status === 'Đang học');

  const toggleNewAssignee = (memberId: string) => {
    setNewTask((prev: any) => {
      const cur: string[] = Array.isArray(prev.assignees) ? prev.assignees : [];
      const exists = cur.includes(memberId);
      const next = exists ? cur.filter(id => id !== memberId) : [...cur, memberId];
      return { ...prev, assignees: next.length ? next : (currentUser?.id ? [currentUser.id] : []) };
    });
  };

  const toggleEditAssignee = (memberId: string) => {
    setEditForm((prev: any) => {
      const cur: string[] = Array.isArray(prev.assignees) ? prev.assignees : [];
      const exists = cur.includes(memberId);
      const next = exists ? cur.filter(id => id !== memberId) : [...cur, memberId];
      return { ...prev, assignees: next.length ? next : cur };
    });
  };

  const handleAddTask = async () => {
    if (!newTask.code || !newTask.title.trim() || !newTask.date) return;
    const assignees = Array.isArray(newTask.assignees) && newTask.assignees.length
      ? newTask.assignees
      : [currentUser?.id].filter(Boolean);
    const saved = await ctxAddTask({
      userId:    assignees[0],
      assignees,
      code:      newTask.code,
      subjectId: newTask.code,
      task:      newTask.title.trim(),
      deadline:  newTask.date,
      date:      newTask.date,
      type:      newTask.type,
      priority:  newTask.priority || 'medium',
      subtasks:  Array.isArray(newTask.subtasks) ? newTask.subtasks : [],
    });
    if (!saved) return;
    setIsAdding(false);
    setAiSuggestion(null);
    setSubtaskDraft('');
    setNewTask({ code:'', title:'', date:'', type:'Bắt buộc', priority:'medium', assignees: currentUser?.id ? [currentUser.id] : [], subtasks: [] });
  };

  const openEditTask = (t) => {
    const initialAssignees = Array.isArray(t.assignees) && t.assignees.length
      ? [...t.assignees]
      : [t.userId || currentUser?.id].filter(Boolean);
    setEditingTask(t);
    setEditForm({
      code: t.code || t.subjectId || '',
      title: t.task || '',
      date: t.deadline || t.date || '',
      type: t.type || 'Bắt buộc',
      priority: t.priority || 'medium',
      assignees: initialAssignees,
    });
  };

  const handleSaveEditTask = async () => {
    if (!editingTask || !editForm.code || !editForm.title.trim() || !editForm.date || isSavingEdit) return;
    setIsSavingEdit(true);
    try {
      const nextAssignees = (isCore || isSuperAdmin)
        ? (Array.isArray(editForm.assignees) && editForm.assignees.length ? editForm.assignees : [editingTask.userId || currentUser?.id])
        : (Array.isArray(editingTask.assignees) && editingTask.assignees.length ? editingTask.assignees : [editingTask.userId || currentUser?.id]);
      const saved = await ctxEditTask(editingTask.id, {
        code: editForm.code,
        subjectId: editForm.code,
        task: editForm.title.trim(),
        deadline: editForm.date,
        date: editForm.date,
        type: editForm.type,
        priority: editForm.priority || 'medium',
        userId: nextAssignees[0],
        assignees: nextAssignees,
      });
      if (saved) setEditingTask(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleSubtask = (task: any, subId: string) => {
    const nextSubs = toArr(task.subtasks).map(s => (s.id === subId ? { ...s, done: !s.done } : s));
    ctxEditTask(task.id, { subtasks: nextSubs });
  };

  const handleAiSuggest = async () => {
    if (!newTask.title.trim()) return;
    setIsAiLoading(true);
    setAiSuggestion(null);
    try {
      const res = await suggestTaskAssignment(newTask.title, activeMembers, tasks, smeMap);
      if (res) {
        setAiSuggestion(res);
        // Auto-fill assignee, deadline, priority, and subtasks from AI response
        if (res.suggestedAssignee) {
          const found = activeMembers.find(m => m.fullName === res.suggestedAssignee);
          if (found) setNewTask((prev: any) => ({ ...prev, assignees: [found.id] }));
        }
        if (res.estimatedDays) {
          const d = new Date();
          d.setDate(d.getDate() + res.estimatedDays);
          setNewTask((prev: any) => ({ ...prev, date: localDateStr(d) }));
        }
        if (res.priority && ['high', 'medium', 'low'].includes(res.priority)) {
          setNewTask((prev: any) => ({ ...prev, priority: res.priority }));
        }
        if (Array.isArray(res.subtasks) && res.subtasks.length) {
          setNewTask((prev: any) => ({
            ...prev,
            subtasks: res.subtasks.map((st: string, i: number) => ({ id: `ai-sub-${Date.now()}-${i}`, title: st, done: false })),
          }));
        }
      }
    } catch (err) {
      console.error(err);
      toast(err.message || 'AI không phản hồi. Vui lòng thử lại sau.', 'error');
    } finally {
      setIsAiLoading(false);
    }
  };

  const assignedOtherTasks = tasks.filter((t: any) => !isAssignedToMe(t));
  const scopedTasks = !(isCore || isSuperAdmin)
    ? myTasks
    : taskScope === 'assigned'
      ? assignedOtherTasks
      : taskScope === 'all'
        ? tasks
        : myTasks;

  const sortedScopedTasks = [...scopedTasks]
    .filter(t => priorityFilter === 'all' || (t.priority || 'medium') === priorityFilter)
    .sort((a, b) => daysDiffLocal(a.deadline) - daysDiffLocal(b.deadline));
  const pendingTasks = sortedScopedTasks.filter(t => !t.done);
  const completedTasks = sortedScopedTasks.filter(t => t.done);
  const overdue  = pendingTasks.filter(t => daysDiffLocal(t.deadline) < 0);
  const upcoming = pendingTasks.filter(t => daysDiffLocal(t.deadline) >= 0);

  const visibleOverdue = overdue.slice(0, visibleLimit);
  const visibleUpcoming = upcoming.slice(0, visibleLimit);
  const visibleCompleted = completedTasks.slice(0, visibleLimit);
  const hasMoreTasks =
    overdue.length > visibleLimit ||
    upcoming.length > visibleLimit ||
    completedTasks.length > visibleLimit;

  const resolveAssigneeName = (t: any) => {
    const ids = Array.isArray(t.assignees) && t.assignees.length
      ? t.assignees
      : (t.userId ? [t.userId] : []);
    if (!ids.length) return '';
    return ids
      .map((uid: string) => {
        if (uid === currentUser?.id) return myName || 'Bản thân';
        const member = getMemberById?.(uid) || members.find((m: any) => m.id === uid);
        return member?.fullName || '';
      })
      .filter(Boolean)
      .join(', ');
  };

  // Tính tiến độ từ checklist (subjectTasks)
  const getChecklistProgress = (subId) => {
    const tasks = subjectTasks[subId] || [];
    if (!tasks.length) return { done:0, total:0, pct:0 };
    const done = tasks.filter(t=>t.doneBy?.[currentUser?.id]).length;
    return { done, total:tasks.length, pct:Math.round(done/tasks.length*100) };
  };

  return (
    <div className="h-full bg-[#121212] text-gray-200 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-800/60 bg-[#141414] shrink-0">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-blue-400"/> Tiến độ & Task
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">{myName} · {profile.role||'Member'}</p>
          </div>
          <div className="flex items-center gap-2">
            {[['tasks','Task'],['docs','Tài liệu']].map(([k,l])=>(
              <button key={k} onClick={()=>setActiveTab(k)}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${activeTab===k?'bg-blue-600 text-white':'text-gray-500 hover:text-gray-300 border border-gray-800'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-28 lg:pb-6">
        <AnimatePresence mode="wait">
          {/* ── TAB: TASKS ──────────────────────────────────────────────────── */}
          {activeTab==='tasks' && (
            <motion.div 
              key="tasks"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.3 }}
              className="space-y-5"
            >
              {/* Thêm task & bộ lọc phạm vi cho Core */}
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-gray-400">DANH SÁCH TASK</h2>
                  {(isCore || isSuperAdmin) && (
                    <div className="flex bg-[#1a1a1a] border border-gray-800 p-0.5 rounded-xl">
                      {[
                        ['mine', `Task của tôi (${myTasks.length})`],
                        ['assigned', `Task đã giao (${assignedOtherTasks.length})`],
                        ['all', `Tất cả nhóm (${tasks.length})`],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTaskScope(key)}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                            taskScope === key
                              ? 'bg-blue-600 text-white shadow'
                              : 'text-gray-400 hover:text-gray-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    aria-label="Lọc theo mức ưu tiên"
                    value={priorityFilter}
                    onChange={e => setPriorityFilter(e.target.value as any)}
                    className="bg-[#1a1a1a] border border-gray-800 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-gray-300 outline-none"
                  >
                    <option value="all">Mọi ưu tiên</option>
                    <option value="high">Ưu tiên Cao</option>
                    <option value="medium">Trung bình</option>
                    <option value="low">Thấp</option>
                  </select>
                  <div className="flex bg-[#1a1a1a] border border-gray-800 p-0.5 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="Xem dạng danh sách"
                      className={`p-1.5 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('kanban')}
                      aria-label="Xem dạng bảng Kanban"
                      className={`p-1.5 rounded-lg transition-colors ${viewMode === 'kanban' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'}`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {pendingTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => downloadTasksIcs(pendingTasks)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1a1a1a] hover:bg-[#222] border border-gray-800 text-[11px] font-bold text-emerald-400 transition-colors"
                      title="Tải file lịch .ics các task sắp hạn"
                    >
                      <Download className="w-3.5 h-3.5" /> Xuất .ics
                    </button>
                  )}
                  <button onClick={()=>setIsAdding(v=>!v)}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-lg shadow-blue-900/20">
                    <Plus className="w-3.5 h-3.5"/>
                    {isAdding?'Hủy':'Thêm Task'}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {isAdding && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0, scale: 0.95 }}
                    animate={{ opacity: 1, height: 'auto', scale: 1 }}
                    exit={{ opacity: 0, height: 0, scale: 0.95 }}
                    className="bg-[#1a1a1a] border border-blue-500/30 rounded-2xl p-5 shadow-2xl overflow-hidden space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black text-blue-400 uppercase tracking-widest">Thêm nhiệm vụ mới</h3>
                      {(isCore || isSuperAdmin) && (
                        <button 
                          onClick={handleAiSuggest}
                          disabled={isAiLoading || !newTask.title.trim()}
                          className="flex items-center gap-2 px-3 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-[10px] font-black rounded-lg transition-all disabled:opacity-40 shadow-lg shadow-blue-500/20"
                        >
                          {isAiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                          AI GỢI Ý
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="md:col-span-2">
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">CÔNG VIỆC</label>
                        <input className="input-dark w-full" placeholder="Mô tả công việc (Ví dụ: Soạn slide tuần 5...)"
                          value={newTask.title}
                          onChange={e=>setNewTask(f=>({...f,title:e.target.value}))}
                          onKeyDown={e => { if (e.key === 'Enter' && !isImeComposing(e)) handleAddTask(); }} />
                      </div>
                      <div>
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">MÔN HỌC</label>
                        <select className="input-dark w-full" value={newTask.code} onChange={e=>setNewTask(f=>({...f,code:e.target.value}))}>
                          <option value="">-- Chọn --</option>
                          {subjectDatabase.map(s=><option key={s.id} value={s.id}>{s.code} – {s.name.slice(0,25)}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">HẠN NỘP</label>
                        <input type="date" className="input-dark w-full" value={newTask.date}
                          onChange={e=>setNewTask(f=>({...f,date:e.target.value}))} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
                      <div>
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">MỨC ƯU TIÊN</label>
                        <select className="input-dark w-full" value={newTask.priority} onChange={e=>setNewTask((f: any)=>({...f,priority:e.target.value}))}>
                          <option value="high">Cao</option>
                          <option value="medium">Trung bình</option>
                          <option value="low">Thấp</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">LOẠI</label>
                        <select className="input-dark w-full" value={newTask.type} onChange={e=>setNewTask((f: any)=>({...f,type:e.target.value}))}>
                          <option>Bắt buộc</option>
                          <option>Tự nguyện</option>
                          <option>Sự kiện</option>
                          <option>Quan trọng</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="text-[10px] text-gray-500 font-bold block mb-1">SUBTASKS (VIỆC NHỎ)</label>
                        <div className="flex gap-2">
                          <input
                            className="input-dark flex-1"
                            placeholder="Thêm bước thực hiện..."
                            value={subtaskDraft}
                            onChange={e => setSubtaskDraft(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !isImeComposing(e) && subtaskDraft.trim()) {
                                e.preventDefault();
                                setNewTask((f: any) => ({ ...f, subtasks: [...(f.subtasks || []), { id: `sub-${Date.now()}`, title: subtaskDraft.trim(), done: false }] }));
                                setSubtaskDraft('');
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!subtaskDraft.trim()) return;
                              setNewTask((f: any) => ({ ...f, subtasks: [...(f.subtasks || []), { id: `sub-${Date.now()}`, title: subtaskDraft.trim(), done: false }] }));
                              setSubtaskDraft('');
                            }}
                            className="px-3 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-200"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {Array.isArray(newTask.subtasks) && newTask.subtasks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {newTask.subtasks.map((st: any) => (
                          <span key={st.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#252525] border border-gray-700 text-xs text-gray-200">
                            {st.title}
                            <button
                              type="button"
                              onClick={() => setNewTask((f: any) => ({ ...f, subtasks: f.subtasks.filter((x: any) => x.id !== st.id) }))}
                              className="text-gray-500 hover:text-red-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {(isCore || isSuperAdmin) && (
                      <div className="pt-2">
                        <label className="text-[10px] text-gray-500 font-bold block mb-1.5 flex items-center gap-1">
                          <UserIcon className="w-2.5 h-2.5" /> NGƯỜI THỰC HIỆN (CÓ THỂ CHỌN NHIỀU NGƯỜI)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {activeMembers.map(m => {
                            const selected = (newTask.assignees || []).includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => toggleNewAssignee(m.id)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                  selected
                                    ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                                    : 'bg-[#121212] border-gray-800 text-gray-400 hover:text-gray-200'
                                }`}
                              >
                                {selected ? '✓ ' : ''}{m.fullName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <AnimatePresence>
                      {aiSuggestion && (
                        <motion.div 
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-4 bg-blue-500/5 border border-blue-500/20 rounded-xl space-y-2"
                        >
                          <div className="flex items-center gap-2 text-blue-400 font-bold text-xs">
                            <Sparkles className="w-3 h-3" /> AI ĐỀ XUẤT:
                          </div>
                          <div className="text-xs text-gray-300 leading-relaxed">
                            {aiSuggestion.reason}
                          </div>
                          {aiSuggestion.subtasks?.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {aiSuggestion.subtasks.map((st, i) => (
                                <span key={i} className="px-2 py-1 bg-gray-800 rounded-lg text-[10px] text-gray-400 border border-gray-700">
                                  + {st}
                                </span>
                              ))}
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <button onClick={handleAddTask}
                      className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-sm rounded-xl transition-all shadow-lg shadow-blue-600/20 btn-active">
                      XÁC NHẬN VÀ GIAO VIỆC
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {viewMode === 'kanban' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {[
                    { key: 'overdue', title: `Trễ hạn (${overdue.length})`, items: visibleOverdue, tone: 'text-red-400 border-red-500/25' },
                    { key: 'upcoming', title: `Cần làm (${upcoming.length})`, items: visibleUpcoming, tone: 'text-blue-400 border-blue-500/25' },
                    { key: 'done', title: `Hoàn thành (${completedTasks.length})`, items: visibleCompleted, tone: 'text-green-400 border-green-500/25' },
                  ].map(col => (
                    <div key={col.key} className={`bg-[#161616] border rounded-2xl p-3 space-y-2.5 ${col.tone}`}>
                      <div className="text-xs font-black uppercase tracking-wider px-1">{col.title}</div>
                      {col.items.length === 0 ? (
                        <div className="text-center py-8 text-xs text-gray-600">Trống</div>
                      ) : (
                        col.items.map((t, i) => (
                          <TaskRow
                            key={t.id}
                            index={i}
                            task={t}
                            assigneeName={taskScope !== 'mine' || !isAssignedToMe(t) ? resolveAssigneeName(t) : ''}
                            canEdit={isCore || isSuperAdmin || isAssignedToMe(t)}
                            onEdit={openEditTask}
                            onToggle={ctxToggleTask}
                            onToggleSubtask={handleToggleSubtask}
                            onDelete={ctxDeleteTask}
                          />
                        ))
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {/* Trễ hạn */}
                  {overdue.length > 0 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}>
                      <div className="flex items-center gap-2 mb-2">
                        <AlertCircle className="w-4 h-4 text-red-400"/>
                        <span className="text-xs font-bold text-red-400 uppercase tracking-wider">Trễ hạn ({overdue.length})</span>
                      </div>
                      <div className="space-y-2">
                        <AnimatePresence mode="popLayout">
                          {visibleOverdue.map((t, i) => (
                            <TaskRow
                              key={t.id}
                              index={i}
                              task={t}
                              assigneeName={taskScope !== 'mine' || !isAssignedToMe(t) ? resolveAssigneeName(t) : ''}
                              canEdit={isCore || isSuperAdmin || isAssignedToMe(t)}
                              onEdit={openEditTask}
                              onToggle={ctxToggleTask}
                              onToggleSubtask={handleToggleSubtask}
                              onDelete={ctxDeleteTask}
                            />
                          ))}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}

                  {/* Sắp đến */}
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="w-4 h-4 text-blue-400"/>
                      <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">Sắp đến ({upcoming.length})</span>
                    </div>
                    <AnimatePresence mode="popLayout">
                      {upcoming.length > 0 ? (
                        <motion.div layout className="space-y-2">
                          {visibleUpcoming.map((t, i) => (
                            <TaskRow
                              key={t.id}
                              index={i}
                              task={t}
                              assigneeName={taskScope !== 'mine' || !isAssignedToMe(t) ? resolveAssigneeName(t) : ''}
                              canEdit={isCore || isSuperAdmin || isAssignedToMe(t)}
                              onEdit={openEditTask}
                              onToggle={ctxToggleTask}
                              onToggleSubtask={handleToggleSubtask}
                              onDelete={ctxDeleteTask}
                            />
                          ))}
                        </motion.div>
                      ) : (
                        <motion.div 
                          key="empty"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          <EmptyState icon={CheckCircle2} msg="Không có task nào sắp đến"/>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>

                  {/* Đã hoàn thành */}
                  {completedTasks.length > 0 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }}>
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle2 className="w-4 h-4 text-green-400"/>
                        <span className="text-xs font-bold text-green-400 uppercase tracking-wider">Đã hoàn thành ({completedTasks.length})</span>
                      </div>
                      <div className="space-y-2">
                        <AnimatePresence mode="popLayout">
                          {visibleCompleted.map((t, i) => (
                            <TaskRow
                              key={t.id}
                              index={i}
                              task={t}
                              assigneeName={taskScope !== 'mine' || !isAssignedToMe(t) ? resolveAssigneeName(t) : ''}
                              canEdit={isCore || isSuperAdmin || isAssignedToMe(t)}
                              onEdit={openEditTask}
                              onToggle={ctxToggleTask}
                              onToggleSubtask={handleToggleSubtask}
                              onDelete={ctxDeleteTask}
                            />
                          ))}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </>
              )}

              {hasMoreTasks && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setPagination({ key: taskPageKey, count: visibleLimit + 25 })}
                    className="px-4 py-2 bg-[#1a1a1a] hover:bg-[#242424] border border-gray-800 rounded-xl text-xs font-bold text-blue-400 transition-colors"
                  >
                    Xem thêm task
                  </button>
                </div>
              )}

              {/* Tiến độ môn học (tính từ checklist) */}
              {userSubjects.length > 0 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">TIẾN ĐỘ MÔN HỌC</div>
                  <motion.div layout className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {userSubjects.map((sub, idx) => {
                      const { done, total, pct } = getChecklistProgress(sub.id);
                      const isMySme = smeMap[sub.id] === currentUser?.id || smeMap[sub.id] === myName;
                      const show    = expandProg[sub.id];
                      const tasks   = subjectTasks[sub.id] || [];
                      return (
                        <motion.div 
                          layout 
                          key={sub.id} 
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.3 + (idx * 0.05) }}
                          className="bg-[#1a1a1a] border border-gray-800/60 rounded-xl overflow-hidden"
                        >
                          <div className="p-4">
                            <div className="flex items-start justify-between mb-2">
                              <div>
                                <div className="text-[10px] font-bold text-blue-400">{sub.code}</div>
                                <div className="text-xs font-medium text-gray-300 mt-0.5 leading-tight">{sub.name}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-sm font-black" style={{color:progressColor(pct)}}>{pct}%</span>
                                {tasks.length > 0 && (
                                  <button onClick={()=>setExpandProg(p=>({...p,[sub.id]:!p[sub.id]}))}
                                    className="p-1 text-gray-600 hover:text-gray-300 border border-gray-800 rounded-lg">
                                    {show?<ChevronUp className="w-3 h-3"/>:<ChevronDown className="w-3 h-3"/>}
                                  </button>
                                )}
                              </div>
                            </div>
                            <ProgressBar value={pct} height={6}/>
                            <div className="text-[10px] text-gray-600 mt-1.5">
                              {total > 0
                                ? `${done}/${total} mục hoàn thành · Chi tiết tại Môn học`
                                : isMySme
                                  ? <span className="text-amber-600">Bạn là SME — vào <strong>Môn học</strong> để thêm checklist</span>
                                  : 'SME chưa tạo checklist'
                              }
                            </div>
                          </div>
                          <AnimatePresence>
                            {show && tasks.length > 0 && (
                              <motion.div 
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="border-t border-gray-800/60 px-4 py-3 bg-[#141414] overflow-hidden"
                              >
                                <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                                  {tasks.map(t => {
                                    const checked = !!t.doneBy?.[currentUser?.id];
                                    return (
                                      <div key={t.id} className={`flex items-center gap-2 text-xs ${checked?'text-gray-500 line-through':'text-gray-300'}`}>
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${checked?'bg-green-500':'bg-gray-700'}`}/>
                                        {t.title}
                                      </div>
                                    );
                                  })}
                                </div>
                                <p className="text-[10px] text-gray-600 mt-2">Tick checkbox trong tab <strong className="text-blue-400">Môn học</strong></p>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                </motion.div>
              )}
            </motion.div>
          )}

          {/* ── TAB: TÀI LIỆU ───────────────────────────────────────────────── */}
          {activeTab==='docs' && (
            <motion.div 
              key="docs"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.3 }}
              className="space-y-4"
            >
              <h2 className="text-sm font-bold text-gray-400 flex items-center gap-2">
                <Folder className="w-4 h-4 text-yellow-400"/> Tài liệu môn học
              </h2>
              {userSubjects.length === 0 ? (
                <EmptyState icon={BookOpen} msg="Bạn chưa đăng ký môn học nào đang học." />
              ) : (
                    <div className="space-y-4">
                      {userSubjects.map((sub, idx) => {
                        const isMySme = smeMap[sub.id] === currentUser?.id || smeMap[sub.id] === myName;
                        const subDocs = toArr(docs[sub.id]).filter(d => {
                          if (!d.private) return true;
                          return isCore || isMySme || currentUser?.id === d.uploadedBy;
                        });
                        return (
                          <motion.div 
                            layout 
                            key={sub.id} 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.05 }}
                            className="bg-[#1a1a1a] border border-gray-800/60 rounded-2xl overflow-hidden"
                          >
                            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800/60">
                              <div>
                                <span className="text-[10px] font-bold text-blue-400 mr-2">{sub.code}</span>
                                <span className="text-sm font-medium text-gray-200">{sub.name}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-600">{subDocs.length} file</span>
                                {isMySme && (
                                  <button onClick={()=>setUploadSub(sub)}
                                    className="flex items-center gap-1 text-[10px] font-bold text-green-400 bg-green-500/10 border border-green-500/20 px-2 py-1 rounded-lg hover:bg-green-500/20">
                                    <Link className="w-3 h-3"/> Thêm link
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="p-3 max-h-72 overflow-y-auto custom-scrollbar">
                              <AnimatePresence mode="popLayout">
                                {subDocs.length === 0 ? (
                                  <motion.div 
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="text-xs text-gray-600 italic py-2 text-center"
                                  >
                                    Chưa có tài liệu nào
                                  </motion.div>
                                ) : subDocs.map((d, dIdx) => {
                                  const safeUrl = safeExternalUrl(d.url);
                                  return (
                                    <motion.div 
                                      layout 
                                      key={d.id} 
                                      initial={{ opacity: 0, x: -10 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      exit={{ opacity: 0, scale: 0.95 }}
                                      transition={{ delay: dIdx * 0.03 }}
                                      className="flex items-center gap-2 px-2.5 py-1.5 bg-[#111] hover:bg-[#15151b] rounded-xl border border-gray-800/40 group/doc mb-1 transition-all"
                                    >
                                      <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0"/>
                                      <div className="flex-1 min-w-0">
                                        {safeUrl ? (
                                          <a href={safeUrl} target="_blank" rel="noopener noreferrer"
                                            className="text-[11px] font-bold text-gray-200 hover:text-blue-400 hover:underline truncate block">
                                            {d.name}
                                          </a>
                                        ) : (
                                          <div className="text-[11px] font-bold text-gray-200 truncate">{d.name}</div>
                                        )}
                                      </div>
                                      
                                      {/* Hover delete button */}
                                      {(isCore || isMySme || currentUser?.id === d.uploadedBy) && (
                                        <button onClick={() => { if (window.confirm(`Chuyển tài liệu "${d.name}" vào thùng rác?`)) ctxDeleteDoc(sub.id, d.id); }}
                                          className="md:opacity-0 md:group-hover/doc:opacity-100 p-1 hover:text-red-400 text-gray-500 transition-all shrink-0"
                                          title="Chuyển vào thùng rác"
                                        >
                                          <Trash2 className="w-3 h-3"/>
                                        </button>
                                      )}
                                      
                                      {/* Compact uploader name */}
                                      <span className="text-[9px] text-gray-600 shrink-0 md:group-hover/doc:hidden truncate max-w-[60px]">
                                        {d.uploadedByName ? d.uploadedByName.split(' ').slice(-1)[0] : 'SME'}
                                      </span>
                                    </motion.div>
                                  );
                                })}
                              </AnimatePresence>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )
                }
              </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Modal chỉnh sửa task via GlassDialog Top Layer (UI-02 & UI-10) */}
      <GlassDialog
        open={Boolean(editingTask)}
        onClose={() => setEditingTask(null)}
        title="Chỉnh sửa Task"
        maxWidthClass="max-w-md"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setEditingTask(null)}
              className="flex-1 py-2.5 border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!editForm.code || !editForm.title.trim() || !editForm.date || isSavingEdit}
              onClick={handleSaveEditTask}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm rounded-xl"
            >
              {isSavingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-1">CÔNG VIỆC *</label>
            <input
              className="input-dark w-full"
              value={editForm.title}
              onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">MÔN HỌC *</label>
              <select
                className="input-dark w-full"
                value={editForm.code}
                onChange={e => setEditForm(f => ({ ...f, code: e.target.value }))}
              >
                <option value="">-- Chọn --</option>
                {subjectDatabase.map(s => (
                  <option key={s.id} value={s.id}>{s.code} – {s.name.slice(0, 25)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">HẠN NỘP *</label>
              <input
                type="date"
                className="input-dark w-full"
                value={editForm.date}
                onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">MỨC ƯU TIÊN</label>
              <select
                className="input-dark w-full"
                value={editForm.priority || 'medium'}
                onChange={e => setEditForm((f: any) => ({ ...f, priority: e.target.value }))}
              >
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">LOẠI</label>
              <select
                className="input-dark w-full"
                value={editForm.type}
                onChange={e => setEditForm((f: any) => ({ ...f, type: e.target.value }))}
              >
                <option>Bắt buộc</option>
                <option>Tự nguyện</option>
                <option>Sự kiện</option>
                <option>Quan trọng</option>
              </select>
            </div>
          </div>
          {(isCore || isSuperAdmin) && (
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1.5">NGƯỜI THỰC HIỆN (NHIỀU NGƯỜI)</label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar">
                {activeMembers.map(m => {
                  const selected = (editForm.assignees || []).includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleEditAssignee(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        selected
                          ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                          : 'bg-[#121212] border-gray-800 text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      {selected ? '✓ ' : ''}{m.fullName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </GlassDialog>

      {/* Modal thêm tài liệu via GlassDialog Top Layer (UI-02 & UI-10) */}
      <GlassDialog
        open={Boolean(uploadSub)}
        onClose={() => setUploadSub(null)}
        title={`Thêm tài liệu · ${uploadSub?.code || ''}`}
        maxWidthClass="max-w-sm"
      >
        {uploadSub && (
          <AddDocForm
            subjectCode={uploadSub.code}
            onSubmit={async f => { const saved = await ctxAddDoc(uploadSub.id, f); if (saved) setUploadSub(null); return saved; }}
            onClose={() => setUploadSub(null)}
          />
        )}
      </GlassDialog>
    </div>
  );
}

// ── Add Doc Form ───────────────────────────────────────────────────────────
function AddDocForm({ onSubmit, onClose, subjectCode = 'Tasks' }) {
  const { requireGoogleAuth, toast } = useApp();
  const [form, setForm] = useState({ name:'', url:'', type:'Slide bài giảng', private:false });
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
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
          finalUrl = await uploadToDrive(token, selectedFile, `2X18_${subjectCode}`, message => toast(message, 'info'), driveOpts);
        } catch (uploadErr) {
          if (uploadErr.message === 'EXPIRED_TOKEN') {
            const newToken = await requireGoogleAuth(true);
            if (newToken) finalUrl = await uploadToDrive(newToken, selectedFile, `2X18_${subjectCode}`, message => toast(message, 'info'), driveOpts);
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
    const saved = await onSubmit({ ...form, url: finalUrl });
    setIsUploading(false);
    if (!saved) { setForm(f => ({ ...f, url: finalUrl })); setSelectedFile(null); }
  };

  return (
    <div>
      <div className="px-5 py-4 space-y-3">
        <div>
          <label className="text-xs text-gray-500 font-medium block mb-1">Tên tài liệu *</label>
          <input className="input-dark" placeholder="VD: Slide tuần 1–4..."
            value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} autoFocus/>
        </div>
        <div>
          <label className="text-xs text-gray-500 font-medium flex items-center gap-1 mb-1">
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
              setForm(f=>({...f,url:''}));
              if (!form.name.trim()) {
                const nameWithoutExt = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
                setForm(f=>({...f,name:nameWithoutExt}));
              }
            }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" disabled={isUploading}/>
            <div className={`w-full h-11 px-4 flex items-center border rounded-xl text-sm transition-all ${selectedFile ? 'bg-blue-500/10 border-blue-500/30 text-blue-400' : 'bg-[#121212] border-gray-700 text-gray-500'}`}>
              <span className="truncate">{selectedFile ? selectedFile.name : 'Chọn file (≤ 25 MB)...'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 my-2">
            <div className="h-px bg-gray-800 flex-1"></div>
            <span className="text-[10px] text-gray-500 font-bold uppercase">Hoặc dán link Drive</span>
            <div className="h-px bg-gray-800 flex-1"></div>
          </div>

          <input className="input-dark" placeholder="https://drive.google.com/..." disabled={isUploading}
            value={form.url} onChange={e=>{setForm(f=>({...f,url:e.target.value})); setSelectedFile(null);}}/>
        </div>
        <div>
          <label className="text-xs text-gray-500 font-medium block mb-1">Loại</label>
          <select className="input-dark" value={form.type} onChange={e=>setForm(f=>({...f,type:e.target.value}))}>
            {['Slide bài giảng','Bài tập','Đề thi','Tóm tắt lý thuyết','Giáo trình','Paper','Khác'].map(t=><option key={t}>{t}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-400">
          <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={form.private}
            onChange={e=>setForm(f=>({...f,private:e.target.checked}))}/>
          Tài liệu nội bộ (chỉ SME/Core thấy trong app)
        </label>
        <p className="text-[11px] text-gray-500 leading-relaxed">
          {form.private
            ? 'Lưu ở nhánh nội bộ và KHÔNG bật chia sẻ công khai trên Google Drive — hãy cấp quyền theo email trong Drive nếu cần.'
            : 'File tải lên Google Drive sẽ được bật chia sẻ nhanh bằng đường link (ai có link đều xem được).'}
        </p>
      </div>
      <div className="flex gap-3 px-5 py-4 border-t border-gray-800">
        <button onClick={onClose} className="flex-1 py-2 border border-gray-700 rounded-xl text-sm text-gray-400 hover:bg-[#252525]">Hủy</button>
        <button disabled={!valid || isUploading} onClick={handleAdd}
          className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2">
          {isUploading ? <><Loader2 className="w-4 h-4 animate-spin"/> Đang tải...</> : 'Thêm'}
        </button>
      </div>
    </div>
  );
}

// ── TaskRow (UI-11 & UI-12: flex-col sm:flex-row + line-clamp-2 + >=32px icons + priority & subtasks) ──
function TaskRow({ task, assigneeName = '', canEdit = false, onEdit, onToggle, onToggleSubtask, onDelete, index = 0 }: any) {
  const days   = daysDiffLocal(task.deadline);
  const isDone = Boolean(task.done);
  const isLate = !isDone && days < 0;
  const isSoon = !isDone && days >= 0 && days <= 3;
  const subtasks = toArr(task.subtasks);
  const prioMeta =
    task.priority === 'high'
      ? { label: 'Cao', cls: 'bg-red-500/15 text-red-400 border-red-500/25' }
      : task.priority === 'low'
        ? { label: 'Thấp', cls: 'bg-gray-500/15 text-gray-400 border-gray-700' }
        : null;

  return (
    <motion.div 
      layout
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ delay: index * 0.03 }}
      className={`flex flex-col gap-2.5 p-4 rounded-xl border hover:bg-[#1e1e1e] transition-colors group ${
        isDone ? 'border-green-500/20 bg-green-500/5 opacity-75' : isLate ? 'border-red-500/20 bg-red-500/5' : 'border-gray-800/60 bg-[#1a1a1a]'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <button
            type="button"
            onClick={() => onToggle?.(task.id)}
            className="min-w-[36px] min-h-[36px] p-1.5 rounded-xl shrink-0 hover:bg-white/5 transition-colors flex items-center justify-center"
            aria-label={isDone ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}
            title={isDone ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành (+500 XP)'}
          >
            {isDone ? (
              <CheckCircle2 className="w-5 h-5 text-green-400" />
            ) : (
              <Circle className={`w-5 h-5 ${isLate ? 'text-red-400' : 'text-blue-400'}`} />
            )}
          </button>
          <div className="flex-1 min-w-0">
            <div className={`font-medium text-sm line-clamp-2 break-words leading-snug ${isDone ? 'line-through text-gray-500' : 'text-gray-200'}`}>{task.task}</div>
            <div className="text-xs text-gray-500 mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-blue-400">{task.code || task.subjectId}</span>
              <span>· Hạn: {task.deadline}</span>
              {prioMeta && (
                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${prioMeta.cls}`}>
                  <Flag className="w-2.5 h-2.5" /> {prioMeta.label}
                </span>
              )}
              {assigneeName && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-800 text-gray-300 text-[10px] font-semibold">
                  <UserIcon className="w-2.5 h-2.5 text-blue-400" /> {assigneeName}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-11 sm:pl-0">
          {isDone ? (
            <span className="badge badge-green">Hoàn thành</span>
          ) : (
            <span className={`badge ${isLate?'badge-red':isSoon?'badge-yellow':'badge-gray'}`}>
              {isLate?`Trễ ${Math.abs(days)} ngày`:days===0?'Hôm nay':`Còn ${days}d`}
            </span>
          )}
          <div className="flex items-center gap-1">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(task)}
                className="md:opacity-0 md:group-hover:opacity-100 min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center rounded-lg text-gray-500 hover:text-blue-400 hover:bg-blue-500/10 transition-all"
                title="Chỉnh sửa task"
                aria-label="Chỉnh sửa task"
              >
                <Pencil className="w-4 h-4"/>
              </button>
            )}
            <button
              type="button"
              onClick={() => { if (window.confirm('Chuyển task này vào thùng rác?')) onDelete(task.id); }}
              className="md:opacity-0 md:group-hover:opacity-100 min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-all"
              title="Chuyển vào thùng rác"
              aria-label="Xóa task"
            >
              <Trash2 className="w-4 h-4"/>
            </button>
          </div>
        </div>
      </div>

      {subtasks.length > 0 && (
        <div className="pl-11 space-y-1 pt-1 border-t border-gray-800/40">
          {subtasks.map((st: any) => (
            <label key={st.id} className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer hover:text-gray-200">
              <input
                type="checkbox"
                checked={Boolean(st.done)}
                onChange={() => onToggleSubtask?.(task, st.id)}
                className="w-3.5 h-3.5 accent-blue-500 rounded"
              />
              <span className={st.done ? 'line-through text-gray-600' : ''}>{st.title}</span>
            </label>
          ))}
        </div>
      )}
    </motion.div>
  );
}

// ── EmptyState ─────────────────────────────────────────────────────────────
function EmptyState({ icon: IconComponent, msg }) {
  return (
    <div className="flex flex-col items-center py-10 bg-[#1a1a1a] border border-dashed border-gray-800 rounded-2xl">
      <IconComponent className="w-10 h-10 text-gray-700 mb-2"/>
      <p className="text-sm text-gray-600">{msg}</p>
    </div>
  );
}
