// src/pages/Attendance.jsx
import React, { useState, useMemo } from 'react';
import { Users, Plus, X, Calendar, Clock, Trash2, ExternalLink, Pencil } from 'lucide-react';
import UserAvatar from '../components/UserAvatar';
import GlassDialog from '../components/ui/GlassDialog';
import { useApp } from '../context/AppContext';
import { createCalendarEvent } from '../services/googleApi';
import { localDateStr, safeExternalUrl, isImeComposing, toDisplay, isValidTimeRange } from '../utils/stringUtils';
import { useAttendance, useMembers } from '../hooks/useDomainQueries';
import { motion, AnimatePresence } from 'framer-motion';

const REMINDER_OPTIONS = [
  { value: 0,    label: 'Không nhắc' },
  { value: 5,    label: '5 phút trước' },
  { value: 15,   label: '15 phút trước' },
  { value: 30,   label: '30 phút trước' },
  { value: 60,   label: '1 giờ trước' },
  { value: 1440, label: '1 ngày trước' },
];

const isToday = (dateStr: string) => {
  if (!dateStr) return false;
  return dateStr === localDateStr();
};

const detectLinkType = (url?: string) => {
  if (!url) return null;
  if (url.includes('meet.google')) return { label: 'Google Meet' };
  if (url.includes('zoom.us'))    return { label: 'Zoom' };
  if (url.includes('teams.'))     return { label: 'Microsoft Teams' };
  return { label: 'Tham gia họp' };
};

export default function Attendance() {
  const {
    currentUser,
    checkAttendance,
    addAttendanceSession,
    deleteAttendanceSession,
    editAttendanceSession,
    isCore,
    toast,
    requireGoogleAuth
  } = useApp();

  const { data: attendance = [] } = useAttendance();
  const { data: members = [] } = useMembers();
  const activeMembers = useMemo(
    () => members.filter((m: any) => m.status === 'active'),
    [members]
  );

  const [selected,  setSelected]  = useState<string | null>(null);
  const [showAdd,   setShowAdd]   = useState(false);
  const [newTitle,   setNewTitle]   = useState('');
  const [newDate,    setNewDate]    = useState('');
  const [newLink,    setNewLink]    = useState('');
  const [newStartTime, setNewStartTime] = useState('20:00');
  const [newEndTime,   setNewEndTime]   = useState('21:30');
  const [newReminderMinutes, setNewReminderMinutes] = useState(30);
  
  const [createMeet, setCreateMeet] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [editData, setEditData] = useState<any>(null);
  // Mục 0.4 & LOG-11: Only Core/Super Admin can create/edit/delete attendance sessions
  const canManage = isCore;

  const activeSessionId = selected && attendance.some((s: any) => s.sessionId === selected)
    ? selected
    : (attendance[0]?.sessionId || null);

  const session  = attendance.find((s: any) => s.sessionId === activeSessionId);
  const myRecord = (session?.present || []).includes(currentUser?.id) || false;
  const canCheckIn = Boolean(session && isToday(session.date));

  const handleCheck = async () => {
    if (!session || !activeSessionId) return;
    const willCheck = !myRecord;
    if (!await checkAttendance({ sessionId: activeSessionId, userId: currentUser?.id, checked: willCheck })) return;
    toast(
      willCheck ? 'Điểm danh thành công! +500 điểm cống hiến 🎉' : 'Đã hủy điểm danh',
      willCheck ? 'success' : 'info'
    );
  };

  const handleJoinMeeting = (link?: string) => {
    const safeLink = safeExternalUrl(link);
    if (!safeLink) {
      toast('Liên kết phòng họp không hợp lệ.', 'error');
      return;
    }
    if (canCheckIn && !myRecord && activeSessionId) {
      checkAttendance({ sessionId: activeSessionId, userId: currentUser?.id, checked: true }).then((saved: any) => {
        if (saved) toast('Đã điểm danh khi bạn tham gia họp! +500 điểm 🎉', 'success');
      });
    }
    window.open(safeLink, '_blank', 'noopener,noreferrer');
  };

  const addSession = async () => {
    if (!newTitle.trim() || !newDate) return;
    if (newStartTime && newEndTime && !isValidTimeRange(newStartTime, newEndTime)) {
      toast('Giờ kết thúc phải sau giờ bắt đầu.', 'error');
      return;
    }
    
    let finalUrl = newLink.trim();
    if (!createMeet && finalUrl && !safeExternalUrl(finalUrl)) {
      toast('Link họp không hợp lệ (chỉ hỗ trợ http/https).', 'error');
      return;
    }

    if (createMeet) {
      setIsCreating(true);
      try {
        const token = await requireGoogleAuth();
        if (!token) {
          setIsCreating(false);
          return;
        }
        const eventPayload = {
          title: newTitle.trim(),
          description: 'Họp nhóm / Điểm danh 2X18',
          date: newDate,
          startTime: newStartTime || '20:00',
          endTime: newEndTime || '',
          createMeetLink: true,
          reminderMinutes: newReminderMinutes || 0,
        };
        
        let eventRes;
        try {
          eventRes = await createCalendarEvent(token, eventPayload);
        } catch (apiErr: any) {
          if (apiErr.message === 'EXPIRED_TOKEN') {
            const newToken = await requireGoogleAuth(true);
            if (newToken) {
              eventRes = await createCalendarEvent(newToken, eventPayload);
            } else {
              throw new Error('Phiên Google hết hạn. Vui lòng đăng nhập lại.');
            }
          } else {
            throw apiErr;
          }
        }
        
        if (eventRes && eventRes.meetLink) {
          finalUrl = eventRes.meetLink;
          toast('Đã tạo link Google Meet thành công!', 'success');
        }
      } catch (err: any) {
        toast(err.message || 'Lỗi khi tạo Google Meet', 'error');
        setIsCreating(false);
        return;
      }
      setIsCreating(false);
    }

    const saved = await addAttendanceSession({ sessionTitle: newTitle.trim(), date: newDate, meetLink: finalUrl, startTime: newStartTime, endTime: newEndTime, reminderMinutes: newReminderMinutes });
    if (!saved) { setNewLink(finalUrl); setCreateMeet(false); return; }

    setNewTitle(''); setNewDate(''); setNewLink(''); setNewStartTime('20:00'); setNewEndTime('21:30'); setNewReminderMinutes(30); setShowAdd(false); setCreateMeet(false);
  };

  const handleDelete = (sessionId: string) => {
    if (deleteAttendanceSession) {
      deleteAttendanceSession(sessionId);
      if (activeSessionId === sessionId) {
        setSelected(attendance.find((s: any) => s.sessionId !== sessionId)?.sessionId || null);
      }
    }
    setConfirmDel(null);
  };

  const handleSaveEdit = () => {
    const title = String(editData?.sessionTitle || '').trim();
    if (!title || !editData?.date) return;
    if (editData?.startTime && editData?.endTime && !isValidTimeRange(editData.startTime, editData.endTime)) {
      toast('Giờ kết thúc phải sau giờ bắt đầu.', 'error');
      return;
    }
    const trimmedLink = String(editData?.meetLink || '').trim();
    if (trimmedLink && !safeExternalUrl(trimmedLink)) {
      toast('Link họp không hợp lệ (chỉ hỗ trợ http/https).', 'error');
      return;
    }
    editAttendanceSession({
      sessionId: editData.sessionId,
      sessionTitle: title,
      date: editData.date,
      startTime: editData.startTime || '',
      endTime: editData.endTime || '',
      meetLink: trimmedLink
    });
    setEditData(null);
  };

  const attendRate = (s: any) => {
    if (!s) return 0;
    const presentCount = (s.present || []).length;
    const denom = s.total > 0 ? s.total : activeMembers.length;
    return denom > 0 ? Math.min(100, Math.round((presentCount / denom) * 100)) : 0;
  };
  const canSubmit = Boolean(newTitle.trim() && newDate);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.4 }}
      className="h-full bg-[#121212] text-gray-200 flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-800/60 bg-[#141414] shrink-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-400"/> Điểm danh & Họp nhóm
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {attendance.length} buổi đã tổ chức · Theo dõi sự tham gia của từng thành viên
            </p>
          </div>
          {canManage && (
            <button onClick={() => setShowAdd(v => !v)}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition-all">
              <Plus className="w-3.5 h-3.5"/> Tạo buổi mới
            </button>
          )}
        </div>

        {/* Add form */}
        <AnimatePresence>
          {showAdd && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 p-3 bg-[#1e1e1e] border border-blue-500/20 rounded-xl overflow-hidden space-y-3"
            >
              <div className="flex gap-3 items-end flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <label className="text-[10px] text-gray-500 font-bold block mb-1">TÊN BUỔI HỌP *</label>
                  <input className="input-dark" placeholder="VD: Họp SME Giải tích tuần 9..."
                    value={newTitle} onChange={e => setNewTitle(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !isImeComposing(e) && canSubmit) addSession(); }}/>
                </div>
                <div>
                  <label className="text-[10px] text-gray-500 font-bold block mb-1">NGÀY HỌP *</label>
                  <input type="date" className="input-dark" value={newDate} onChange={e => setNewDate(e.target.value)}/>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-[10px] text-gray-500 font-bold block mb-1">GIỜ BẮT ĐẦU</label>
                  <input type="time" className="input-dark w-full" value={newStartTime} onChange={e => setNewStartTime(e.target.value)}/>
                </div>
                <div className="flex-1">
                  <label className="text-[10px] text-gray-500 font-bold block mb-1">GIỜ KẾT THÚC</label>
                  <input type="time" className="input-dark w-full" value={newEndTime} onChange={e => setNewEndTime(e.target.value)}/>
                </div>
              </div>
              <div>
                <label className="text-[10px] text-gray-500 font-bold block mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3"/> NHẮC NHỞ TRƯỚC KHI HỌP
                </label>
                <select className="input-dark w-full" value={newReminderMinutes}
                  onChange={e => setNewReminderMinutes(Number(e.target.value))}>
                  {REMINDER_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 items-end">
                <div className="flex-1">
                  <label className="text-[10px] text-gray-500 font-bold block mb-1">LINK HỌP (tùy chọn)</label>
                  <div className="relative">
                    <input className={`input-dark ${createMeet ? 'opacity-50 cursor-not-allowed' : ''}`} 
                      placeholder={createMeet ? "Sẽ tự động tạo link..." : "https://meet.google.com/..."}
                      value={createMeet ? '' : newLink} onChange={e => setNewLink(e.target.value)} disabled={createMeet || isCreating}/>
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                      <input type="checkbox" id="createMeet" checked={createMeet} onChange={e => setCreateMeet(e.target.checked)} disabled={isCreating}
                        className="w-3.5 h-3.5 rounded border-gray-700 bg-gray-800 text-blue-500 focus:ring-blue-500 cursor-pointer"/>
                      <label htmlFor="createMeet" className="text-[10px] text-blue-400 font-bold cursor-pointer whitespace-nowrap">Tạo Meet</label>
                    </div>
                  </div>
                </div>
                <button
                  onClick={addSession}
                  disabled={!canSubmit || isCreating}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm rounded-xl transition-all min-w-[60px] flex justify-center">
                  {isCreating ? <Clock className="w-4 h-4 animate-spin"/> : 'OK'}
                </button>
                <button onClick={() => setShowAdd(false)} className="p-2 text-gray-500 hover:text-white"><X className="w-4 h-4"/></button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-28 lg:pb-6">
        {attendance.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 bg-[#1a1a1a] border border-dashed border-gray-800 rounded-2xl">
            <Users className="w-12 h-12 text-gray-700 mb-3"/>
            <p className="text-gray-500 font-medium">Chưa có buổi điểm danh nào</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Danh sách buổi họp</div>
              <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }} className="space-y-2">
                {attendance.map((s: any) => (
                  <motion.div 
                    layout key={s.sessionId} onClick={() => setSelected(s.sessionId)}
                    variants={{ hidden: { opacity: 0, x: -10 }, show: { opacity: 1, x: 0 } }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${activeSessionId === s.sessionId ? 'border-blue-500/40 bg-blue-500/10' : 'border-gray-800/60 bg-[#1a1a1a] hover:border-gray-700'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-gray-200 leading-tight flex-1">{s.sessionTitle}</div>
                      {canManage && (
                        <div className="flex gap-1 shrink-0">
                          <button type="button" aria-label="Chỉnh sửa buổi họp" onClick={e => { e.stopPropagation(); setEditData({ ...s, meetLink: s.meetLink || '', startTime: s.startTime || '', endTime: s.endTime || '' }); }} className="min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center text-gray-500 hover:text-blue-400 rounded-lg hover:bg-blue-500/10"><Pencil className="w-3.5 h-3.5"/></button>
                          <button type="button" aria-label="Xóa buổi họp" onClick={e => { e.stopPropagation(); setConfirmDel(s.sessionId); }} className="min-w-[32px] min-h-[32px] p-1.5 flex items-center justify-center text-gray-500 hover:text-red-400 rounded-lg hover:bg-red-500/10"><Trash2 className="w-3.5 h-3.5"/></button>
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                      <Calendar className="w-3 h-3"/> {toDisplay(s.date)}
                      {s.startTime && <><span className="mx-1 text-gray-700">·</span>{s.startTime}</>}
                      <span className="mx-1 text-gray-700">·</span>{(s.present||[]).length}/{s.total || activeMembers.length}
                    </div>
                    <div className="mt-2 h-1.5 bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${attendRate(s)}%` }}/>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </div>

            {session ? (
              <div className="md:col-span-2">
                <div className="bg-[#1a1a1a] border border-gray-800/60 rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-800/60 flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <h3 className="font-bold text-white">{session.sessionTitle}</h3>
                      <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5">
                        <span>{toDisplay(session.date)}</span>
                        {session.startTime && <span>· {session.startTime}{session.endTime ? `–${session.endTime}` : ''}</span>}
                        <span>· <strong className="text-green-400">{(session.present||[]).length}</strong>/{session.total || activeMembers.length} có mặt</span>
                      </p>
                      {safeExternalUrl(session.meetLink) && (
                        <button onClick={() => handleJoinMeeting(session.meetLink)} className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-400 bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-lg">
                          <ExternalLink className="w-3 h-3"/> {detectLinkType(session.meetLink)?.label || 'Tham gia họp'}
                        </button>
                      )}
                    </div>
                    {canCheckIn && (
                      <button onClick={handleCheck} className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${myRecord ? 'bg-green-600 text-white' : 'bg-blue-600 text-white'}`}>
                        {myRecord ? '✓ Đã điểm danh' : 'Điểm danh ngay'}
                      </button>
                    )}
                  </div>
                  <div className="p-5 flex flex-wrap gap-3.5 justify-center sm:justify-start">
                    {activeMembers.map((m: any) => {
                      const present = (session.present||[]).includes(m.id);
                      return (
                        <div key={m.id} title={`${m.fullName} (${present ? 'Có mặt' : 'Vắng'})`}
                          className="relative group cursor-pointer transition-all duration-300">
                          <div className={`p-0.5 rounded-full border-2 transition-all duration-300 ${
                            present 
                              ? 'border-green-500/80 shadow-md shadow-green-500/20' 
                              : 'border-red-500/40 opacity-50 hover:opacity-100'
                          }`}>
                            <UserAvatar user={m} size={42} isMe={m.id === currentUser?.id} />
                          </div>
                          {/* Dot Indicator */}
                          <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#1a1a1a] ${
                            present ? 'bg-green-500' : 'bg-red-500'
                          }`} />
                          
                          {/* Floating name tooltip on hover */}
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 bg-black/90 border border-gray-800/80 px-2 py-1 rounded-md text-[10px] text-gray-200 font-bold whitespace-nowrap opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-10 shadow-xl">
                            {m.fullName}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="md:col-span-2 flex items-center justify-center py-20 text-gray-600">Chọn buổi họp để xem chi tiết</div>
            )}
          </div>
        )}
      </div>

      <GlassDialog
        open={Boolean(confirmDel)}
        onClose={() => setConfirmDel(null)}
        title="Xóa buổi họp?"
        maxWidthClass="max-w-sm"
        footer={
          <div className="flex gap-3">
            <button type="button" autoFocus onClick={() => setConfirmDel(null)} className="flex-1 py-2.5 border border-[var(--border-default)] rounded-xl text-sm font-semibold text-[var(--text-secondary)]">Hủy</button>
            <button type="button" onClick={() => confirmDel && handleDelete(confirmDel)} className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold text-sm rounded-xl">Chuyển thùng rác</button>
          </div>
        }
      >
        <p className="text-sm text-[var(--text-secondary)]">Dữ liệu buổi họp và danh sách điểm danh sẽ được chuyển vào thùng rác (Core Team có thể khôi phục).</p>
      </GlassDialog>

      <GlassDialog
        open={Boolean(editData)}
        onClose={() => setEditData(null)}
        title="Chỉnh sửa buổi họp"
        maxWidthClass="max-w-md"
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => setEditData(null)} className="flex-1 py-2.5 border border-[var(--border-default)] rounded-xl text-sm font-semibold text-[var(--text-secondary)]">Hủy</button>
            <button type="button" onClick={handleSaveEdit} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm rounded-xl">Lưu</button>
          </div>
        }
      >
        {editData && (
          <div className="space-y-3">
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">TÊN BUỔI HỌP *</label>
              <input className="input-dark w-full" placeholder="Tiêu đề" value={editData.sessionTitle || ''} onChange={e => setEditData({...editData, sessionTitle: e.target.value})} />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">NGÀY HỌP *</label>
              <input type="date" className="input-dark w-full" value={editData.date || ''} onChange={e => setEditData({...editData, date: e.target.value})} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] text-gray-500 font-bold block mb-1">GIỜ BẮT ĐẦU</label>
                <input type="time" className="input-dark w-full" value={editData.startTime || ''} onChange={e => setEditData({...editData, startTime: e.target.value})} />
              </div>
              <div>
                <label className="text-[10px] text-gray-500 font-bold block mb-1">GIỜ KẾT THÚC</label>
                <input type="time" className="input-dark w-full" value={editData.endTime || ''} onChange={e => setEditData({...editData, endTime: e.target.value})} />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 font-bold block mb-1">LINK HỌP</label>
              <input className="input-dark w-full" placeholder="https://meet.google.com/..." value={editData.meetLink || ''} onChange={e => setEditData({...editData, meetLink: e.target.value})} />
            </div>
          </div>
        )}
      </GlassDialog>
    </motion.div>
  );
}
