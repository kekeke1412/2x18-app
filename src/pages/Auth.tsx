// src/pages/Auth.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ChevronLeft, ShieldCheck, XCircle, Ban } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { motion } from 'framer-motion';
import GlassDialog from '../components/ui/GlassDialog';
import ThemeToggle from '../components/ui/ThemeToggle';

const iconUrl = '/icon-192.jpg';

// Google Logo SVG
const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4" />
    <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853" />
    <path d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.548 0 9s.348 2.825.957 4.039l3.007-2.332z" fill="#FBBC05" />
    <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 6.293C4.672 4.166 6.656 3.58 9 3.58z" fill="#EA4335" />
  </svg>
);

const Spinner = () => (
  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
);

// ── Main Auth Component ────────────────────────────────────────────────────
export default function Auth() {
  const navigate = useNavigate();
  const { loginWithGoogle } = useApp();

  const [loading, setLoading] = useState(false);
  const [pendingInfo, setPendingInfo] = useState<{ status?: string; name?: string; email?: string } | null>(null);

  // ── Google Login ──────────────────────────────────────────────────────────
  const handleGoogle = async () => {
    setLoading(true);
    try {
      const result = await loginWithGoogle();
      if (result?.status && ['pending', 'rejected', 'disabled'].includes(result.status)) {
        setPendingInfo({ status: result.status, name: result?.name, email: result?.email });
      } else if (result?.status === 'ok') {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      console.error('[AuthPage] Google login failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const statusCfg = (() => {
    const status = pendingInfo?.status || 'pending';
    if (status === 'rejected') {
      return {
        title: 'Đơn đăng ký đã bị từ chối',
        desc: 'Yêu cầu tham gia nhóm 2X18 của tài khoản này đã bị từ chối.',
        pill: 'Đã bị từ chối',
        bar: 'from-red-500 via-rose-400 to-red-500',
        iconWrap: 'bg-red-500/12 border-red-500/30',
        pillWrap: 'badge-red',
        dot: 'bg-red-500',
        Icon: XCircle,
        iconCls: 'text-[var(--semantic-red-text)]',
        hint: 'Nếu có nhầm lẫn, hãy nhắn trực tiếp cho Core Team trên Zalo nhóm 2X18 để được xem xét lại.',
      };
    }
    if (status === 'disabled') {
      return {
        title: 'Tài khoản đã bị vô hiệu hóa',
        desc: 'Quyền truy cập hệ thống của tài khoản này hiện đã bị khóa bởi quản trị viên.',
        pill: 'Trạng thái: Đã vô hiệu hóa',
        bar: 'from-gray-500 via-slate-400 to-gray-500',
        iconWrap: 'bg-[var(--bg-subtle)] border-[var(--border-default)]',
        pillWrap: 'badge-gray',
        dot: 'bg-[var(--text-secondary)]',
        Icon: Ban,
        iconCls: 'text-[var(--text-secondary)]',
        hint: 'Vui lòng liên hệ Super Admin hoặc Core Team qua Zalo nhóm 2X18 nếu cần mở lại tài khoản.',
      };
    }
    return {
      title: 'Đang chờ xét duyệt',
      desc: 'Tài khoản của bạn đang chờ Core Team hoặc Super Admin phê duyệt.',
      pill: 'Đang chờ phê duyệt...',
      bar: 'from-amber-500 via-yellow-400 to-amber-500',
      iconWrap: 'bg-amber-500/15 border-amber-500/30',
      pillWrap: 'badge-yellow',
      dot: 'bg-amber-500 animate-pulse',
      Icon: Clock,
      iconCls: 'text-[var(--semantic-yellow-text)]',
      hint: 'Cần gấp? Nhắn vào Zalo nhóm 2X18 để được duyệt sớm hơn.',
    };
  })();

  const StatusIcon = statusCfg.Icon;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row overflow-x-hidden font-sans">
      {/* ── Left panel: Info/Hero (UI-01: theme-adaptive WCAG AA tokens) ── */}
      <div className="flex-1 bg-[var(--bg-surface)] p-6 sm:p-8 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[var(--border-default)] relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-[#1A73E8]/10 via-transparent to-transparent pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center justify-between gap-3 mb-8 lg:mb-12">
            <div className="flex items-center gap-3">
              <img src={iconUrl} alt="2X18" className="w-10 h-10 rounded-2xl object-cover shadow-md border border-[var(--border-default)]" />
              <span className="text-xl font-black text-[var(--text-primary)] tracking-tight">2X18</span>
            </div>
            <ThemeToggle mode="compact" />
          </div>

          <motion.div
            initial="hidden"
            animate="show"
            variants={{
              show: { transition: { staggerChildren: 0.12, delayChildren: 0.1 } }
            }}
            className="space-y-6 lg:space-y-8"
          >
            <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] leading-tight mb-3">
                Quản lý nhóm học tập<br />
                <span className="text-[var(--semantic-blue-text)]">thông minh hơn</span>
              </h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Theo dõi GPA, điểm danh, tài liệu và tiến độ học tập của các thành viên — tất cả trong một nơi.
              </p>
            </motion.div>

            {[
              { icon: '📊', title: 'Tracking GPA realtime', desc: 'So sánh CPA cá nhân với nhóm theo từng học kỳ.' },
              { icon: '🎯', title: 'Hệ thống SME & Tài liệu', desc: 'Phân công chuyên gia, chia sẻ tài liệu qua Google Drive.' },
              { icon: '🏅', title: 'Chiến Tích & Huy Hiệu', desc: 'Gamification — cộng điểm cống hiến mỗi khi đóng góp.' },
            ].map(f => (
              <motion.div
                key={f.title}
                variants={{ hidden: { opacity: 0, x: -10 }, show: { opacity: 1, x: 0 } }}
                className="flex items-start gap-4"
              >
                <div className="w-10 h-10 bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-xl flex items-center justify-center text-xl shrink-0" aria-hidden="true">{f.icon}</div>
                <div>
                  <div className="text-[var(--text-primary)] font-bold text-sm mb-1">{f.title}</div>
                  <div className="text-[var(--text-secondary)] text-xs leading-relaxed">{f.desc}</div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>

        <div className="relative z-10 text-[var(--text-secondary)] text-xs mt-8">
          © 2X18 - K70 Công nghệ bán dẫn | Trường Đại học Khoa học tự nhiên - ĐHQGHN
        </div>
      </div>

      {/* ── Right panel ── */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="flex-1 flex items-center justify-center p-6 lg:p-12 bg-[var(--bg-canvas)]"
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.4 }}
          className="w-full max-w-md glass-strong p-6 sm:p-8 space-y-6"
        >
          <div>
            <h1 className="text-3xl font-black text-[var(--text-primary)] mb-2">Đăng nhập</h1>
            <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
              Sử dụng tài khoản Google để tham gia hệ thống quản lý học tập của nhóm.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={loading}
            className="w-full min-h-[48px] flex items-center justify-center gap-3 bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] disabled:opacity-60 text-[var(--text-primary)] font-semibold text-sm rounded-xl border border-[var(--border-default)] transition-all shadow-sm spring-press"
          >
            {loading ? <Spinner /> : <GoogleLogo />}
            <span>{loading ? 'Đang xử lý...' : 'Tiếp tục với Google'}</span>
          </button>

          <p className="text-center text-xs text-[var(--text-secondary)]">
            Bằng cách đăng nhập, bạn đồng ý với các quy định chung của 2X18 - K70 CÔNG NGHỆ BÁN DẪN.
          </p>
        </motion.div>
      </motion.div>

      {/* ── Account status Top-Layer Modal via GlassDialog (UI-01, UI-02, LOG-18) ── */}
      <GlassDialog
        open={Boolean(pendingInfo)}
        onClose={() => setPendingInfo(null)}
        title={statusCfg.title}
        subtitle="Trạng thái xét duyệt tài khoản 2X18"
        maxWidthClass="max-w-sm"
        footer={
          <button
            type="button"
            autoFocus
            onClick={() => setPendingInfo(null)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 border border-[var(--border-default)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold text-sm rounded-xl transition-all"
          >
            <ChevronLeft className="w-4 h-4" /> Quay lại
          </button>
        }
      >
        <div className="space-y-4 text-center">
          <div className={`h-1 w-full rounded-full bg-gradient-to-r ${statusCfg.bar}`} />
          <div className={`w-16 h-16 ${statusCfg.iconWrap} border-2 rounded-full flex items-center justify-center mx-auto`}>
            <StatusIcon className={`w-8 h-8 ${statusCfg.iconCls}`} aria-hidden="true" />
          </div>
          <p className="text-[var(--text-secondary)] text-sm leading-relaxed">{statusCfg.desc}</p>

          {(pendingInfo?.name || pendingInfo?.email) && (
            <div className="bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-2xl overflow-hidden text-left">
              {[
                pendingInfo?.name && ['Họ tên', pendingInfo.name],
                pendingInfo?.email && ['Email', pendingInfo.email],
              ].filter(Boolean).map(([k, v]: any) => (
                <div key={k} className="flex justify-between items-center px-4 py-2.5 border-b border-[var(--border-default)] last:border-0">
                  <span className="text-xs text-[var(--text-secondary)]">{k}</span>
                  <span className="text-sm font-semibold text-[var(--text-primary)] truncate max-w-[190px]">{v}</span>
                </div>
              ))}
            </div>
          )}

          <div className={`w-full justify-center py-2.5 px-4 rounded-xl text-sm font-semibold gap-2 inline-flex items-center ${statusCfg.pillWrap}`}>
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusCfg.dot}`} />
            <span>{statusCfg.pill}</span>
          </div>

          <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-xl flex items-start gap-2 text-left">
            <ShieldCheck className="w-4 h-4 text-[var(--semantic-blue-text)] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{statusCfg.hint}</p>
          </div>
        </div>
      </GlassDialog>
    </div>
  );
}
