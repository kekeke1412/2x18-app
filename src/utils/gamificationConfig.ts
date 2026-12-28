/**
 * Shared Gamification Rank Scale & Executable Point Rules (LOG-06 & Mục 0.5).
 * Calibrated for a realistic 1-semester cadence proportional to 200–1,000 pts/action,
 * and 100% synchronized with rules actually executed in code.
 */

export interface RankTier {
  id: string;
  tier: string;
  sub: string | null;
  min: number;
  max: number;
  color: string;
  glow: string;
  bg: string;
}

export const RANKS: RankTier[] = [
  { id: 'd1', tier: 'Đồng',        sub: 'I',   min: 0,      max: 499,      color: '#b87333', glow: 'rgba(184,115,51,0.55)',  bg: 'rgba(184,115,51,0.09)' },
  { id: 'd2', tier: 'Đồng',        sub: 'II',  min: 500,    max: 999,      color: '#c08840', glow: 'rgba(192,136,64,0.55)',  bg: 'rgba(192,136,64,0.09)' },
  { id: 'd3', tier: 'Đồng',        sub: 'III', min: 1_000,  max: 1_799,    color: '#d09050', glow: 'rgba(208,144,80,0.55)',  bg: 'rgba(208,144,80,0.09)' },
  { id: 's1', tier: 'Bạc',         sub: 'I',   min: 1_800,  max: 2_799,    color: '#9ca3af', glow: 'rgba(156,163,175,0.55)', bg: 'rgba(156,163,175,0.08)' },
  { id: 's2', tier: 'Bạc',         sub: 'II',  min: 2_800,  max: 3_999,    color: '#b0b7c0', glow: 'rgba(176,183,192,0.55)', bg: 'rgba(176,183,192,0.08)' },
  { id: 's3', tier: 'Bạc',         sub: 'III', min: 4_000,  max: 5_499,    color: '#c8cfd8', glow: 'rgba(200,207,216,0.55)', bg: 'rgba(200,207,216,0.08)' },
  { id: 'g1', tier: 'Vàng',        sub: 'I',   min: 5_500,  max: 7_299,    color: '#fbbf24', glow: 'rgba(251,191,36,0.55)',  bg: 'rgba(251,191,36,0.08)' },
  { id: 'g2', tier: 'Vàng',        sub: 'II',  min: 7_300,  max: 9_299,    color: '#fcd34d', glow: 'rgba(252,191,77,0.55)',  bg: 'rgba(252,211,77,0.08)' },
  { id: 'g3', tier: 'Vàng',        sub: 'III', min: 9_300,  max: 11_499,   color: '#fde68a', glow: 'rgba(253,230,138,0.55)', bg: 'rgba(253,230,138,0.08)' },
  { id: 'p1', tier: 'Bạch Kim',    sub: 'I',   min: 11_500, max: 13_999,   color: '#bfdbfe', glow: 'rgba(191,219,254,0.5)',  bg: 'rgba(191,219,254,0.06)' },
  { id: 'p2', tier: 'Bạch Kim',    sub: 'II',  min: 14_000, max: 16_799,   color: '#c8e8ff', glow: 'rgba(200,232,255,0.5)',  bg: 'rgba(200,232,255,0.06)' },
  { id: 'p3', tier: 'Bạch Kim',    sub: 'III', min: 16_800, max: 19_999,   color: '#ddf0ff', glow: 'rgba(221,240,255,0.5)',  bg: 'rgba(221,240,255,0.06)' },
  { id: 'k1', tier: 'Kim Cương',   sub: 'I',   min: 20_000, max: 23_499,   color: '#38bdf8', glow: 'rgba(56,189,248,0.6)',   bg: 'rgba(56,189,248,0.08)' },
  { id: 'k2', tier: 'Kim Cương',   sub: 'II',  min: 23_500, max: 26_999,   color: '#0ea5e9', glow: 'rgba(14,165,233,0.6)',   bg: 'rgba(14,165,233,0.08)' },
  { id: 'k3', tier: 'Kim Cương',   sub: 'III', min: 27_000, max: 30_499,   color: '#7dd3fc', glow: 'rgba(125,211,252,0.6)',  bg: 'rgba(125,211,252,0.09)' },
  { id: 'e1', tier: 'Tinh Anh',    sub: 'I',   min: 30_500, max: 33_499,   color: '#c084fc', glow: 'rgba(192,132,252,0.6)',  bg: 'rgba(192,132,252,0.09)' },
  { id: 'e2', tier: 'Tinh Anh',    sub: 'II',  min: 33_500, max: 36_499,   color: '#a855f7', glow: 'rgba(168,85,247,0.6)',   bg: 'rgba(168,85,247,0.09)' },
  { id: 'e3', tier: 'Tinh Anh',    sub: 'III', min: 36_500, max: 39_999,   color: '#d946ef', glow: 'rgba(217,70,239,0.6)',   bg: 'rgba(217,70,239,0.09)' },
  { id: 'hl', tier: 'Huyền Thoại', sub: null,  min: 40_000, max: 49_999,   color: '#fb923c', glow: 'rgba(251,146,60,0.65)',  bg: 'rgba(251,146,60,0.1)' },
  { id: 'ct', tier: 'Cao Thủ',     sub: null,  min: 50_000, max: Infinity, color: '#fde047', glow: 'rgba(253,224,71,0.7)',   bg: 'rgba(253,224,71,0.1)' },
];

export const POINT_VALUES = {
  UPLOAD_DOC: 1000,
  REPORT_APPROVED: 1000,
  CREATE_VOCAB_SET: 500,
  QUIZ_PERFECT: 1000,
  VOCAB_MASTERED: 500,
  ATTENDANCE_CHECKIN: 500,
  TASK_ON_TIME: 500,
  TASK_LATE: -2000,
  VOTE_PARTICIPATE: 200,
} as const;

export interface PointRuleEntry {
  key: keyof typeof POINT_VALUES;
  pts: string;
  amount: number;
  icon: string;
  action: string;
  note: string;
}

// 100% synced with executable rules in AppContext.tsx
export const GAMIFICATION_RULES: PointRuleEntry[] = [
  { key: 'UPLOAD_DOC',         pts: '+1,000', amount: POINT_VALUES.UPLOAD_DOC,         icon: '📄', action: 'Upload tài liệu môn học',                  note: 'Cộng khi đăng tài liệu mới' },
  { key: 'REPORT_APPROVED',    pts: '+1,000', amount: POINT_VALUES.REPORT_APPROVED,    icon: '📊', action: 'Báo cáo tổng kết được phê duyệt',          note: 'Chỉ cộng 1 lần sau khi duyệt; trừ lại nếu xóa' },
  { key: 'QUIZ_PERFECT',       pts: '+1,000', amount: POINT_VALUES.QUIZ_PERFECT,       icon: '💯', action: 'Hoàn thành Quiz đạt 100%',                 note: 'Thưởng tối đa 1 lần / học phần' },
  { key: 'CREATE_VOCAB_SET',   pts: '+500',   amount: POINT_VALUES.CREATE_VOCAB_SET,   icon: '📚', action: 'Tạo học phần Vocabulary mới',              note: 'Cộng khi tạo học phần mới' },
  { key: 'VOCAB_MASTERED',     pts: '+500',   amount: POINT_VALUES.VOCAB_MASTERED,     icon: '🧠', action: 'Đạt cấp độ "Nhớ sâu" (Lv 6) cho 1 từ',     note: 'Thưởng duy nhất 1 lần / từ' },
  { key: 'ATTENDANCE_CHECKIN', pts: '+500',   amount: POINT_VALUES.ATTENDANCE_CHECKIN, icon: '✅', action: 'Điểm danh buổi họp nhóm',                  note: '1 lần / buổi; trừ lại nếu hủy điểm danh' },
  { key: 'TASK_ON_TIME',       pts: '+500',   amount: POINT_VALUES.TASK_ON_TIME,       icon: '⏰', action: 'Hoàn thành task đúng hạn',                 note: '1 lần / task (trước hoặc trong ngày hạn chót)' },
  { key: 'VOTE_PARTICIPATE',   pts: '+200',   amount: POINT_VALUES.VOTE_PARTICIPATE,   icon: '🗳️', action: 'Tham gia bình chọn nhóm',                  note: '1 lần / bình chọn; trừ lại nếu rút phiếu' },
  { key: 'TASK_LATE',          pts: '-2,000', amount: POINT_VALUES.TASK_LATE,          icon: '⏱️', action: 'Hoàn thành task sau hạn chót (trễ hạn)',   note: 'Áp dụng khi hoàn thành task đã quá deadline' },
];
