export type MemberRole = 'super_admin' | 'core' | 'member';
export type MemberStatus = 'active' | 'pending' | 'rejected' | 'disabled';

export interface Member {
  id: string;
  uid?: string;
  stt?: string | number;
  fullName: string;
  mssv?: string;
  msv?: string;
  role: MemberRole;
  status: MemberStatus;
  avatarUrl?: string;
  gender?: string;
  dob?: string;
  pob?: string;
  hometown?: string;
  ethnicity?: string;
  bloodType?: string;
  phone?: string;
  phoneFamily?: string;
  email?: string;
  mailSchool?: string;
  mailVnu?: string;
  facebook?: string;
  cccd?: string;
  bank?: string;
  permanentAddress?: string;
  currentAddress?: string;
  unionMember?: string;
  partyMember?: string;
  reason?: string;
  registeredAt?: string;
  [key: string]: any;
}

export type User = Member;

export interface Subject {
  id: string;
  code: string;
  name: string;
  credits: number;
  type: string;
  excludeCPA?: boolean;
  electiveGroup?: string;
}

export type GradeStatus =
  | 'Chưa học'
  | 'Đang học'
  | 'Đã học'
  | 'Được miễn'
  | 'Đạt'
  | 'Chưa đạt'
  | 'Không học';

export interface GradeRetake {
  he10?: number | string;
  cc?: number | string;
  gk?: number | string;
  ck?: number | string;
  weights?: [number, number, number];
  status?: GradeStatus | string;
  semester?: number | string;
}

export interface GradeRecord {
  he10?: number | string;
  cc?: number | string;
  gk?: number | string;
  ck?: number | string;
  weights?: [number, number, number];
  status?: GradeStatus | string;
  semester?: number | string;
  retakes?: GradeRetake[];
  [key: string]: any;
}

export type Grade = GradeRecord;
export type UserGradesMap = Record<string, GradeRecord>;
export type AllGradesMap = Record<string, UserGradesMap>;

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  userId?: string;
  assignees?: string[];
  createdBy?: string;
  code?: string;
  subjectId?: string;
  task: string;
  deadline: string;
  date?: string;
  type?: string;
  priority?: 'high' | 'medium' | 'low';
  subtasks?: TaskSubtask[];
  done: boolean;
  doneAt?: string | null;
  completedBy?: string | null;
  rewardedBy?: string | null;
  rewardDelta?: number;
  [key: string]: any;
}

export type Task = TaskItem;

export interface SubjectDoc {
  id: string;
  name: string;
  url: string;
  type?: string;
  private?: boolean;
  uploadedBy?: string;
  uploadedByName?: string;
  uploadedAt?: string;
  ratings?: Record<string, number>;
  rating?: number;
  [key: string]: any;
}

export interface SubjectChecklistItem {
  id: string;
  title: string;
  createdBy?: string;
  doneBy?: Record<string, boolean>;
  [key: string]: any;
}

export interface SubjectComment {
  id: string;
  user: string;
  userId?: string;
  authorId?: string;
  text: string;
  time: string;
  date?: string;
  pinned?: boolean;
  [key: string]: any;
}

export interface ReportItem {
  id: string;
  title: string;
  link: string;
  type: 'event' | 'research' | 'book' | string;
  status: 'pending' | 'approved' | 'needs_revision' | string;
  authorId: string;
  description?: string;
  tags?: string[];
  subjectId?: string;
  revisionNote?: string;
  createdAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rewarded?: boolean;
  classification?: Record<string, any>;
  [key: string]: any;
}

export interface NotificationItem {
  id: string;
  msg: string;
  type: string;
  link?: string;
  time?: string;
  read?: boolean;
  readBy?: Record<string, boolean>;
}

export interface TrashItem {
  id: string;
  type: string;
  data: any;
  meta?: Record<string, any>;
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
}

export interface AuditLog {
  id: string;
  time: string;
  action: string;
  actorId?: string;
  actorName?: string;
  target?: string;
  detail?: string;
}

export interface ToastItem {
  id: string;
  msg: string;
  type: 'info' | 'success' | 'warning' | 'error' | string;
}

export interface AppContextValue {
  members: Member[];
  grades: AllGradesMap;
  tasks: TaskItem[];
  smeMap: Record<string, string>;
  subjectTasks: Record<string, SubjectChecklistItem[]>;
  subjectComments: Record<string, SubjectComment[]>;
  notifications: NotificationItem[];
  docs: Record<string, SubjectDoc[]>;
  contributions: Record<string, number>;
  auditLogs: AuditLog[];
  semesterLabels: Record<string, string>;
  trash: TrashItem[];
  reports: ReportItem[];
  currentUser: Member | null;
  isLoading: boolean;
  dataErrors: Record<string, string>;
  unreadCount: number;
  toasts: ToastItem[];
  isCore: boolean;
  isSuperAdmin: boolean;
  isLearningSme: boolean;
  myGrades: UserGradesMap;
  myGradesEnriched: Array<Record<string, any>>;
  activeMembers: Member[];
  pendingMembers: Member[];
  selectedProfileUser: Member | null;
  setSelectedProfileUser: React.Dispatch<React.SetStateAction<Member | null>>;
  logout: () => Promise<void>;
  loginWithGoogle: () => Promise<{ status: string; name?: string; email?: string } | undefined>;
  requireGoogleAuth: (force?: boolean) => Promise<string | null>;
  toast: (msg: string, type?: string, duration?: number) => void;
  rmToast: (id: string) => void;
  updateProfile: (fields: Record<string, any>) => Promise<any>;
  updateMemberProfile: (id: string, fields: Record<string, any>) => Promise<any>;
  syncGrades: (userId: string, gradesData: UserGradesMap) => Promise<any>;
  updateGrade: (userId: string, subjectId: string, field: string, value: any) => Promise<any>;
  approveUser: (id: string) => Promise<any>;
  rejectUser: (id: string) => Promise<any>;
  kickMember: (id: string) => Promise<any>;
  updateRole: (payload: { memberId: string; role: MemberRole }) => Promise<any>;
  addTask: (task: Record<string, any>) => Promise<any>;
  editTask: (taskOrId: string | Record<string, any>, patchFields?: Record<string, any>) => Promise<any>;
  deleteTask: (id: string) => Promise<any>;
  toggleTask: (id: string) => Promise<any>;
  addSubjectTask: (subjectId: string, task: Record<string, any>) => Promise<any>;
  editSubjectTask: (subjectId: string, task: Record<string, any>) => Promise<any>;
  deleteSubjectTask: (subjectId: string, taskId: string) => Promise<any>;
  tickSubjectTask: (subjectId: string, taskId: string, userId: string, done: boolean) => Promise<any>;
  addSubjectComment: (subjectId: string, text: string) => Promise<any>;
  pinSubjectComment?: (subjectId: string, commentId: string, pinned: boolean) => Promise<any>;
  setSme: (payload: { subjectId: string; userId?: string; memberName?: string }) => Promise<any>;
  markNotif: (id: string) => Promise<any>;
  markAllRead: () => Promise<any>;
  addNotif: (msg: string, type?: string, link?: string) => Promise<any>;
  addReport: (report: Record<string, any>) => Promise<any>;
  approveReport: (id: string) => Promise<any>;
  requestRevisionReport?: (id: string, revisionNote: string) => Promise<any>;
  updateReport: (id: string, updates: Record<string, any>) => Promise<any>;
  deleteReport: (id: string) => Promise<any>;
  addDoc: (subjectId: string, doc: Record<string, any>) => Promise<any>;
  deleteDoc: (subjectId: string, docId: string) => Promise<any>;
  rateDoc: (subjectId: string, docId: string, rating: number) => Promise<any>;
  addContribution: (payload: { userId: string; points: number }) => Promise<any>;
  updateSemesterLabel: (semKey: string, label: string) => Promise<any>;
  restoreFromTrash: (id: string) => Promise<any>;
  permanentDeleteTrash: (id: string) => Promise<any>;
  emptyTrash: () => Promise<any>;
  getMemberById: (id?: string | null) => Member | undefined;
  isProfileComplete: (member?: Member | null) => boolean;
  exportMembersCSV: () => void;
  ensureAllGradesLoaded: () => void;
  [key: string]: any;
}
