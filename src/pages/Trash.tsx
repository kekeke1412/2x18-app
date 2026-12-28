// src/pages/Trash.jsx
import React, { useState } from 'react';
import {
  Trash2, RotateCcw, ShieldAlert, ClipboardList, FileText,
  Calendar, BookOpen, Map, AlertTriangle, X, CheckCircle2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { motion, AnimatePresence } from 'framer-motion';
import { useTrash } from '../hooks/useDomainQueries';
import GlassDialog from '../components/ui/GlassDialog';

// Type metadata
const TYPE_META = {
  task:             { label:'Task',           Icon:ClipboardList, color:'text-blue-400',  bg:'bg-blue-500/10' },
  doc:              { label:'Tài liệu',       Icon:FileText,      color:'text-yellow-400',bg:'bg-yellow-500/10' },
  privateDoc:       { label:'Tài liệu nội bộ',Icon:FileText,      color:'text-amber-400', bg:'bg-amber-500/10' },
  event:            { label:'Sự kiện lịch',   Icon:Calendar,      color:'text-purple-400',bg:'bg-purple-500/10' },
  subjectTask:      { label:'Checklist môn',  Icon:BookOpen,      color:'text-green-400', bg:'bg-green-500/10' },
  roadmapEvent:     { label:'Lộ trình',       Icon:Map,           color:'text-orange-400',bg:'bg-orange-500/10' },
  attendanceSession:{ label:'Buổi họp nhóm', Icon:Calendar,      color:'text-cyan-400',  bg:'bg-cyan-500/10'  },
  vote:             { label:'Bình chọn',      Icon:ClipboardList, color:'text-pink-400',  bg:'bg-pink-500/10'  },
  report:           { label:'Báo cáo',        Icon:FileText,      color:'text-teal-400',  bg:'bg-teal-500/10'  },
  vocabSet:         { label:'Học phần', Icon:BookOpen, color:'text-blue-400', bg:'bg-blue-500/10' },
  roadmapYear:      { label:'Năm học', Icon:Map, color:'text-orange-400', bg:'bg-orange-500/10' },
};

function getItemName(item) {
  switch (item.type) {
    case 'task':              return item.data?.task          || '(Không tên)';
    case 'doc':
    case 'privateDoc':        return item.data?.name         || '(Không tên)';
    case 'event':             return item.data?.title        || '(Không tên)';
    case 'subjectTask':       return item.data?.title        || '(Không tên)';
    case 'roadmapEvent':      return item.data?.level || item.data?.task || item.data?.goal || item.data?.title || '(Không tên)';
    case 'vote':              return item.data?.title        || '(Không tên)';
    case 'attendanceSession': return item.data?.sessionTitle || '(Không tên)';
    case 'report':            return item.data?.title        || '(Không tên)';
    case 'vocabSet':          return item.data?.title || item.data?.name || 'Học phần';
    case 'roadmapYear':       return `Năm ${item.data?.year}`;
    default:                  return '(Mục không rõ)';
  }
}

function getItemSub(item) {
  switch (item.type) {
    case 'task':              return item.data?.code ? `Môn: ${item.data.code}` : '';
    case 'doc':
    case 'privateDoc':        return item.data?.type ? `Loại: ${item.data.type}` : '';
    case 'event':             return item.data?.date ? `Ngày: ${item.data.date}` : '';
    case 'subjectTask':       return item.meta?.subjectId ? `Môn: ${item.meta.subjectId}` : '';
    case 'roadmapEvent':      return item.meta?.year ? `Năm: ${item.meta.year}` : '';
    case 'vote':              return item.data?.creator ? `Tạo bởi: ${item.data.creator}` : '';
    case 'attendanceSession': return item.data?.date ? `Ngày họp: ${item.data.date}` : '';
    case 'report':            return item.data?.type === 'event' ? 'Tóm tắt sự kiện' : item.data?.type === 'book' ? 'Sách / Giáo trình' : 'Báo cáo nghiên cứu';
    default:                  return '';
  }
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('vi-VN', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
  } catch { return iso; }
}

// ── Confirm Modal via GlassDialog Top Layer (UI-02 & UI-10) ───────────────
function ConfirmModal({ msg, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <GlassDialog
      open={true}
      onClose={onClose}
      title="Xác nhận xóa vĩnh viễn"
      maxWidthClass="max-w-xs"
      footer={
        <div className="flex gap-3">
          <button type="button" autoFocus onClick={onClose}
            className="flex-1 py-2.5 border border-[var(--border-default)] rounded-xl text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]">
            Hủy
          </button>
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); const saved = await onConfirm(); setBusy(false); if (saved !== false) onClose(); }}
            className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold text-sm rounded-xl">
            {busy ? 'Đang xử lý…' : 'Xác nhận'}
          </button>
        </div>
      }
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5"/>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{msg}</p>
      </div>
    </GlassDialog>
  );
}

// ── Trash Item Row ─────────────────────────────────────────────────────────
function TrashRow({ item, onRestore, onDelete }) {
  const meta    = TYPE_META[item.type] || TYPE_META.task;
  const name    = getItemName(item);
  const sub     = getItemSub(item);
  const delDate = formatDate(item.deletedAt);
  const [confirmDel, setConfirmDel] = useState(false);

  return (
    <>
      <motion.div 
        layout
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-4 rounded-xl border border-gray-800/60 bg-[#1a1a1a] hover:border-gray-700 transition-all group"
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          {/* Icon */}
          <div className={`w-9 h-9 ${meta.bg} rounded-xl flex items-center justify-center shrink-0`}>
            <meta.Icon className={`w-4 h-4 ${meta.color}`}/>
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-2 flex-wrap">
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 ${meta.bg} ${meta.color} border-current/20`}>
                {meta.label}
              </span>
              <span className="text-sm font-medium text-gray-200 line-clamp-2 break-words">{name}</span>
            </div>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              {sub && <span className="text-[10px] text-gray-500">{sub}</span>}
              <span className="text-[10px] text-gray-500">
                Xóa bởi <span className="text-gray-400 font-medium">{item.deletedByName||'Unknown'}</span>
                {delDate && <span> · {delDate}</span>}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-800/40">
          <button type="button" onClick={()=>onRestore(item.id)}
            title="Khôi phục"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-green-500/10 hover:bg-green-500/20 text-green-400 border border-green-500/20 rounded-lg text-xs font-bold transition-colors">
            <RotateCcw className="w-3 h-3"/> Khôi phục
          </button>
          <button type="button" onClick={()=>setConfirmDel(true)}
            title="Xóa vĩnh viễn"
            aria-label="Xóa vĩnh viễn"
            className="p-2 text-gray-500 hover:text-red-400 border border-gray-800 hover:border-red-500/30 rounded-lg transition-colors">
            <Trash2 className="w-4 h-4"/>
          </button>
        </div>
      </motion.div>

      <AnimatePresence>
        {confirmDel && (
          <ConfirmModal
            msg={`Xóa vĩnh viễn "${name}"? Hành động này không thể hoàn tác.`}
            onConfirm={()=>onDelete(item.id)}
            onClose={()=>setConfirmDel(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────
const ALL_TYPES = Object.keys(TYPE_META);

export default function Trash() {
  const { isCore, restoreFromTrash, permanentDeleteTrash, emptyTrash } = useApp();
  const { data: trash = [] } = useTrash();
  const [filter,       setFilter]       = useState('all');
  const [pagination,   setPagination]   = useState({ key: 'all', count: 25 });
  const visibleCount = pagination.key === filter ? pagination.count : 25;
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  // Guard — chỉ Core truy cập
  if (!isCore) {
    return (
      <div className="h-full bg-[#121212] flex items-center justify-center">
        <div className="text-center p-10">
          <ShieldAlert className="w-12 h-12 text-red-400 mx-auto mb-3"/>
          <h2 className="text-white font-black text-lg mb-1">Không có quyền truy cập</h2>
          <p className="text-gray-500 text-sm">Thùng rác chỉ dành cho Core Team.</p>
        </div>
      </div>
    );
  }

  const items = (trash || []).slice().sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
  const filtered = filter==='all' ? items : items.filter(i=>i.type===filter);

  const filterTabs = [
    { key:'all', label:'Tất cả', count:items.length },
    ...ALL_TYPES.map(t => ({
      key: t,
      label: TYPE_META[t]?.label || t,
      count: items.filter(i=>i.type===t).length,
    })).filter(t=>t.count>0),
  ];

  return (
    <div className="h-full bg-[#121212] text-gray-200 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-gray-800/60 bg-[#141414] shrink-0">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-red-400"/> Thùng rác
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">{items.length} mục · Chỉ Core Team thấy trang này</p>
          </div>
          {items.length > 0 && (
            <button onClick={()=>setConfirmEmpty(true)}
              className="flex items-center gap-2 px-4 py-2 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-xl text-xs font-bold transition-colors">
              <Trash2 className="w-3.5 h-3.5"/> Dọn sạch thùng rác
            </button>
          )}
        </div>

        {/* Filter tabs */}
        {filterTabs.length > 1 && (
          <div className="flex gap-1 mt-4 overflow-x-auto custom-scrollbar pb-1">
            {filterTabs.map(t=>(
              <button key={t.key} onClick={()=>setFilter(t.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  filter===t.key?'bg-blue-600 text-white':'text-gray-500 hover:text-gray-300 hover:bg-[#222]'
                }`}>
                {t.label}
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${filter===t.key?'bg-white/20 text-white':'bg-gray-800 text-gray-500'}`}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-28 lg:pb-6">
        {filtered.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center py-20 bg-[#1a1a1a] border border-dashed border-gray-800 rounded-2xl"
          >
            <CheckCircle2 className="w-12 h-12 text-gray-700 mb-3"/>
            <p className="text-gray-500 font-medium">Thùng rác trống</p>
            <p className="text-xs text-gray-600 mt-1">Các mục bị xóa sẽ xuất hiện ở đây.</p>
          </motion.div>
        ) : (
          <div className="space-y-2">
            <AnimatePresence mode="popLayout">
              {filtered.slice(0, visibleCount).map(item=>(
                <TrashRow
                  key={item.id}
                  item={item}
                  onRestore={restoreFromTrash}
                  onDelete={permanentDeleteTrash}
                />
              ))}
            </AnimatePresence>
            {filtered.length > visibleCount && (
              <div className="flex justify-center pt-3">
                <button
                  type="button"
                  onClick={() => setPagination({ key: filter, count: visibleCount + 25 })}
                  className="px-4 py-2 bg-[#1a1a1a] hover:bg-[#252525] border border-gray-800 rounded-xl text-xs font-bold text-blue-400 transition-colors"
                >
                  Xem thêm ({filtered.length - visibleCount} mục)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirm empty trash */}
      <AnimatePresence>
        {confirmEmpty && (
          <ConfirmModal
            msg={`Xóa vĩnh viễn tất cả ${items.length} mục trong thùng rác? Không thể hoàn tác.`}
            onConfirm={emptyTrash}
            onClose={()=>setConfirmEmpty(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
