import React, { createContext, useContext, useEffect, useCallback, useRef, useMemo, useState } from 'react';
import type { AppContextValue } from '../types';
import { subjectDatabase } from '../data';
import { auth, db } from '../firebase';
import { ref, get, set, update, onValue, runTransaction, query, orderByChild, equalTo } from 'firebase/database';
import { signOut, GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup, onAuthStateChanged } from 'firebase/auth';
import { store } from '../services/firebaseStore';
import { toArray, safeKey, personalNotifications } from '../services/dataStore.js';
import { showNotification, syncAllReminders } from '../services/notificationService';
import { safeExternalUrl, daysDiffLocal, localDateStr } from '../utils/stringUtils';
import { POINT_VALUES } from '../utils/gamificationConfig';
import {
  pickPublicMemberFields,
  pickPrivateMemberFields,
  stripImmutableSelfFields,
  mergeMemberSources,
  toIdList,
  clearLocalAiChatCaches,
} from '../utils/memberPrivacy';
import GlassDialog from '../components/ui/GlassDialog';

export const uid = () => crypto.randomUUID();
export const toArr = toArray;
const AppContext = createContext<AppContextValue | null>(null);
const EMPTY: Record<string, any> = {};
const initialData = () => ({ members: [] as any[], grades: {} as Record<string, any>, tasks: [] as any[], smeMap: {} as Record<string, any>, subjectTasks: {} as Record<string, any>, subjectComments: {} as Record<string, any>, calEvents: [] as any[], roadmap: [] as any[], votes: [] as any[], notifications: [] as any[], attendance: [] as any[], docs: {} as Record<string, any>, contributions: {} as Record<string, any>, auditLogs: [] as any[], semesterLabels: {} as Record<string, any>, vocab: {} as Record<string, any>, userVocab: {} as Record<string, any>, quizHistory: {} as Record<string, any>, trash: [] as any[], reports: [] as any[] });
const grouped = v => Object.fromEntries(Object.entries(v || {}).map(([key, items]) => [key, toArr(items)]));
const mergeDocsMaps = (pubMap, privMap) => {
  const keys = new Set([...Object.keys(pubMap || {}), ...Object.keys(privMap || {})]);
  const merged = {};
  for (const sid of keys) {
    const seen = new Map();
    for (const item of [...toArr(pubMap?.[sid]), ...toArr(privMap?.[sid])]) {
      if (item?.id) seen.set(item.id, item);
    }
    merged[sid] = [...seen.values()];
  }
  return merged;
};

const commonSubscriptions: Array<[string, string, ((v: any) => any)?]> = [
  ['2x18_sme', 'smeMap'],
  ['2x18_tasks', 'tasks', toArr],
  ['2x18_events', 'calEvents', toArr],
  ['2x18_roadmap', 'roadmap', v => toArr(v).map(y => ({ ...y, events: toArr(y.events) }))],
  ['2x18_votes', 'votes', v => toArr(v).map(vote => ({ ...vote, options: toArr(vote.options).map(o => ({ ...o, votes: toIdList(o.votes) })) }))],
  ['2x18_notifs', 'notifications', toArr],
  ['2x18_attendance', 'attendance', v => toArr(v).map(s => ({ ...s, present: toIdList(s.present) }))],
  ['2x18_contributions', 'contributions'],
  ['2x18_audit', 'auditLogs', toArr],
  ['2x18_subject_tasks', 'subjectTasks', grouped],
  ['2x18_subject_comments', 'subjectComments', grouped],
  ['2x18_semester_labels', 'semesterLabels'],
  ['2x18_vocab', 'vocab'],
];

const transformTrash = v => toArr(v).map(t => ({
  ...t,
  deletedAt: t.deletedAt || t.meta?.deletedAt,
  deletedBy: t.deletedBy || t.meta?.deletedBy,
  deletedByName: t.deletedByName || t.meta?.deletedByName,
}));

const payloadKey = (prefix, payload) => {
  try {
    return `${prefix}:${JSON.stringify(payload ?? '')}`;
  } catch {
    return `${prefix}:${uid()}`;
  }
};

export function AppProvider({ children }) {
  const [data, setData] = useState(initialData);
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoading, setLoading] = useState(true);
  const [dataErrors, setDataErrors] = useState({});
  const [dismissedErrors, setDismissedErrors] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [selectedProfileUser, setSelectedProfileUser] = useState(null);
  const [googleDialog, setGoogleDialog] = useState(null);
  const googleSession = useRef(null);
  const googleWaiters = useRef([]);
  const stateRef = useRef({ data, currentUser });
  stateRef.current = { data, currentUser };
  const toastTimers = useRef(new Map());
  const pendingWrites = useRef(new Map());
  const allGradesRequestedRef = useRef(false);
  const syncGradesTriggerRef = useRef<(() => void) | null>(null);
  const ensureAllGradesLoaded = useCallback(() => {
    if (allGradesRequestedRef.current) return;
    allGradesRequestedRef.current = true;
    syncGradesTriggerRef.current?.();
  }, []);
  const rmToast = useCallback(id => { clearTimeout(toastTimers.current.get(id)); toastTimers.current.delete(id); setToasts(items => items.filter(t => t.id !== id)); }, []);
  const toast = useCallback((msg, type = 'info', duration = 4500) => {
    const id = uid(); setToasts(items => [...items, { id, msg, type }]);
    toastTimers.current.set(id, setTimeout(() => rmToast(id), duration));
  }, [rmToast]);
  useEffect(() => () => { toastTimers.current.forEach(clearTimeout); googleWaiters.current.splice(0).forEach(resolve => resolve(null)); }, []);
  const finishGoogle = useCallback(token => { setGoogleDialog(null); googleWaiters.current.splice(0).forEach(resolve => resolve(token)); }, []);

  // Firebase is authoritative. Incoming snapshots must never trigger writes.
  useEffect(() => {
    let phase1Unsubs = [];
    let phase2Unsubs = [];
    let gradeUnsubs = new Map();
    let privDocUnsubs = new Map();
    let legacyMembersSubscribed = false;
    let generation = 0;

    const cleanupGrades = () => {
      gradeUnsubs.forEach(unsub => unsub());
      gradeUnsubs = new Map();
    };
    const cleanupPrivDocs = () => {
      privDocUnsubs.forEach(unsub => unsub());
      privDocUnsubs = new Map();
    };
    const cleanupPhase2 = () => {
      phase2Unsubs.forEach(unsub => unsub());
      phase2Unsubs = [];
      cleanupGrades();
      cleanupPrivDocs();
    };
    const cleanupAll = () => {
      cleanupPhase2();
      legacyMembersSubscribed = false;
      phase1Unsubs.forEach(unsub => unsub());
      phase1Unsubs = [];
    };

    const unsubAuth = onAuthStateChanged(auth, fbUser => {
      const version = ++generation;
      cleanupAll();
      setData(initialData());
      setDataErrors({});
      setCurrentUser(null);
      allGradesRequestedRef.current = false;
      syncGradesTriggerRef.current = null;
      googleSession.current = null;
      finishGoogle(null);
      try {
        localStorage.removeItem('2x18_current_user');
        localStorage.removeItem('2x18_google_token');
      } catch {
        /* Storage may be disabled by browser privacy settings. */
      }
      // SEC-10: Clear cached AI chat sessions on sign-out (and remove other users' caches on shared devices)
      clearLocalAiChatCaches(typeof localStorage !== 'undefined' ? localStorage : null, fbUser?.uid || null);

      if (!fbUser) {
        setLoading(false);
        return;
      }

      setLoading(true);
      const memberSources = { legacy: {}, pub: {}, priv: {}, selfLegacy: null, selfPriv: null };
      const docsSources = { pub: {}, priv: {} };
      const reportSources = { approved: {}, own: {} };
      let activeScopeKey = null;
      let latestSmeMap = {};
      let latestMembers = [];
      let selfMemberResolved = false;

      const clearError = key => setDataErrors(previous => {
        if (!previous[key]) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      });
      const setError = (key, message) => {
        setDismissedErrors(false);
        setDataErrors(previous => ({ ...previous, [key]: message }));
      };

      const syncGradeListeners = (scopeRole, resolvedMemberId) => {
        if (version !== generation) return;
        syncGradesTriggerRef.current = () => syncGradeListeners(scopeRole, resolvedMemberId);
        // LOG-20: Subscribe only to own grades initially; load other active members' grades lazily for Core when requested
        const desiredIds = scopeRole === 'core' && allGradesRequestedRef.current
          ? new Set(latestMembers.filter(m => m.status === 'active' && m.id).map(m => m.id))
          : new Set(resolvedMemberId ? [resolvedMemberId] : []);

        gradeUnsubs.forEach((unsub, id) => {
          if (!desiredIds.has(id)) {
            unsub();
            gradeUnsubs.delete(id);
          }
        });
        desiredIds.forEach(id => {
          if (!gradeUnsubs.has(id)) {
            gradeUnsubs.set(id, () => {});
            const unsub = onValue(ref(db, `${safeKey(id)}_grades`), snap => {
              if (version !== generation) return;
              clearError('grades');
              setData(previous => ({ ...previous, grades: { ...previous.grades, [id]: snap.val() || {} } }));
            }, error => {
              if (version === generation) setError('grades', error.message);
            });
            gradeUnsubs.set(id, unsub);
          }
        });
      };

      const syncMemberPrivDocListeners = (member) => {
        if (version !== generation || !member) return;
        const smeSubjects = new Set(
          Object.entries(latestSmeMap)
            .filter(([, owner]) => owner === member.id || owner === member.uid || owner === member.fullName)
            .map(([sid]) => sid)
        );
        privDocUnsubs.forEach((unsub, sid) => {
          if (!smeSubjects.has(sid)) {
            unsub();
            privDocUnsubs.delete(sid);
            delete docsSources.priv[sid];
          }
        });
        smeSubjects.forEach(sid => {
          if (!privDocUnsubs.has(sid)) {
            privDocUnsubs.set(sid, () => {});
            const unsub = onValue(ref(db, `2x18_docs_private/${safeKey(sid)}`), snap => {
              if (version !== generation) return;
              docsSources.priv[sid] = snap.val() || {};
              setData(previous => ({ ...previous, docs: mergeDocsMaps(docsSources.pub, docsSources.priv) }));
            }, () => { /* Non-SME subjects are restricted by rules. */ });
            privDocUnsubs.set(sid, unsub);
          }
        });
      };

      const ensureLegacyMembersListener = () => {
        if (legacyMembersSubscribed) return;
        legacyMembersSubscribed = true;
        const unsub = onValue(ref(db, '2x18_members'), collSnap => {
          if (version !== generation) return;
          memberSources.legacy = collSnap.val() || {};
          selfMemberResolved = true;
          reconcileMembers();
        }, error => {
          if (version !== generation) return;
          selfMemberResolved = true;
          if (activeScopeKey?.startsWith('core:')) setError('members', error.message);
          reconcileMembers();
        });
        phase1Unsubs.push(unsub);
      };

      const startPhase2 = (member) => {
        const isCoreRole = ['core', 'super_admin'].includes(member.role);
        const scopeRole = isCoreRole ? 'core' : 'member';
        const resolvedMemberId = member.id || fbUser.uid;
        const nextScopeKey = `${scopeRole}:${resolvedMemberId}`;
        if (activeScopeKey === nextScopeKey) {
          syncGradeListeners(scopeRole, resolvedMemberId);
          if (!isCoreRole) syncMemberPrivDocListeners(member);
          return;
        }

        cleanupPhase2();
        activeScopeKey = nextScopeKey;
        docsSources.pub = {};
        docsSources.priv = {};
        reportSources.approved = {};
        reportSources.own = {};

        const pending = new Set(commonSubscriptions.map(([path]) => path));
        pending.add('2x18_docs');
        pending.add('2x18_reports');
        const ready = key => {
          pending.delete(key);
          if (!pending.size && version === generation) setLoading(false);
        };

        // 1. Common active-member collections
        for (const [path, key, transform] of commonSubscriptions) {
          phase2Unsubs.push(onValue(ref(db, path), snapshot => {
            if (version !== generation) return;
            const value = transform ? transform(snapshot.val()) : snapshot.val() || {};
            if (key === 'smeMap') {
              latestSmeMap = value || {};
              if (!isCoreRole) syncMemberPrivDocListeners(member);
            }
            setData(previous => ({ ...previous, [key]: value }));
            clearError(key);
            ready(path);
          }, error => {
            if (version !== generation) return;
            setError(key, error.message);
            ready(path);
          }));
        }

        // 2. Public subject docs
        phase2Unsubs.push(onValue(ref(db, '2x18_docs'), snapshot => {
          if (version !== generation) return;
          docsSources.pub = snapshot.val() || {};
          setData(previous => ({ ...previous, docs: mergeDocsMaps(docsSources.pub, docsSources.priv) }));
          clearError('docs');
          ready('2x18_docs');
        }, error => {
          if (version !== generation) return;
          setError('docs', error.message);
          ready('2x18_docs');
        }));

        // 3. Role-scoped collections
        if (isCoreRole) {
          // Core / Super Admin: full member legacy + private PII, trash, all reports, all private docs, all vocab/quiz progress
          ensureLegacyMembersListener();

          phase2Unsubs.push(onValue(ref(db, '2x18_members_private'), snapshot => {
            if (version !== generation) return;
            memberSources.priv = snapshot.val() || {};
            reconcileMembers();
          }, () => { /* Optional before migration */ }));

          phase2Unsubs.push(onValue(ref(db, '2x18_trash'), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, trash: transformTrash(snapshot.val()) }));
            clearError('trash');
          }, error => {
            if (version === generation) setError('trash', error.message);
          }));

          phase2Unsubs.push(onValue(ref(db, '2x18_reports'), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, reports: toArr(snapshot.val()) }));
            clearError('reports');
            ready('2x18_reports');
          }, error => {
            if (version !== generation) return;
            setError('reports', error.message);
            ready('2x18_reports');
          }));

          phase2Unsubs.push(onValue(ref(db, '2x18_docs_private'), snapshot => {
            if (version !== generation) return;
            docsSources.priv = snapshot.val() || {};
            setData(previous => ({ ...previous, docs: mergeDocsMaps(docsSources.pub, docsSources.priv) }));
          }, () => { /* Empty or unmigrated */ }));

          phase2Unsubs.push(onValue(ref(db, '2x18_user_vocab'), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, userVocab: snapshot.val() || {} }));
            clearError('userVocab');
          }, error => {
            if (version === generation) setError('userVocab', error.message);
          }));

          phase2Unsubs.push(onValue(ref(db, '2x18_quiz_history'), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, quizHistory: grouped(snapshot.val()) }));
            clearError('quizHistory');
          }, error => {
            if (version === generation) setError('quizHistory', error.message);
          }));
        } else {
          // Regular member: NEVER subscribe to 2x18_trash, full 2x18_members_private, or other users' grades/vocab/quiz
          setData(previous => ({ ...previous, trash: [] }));
          clearError('trash');

          const publishMemberReports = () => {
            const byId = new Map();
            for (const item of [...toArr(reportSources.approved), ...toArr(reportSources.own)]) {
              if (item?.id) byId.set(item.id, item);
            }
            setData(previous => ({ ...previous, reports: [...byId.values()] }));
          };

          const canQuery = typeof query === 'function' && typeof orderByChild === 'function' && typeof equalTo === 'function';
          if (canQuery) {
            const approvedQ = query(ref(db, '2x18_reports'), orderByChild('status'), equalTo('approved'));
            const ownQ = query(ref(db, '2x18_reports'), orderByChild('authorId'), equalTo(fbUser.uid));
            phase2Unsubs.push(onValue(approvedQ, snapshot => {
              if (version !== generation) return;
              reportSources.approved = snapshot.val() || {};
              publishMemberReports();
              clearError('reports');
              ready('2x18_reports');
            }, error => {
              if (version !== generation) return;
              setError('reports', error.message);
              ready('2x18_reports');
            }));
            phase2Unsubs.push(onValue(ownQ, snapshot => {
              if (version !== generation) return;
              reportSources.own = snapshot.val() || {};
              publishMemberReports();
            }, () => { /* Own pending reports optional */ }));
          } else {
            phase2Unsubs.push(onValue(ref(db, '2x18_reports'), snapshot => {
              if (version !== generation) return;
              const filtered = toArr(snapshot.val()).filter(r => r.status === 'approved' || r.authorId === fbUser.uid || r.authorId === resolvedMemberId);
              setData(previous => ({ ...previous, reports: filtered }));
              clearError('reports');
              ready('2x18_reports');
            }, error => {
              if (version !== generation) return;
              setError('reports', error.message);
              ready('2x18_reports');
            }));
          }

          phase2Unsubs.push(onValue(ref(db, `2x18_user_vocab/${safeKey(resolvedMemberId)}`), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, userVocab: { [resolvedMemberId]: snapshot.val() || {} } }));
            clearError('userVocab');
          }, error => {
            if (version === generation) setError('userVocab', error.message);
          }));

          phase2Unsubs.push(onValue(ref(db, `2x18_quiz_history/${safeKey(resolvedMemberId)}`), snapshot => {
            if (version !== generation) return;
            setData(previous => ({ ...previous, quizHistory: { [resolvedMemberId]: toArr(snapshot.val()) } }));
            clearError('quizHistory');
          }, error => {
            if (version === generation) setError('quizHistory', error.message);
          }));

          syncMemberPrivDocListeners(member);
        }

        syncGradeListeners(scopeRole, resolvedMemberId);
      };

      const reconcileMembers = () => {
        if (version !== generation) return;
        const combinedLegacy = {
          ...(memberSources.legacy || {}),
          ...(memberSources.selfLegacy ? { [memberSources.selfLegacy.id || fbUser.uid]: memberSources.selfLegacy } : {}),
        };
        const combinedPriv = {
          ...(memberSources.priv || {}),
          ...(memberSources.selfPriv ? { [fbUser.uid]: memberSources.selfPriv } : {}),
        };
        const merged = mergeMemberSources(combinedLegacy, memberSources.pub, combinedPriv);
        latestMembers = merged;
        setData(previous => ({ ...previous, members: merged }));
        clearError('members');

        const email = (fbUser.email || '').toLowerCase();
        const found = merged.find(m => m.uid === fbUser.uid || m.id === fbUser.uid)
          || (email ? merged.find(m => (m.email || '').toLowerCase() === email || (m.mailSchool || '').toLowerCase() === email) : null);

        if (found?.status === 'active') {
          const activeUser = { ...found, uid: fbUser.uid };
          setCurrentUser(activeUser);
          startPhase2(activeUser);
        } else {
          setCurrentUser(null);
          if (activeScopeKey !== null) {
            cleanupPhase2();
            activeScopeKey = null;
          }
          if (selfMemberResolved) setLoading(false);
        }
      };

      // Phase 1: listen to own authoritative member node, own private PII node, and public member cards
      phase1Unsubs.push(onValue(ref(db, `2x18_members/${safeKey(fbUser.uid)}`), snapshot => {
        if (version !== generation) return;
        const val = snapshot.val();
        memberSources.selfLegacy = val && typeof val === 'object' ? val : null;
        if (!val) {
          // Legacy numeric-key fallback (e.g. unmigrated records or Core mock DB)
          ensureLegacyMembersListener();
        } else {
          selfMemberResolved = true;
          reconcileMembers();
        }
      }, () => {
        if (version !== generation) return;
        selfMemberResolved = true;
        reconcileMembers();
      }));

      phase1Unsubs.push(onValue(ref(db, `2x18_members_private/${safeKey(fbUser.uid)}`), snapshot => {
        if (version !== generation) return;
        memberSources.selfPriv = snapshot.val() && typeof snapshot.val() === 'object' ? snapshot.val() : null;
        reconcileMembers();
      }, () => { /* Optional before migration */ }));

      phase1Unsubs.push(onValue(ref(db, '2x18_members_public'), snapshot => {
        if (version !== generation) return;
        memberSources.pub = snapshot.val() || {};
        reconcileMembers();
      }, () => { /* Ignored until user is active */ }));
    });

    return () => { generation++; cleanupAll(); unsubAuth(); };
  }, [finishGoogle]);

  const actor = () => {
    const member = stateRef.current.currentUser;
    if (!auth.currentUser || member?.status !== 'active') throw new Error('Vui lòng đăng nhập bằng tài khoản đã được duyệt.');
    return member;
  };
  const core = () => { const member = actor(); if (!['core', 'super_admin'].includes(member.role)) throw new Error('Chỉ Core Team được thực hiện thao tác này.'); return member; };
  // Failed writes keep form data available for retry; repeated clicks share one request.
  const perform = useCallback((key, operation, success = '') => {
    if (pendingWrites.current.has(key)) return pendingWrites.current.get(key);
    const request = Promise.resolve().then(() => { actor(); return operation(); })
      .then(result => { if (success) toast(success, 'success'); return result ?? true; })
      .catch(error => { toast(error.message || 'Không thể lưu dữ liệu. Vui lòng thử lại.', 'error'); return false; })
      .finally(() => pendingWrites.current.delete(key));
    pendingWrites.current.set(key, request); return request;
  }, [toast]);
  const audit = (action, target = '', detail = '') => store.add('2x18_audit', { id: uid(), action, target, detail, time: new Date().toISOString(), actorId: actor().id });
  const notify = (msg, type = 'system', link = '') => store.add('2x18_notifs', { id: uid(), msg, type, link, time: new Date().toISOString(), senderId: actor().id });
  const secondary = async operation => { try { await operation(); } catch { toast('Dữ liệu đã lưu; chưa thể cập nhật thông báo/điểm hoạt động.', 'info'); } };
  const points = async (userId, amount) => {
    if (!userId) return;
    try {
      await runTransaction(ref(db, `2x18_contributions/${safeKey(userId)}`), value => Math.max(0, (Number(value) || 0) + amount), { applyLocally: false });
    } catch (error) {
      const role = stateRef.current.currentUser?.role;
      // SEC-02: 2x18_contributions is locked to Core/Super Admin at RTDB rules; avoid noisy error toasts for regular members.
      if (!['core', 'super_admin'].includes(role) && String(error?.code || error?.message || '').toUpperCase().includes('PERMISSION')) {
        return;
      }
      throw error;
    }
  };
  const patch = (collection, id, fields, field = 'id') => store.change(collection, id, item => ({ ...item, ...fields, [field]: item[field] }), field);
  const trash = (collection, id, type, meta = {}, field = 'id') => store.moveToTrash(collection, id, type, meta, actor(), field);
  const roadmapPath = async year => (await store.locate('2x18_roadmap', year, 'year')).path;

  const syncMemberSplit = async (memberId, mergedRecord, privateUid = memberId) => {
    const publicRecord = pickPublicMemberFields({ ...mergedRecord, id: mergedRecord.id || memberId });
    const privateRecord = pickPrivateMemberFields(mergedRecord);
    const updates = {};
    if (Object.keys(publicRecord).length && publicRecord.role && publicRecord.status) {
      updates[`2x18_members_public/${safeKey(memberId)}`] = publicRecord;
    }
    if (Object.keys(privateRecord).length) {
      const existingPriv = (await get(ref(db, `2x18_members_private/${safeKey(privateUid)}`))).val() || {};
      updates[`2x18_members_private/${safeKey(privateUid)}`] = { ...existingPriv, ...privateRecord };
    }
    if (Object.keys(updates).length) {
      await update(ref(db), updates);
    }
  };

  const requireGoogleAuth = useCallback((force = false) => {
    const cached = googleSession.current;
    if (!force && cached?.uid === auth.currentUser?.uid && cached.expiresAt > Date.now()) return Promise.resolve(cached.token);
    googleSession.current = null;
    setGoogleDialog(previous => previous || { busy: false, error: '' });
    return new Promise(resolve => googleWaiters.current.push(resolve));
  }, []);
  const grantGoogle = async () => {
    if (googleDialog?.busy) return;
    if (!auth.currentUser) { finishGoogle(null); toast('Vui lòng đăng nhập lại.', 'error'); return; }
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/calendar.events'); provider.addScope('https://www.googleapis.com/auth/drive.file');
    provider.setCustomParameters({ prompt: 'consent', login_hint: auth.currentUser.email || '' });
    setGoogleDialog({ busy: true, error: '' });
    try {
      // Called by the dialog button: a fresh gesture even after an expired-token response.
      const credential = await reauthenticateWithPopup(auth.currentUser, provider);
      const token = GoogleAuthProvider.credentialFromResult(credential)?.accessToken;
      if (!token) throw new Error('Google chưa cấp quyền truy cập.');
      googleSession.current = { token, uid: credential.user.uid, expiresAt: Date.now() + 50 * 60 * 1000 };
      finishGoogle(token);
    } catch (error) {
      const message = error.code === 'auth/popup-blocked' ? 'Trình duyệt chặn cửa sổ Google. Cho phép cửa sổ bật lên rồi bấm thử lại.'
        : error.code === 'auth/user-mismatch' ? 'Vui lòng chọn đúng tài khoản Google đang đăng nhập.' : 'Chưa cấp được quyền Google. Bạn có thể thử lại hoặc hủy.';
      setGoogleDialog({ busy: false, error: message });
    }
  };
  const findMemberForAuth = async (user) => {
    const direct = (await get(ref(db, `2x18_members/${safeKey(user.uid)}`))).val();
    const directPrivSnap = await get(ref(db, `2x18_members_private/${safeKey(user.uid)}`)).catch(() => null);
    const directPriv = directPrivSnap?.val?.() ?? null;
    if (direct) return { ...direct, ...(directPriv && typeof directPriv === 'object' ? directPriv : {}) };
    try {
      const email = (user.email || '').toLowerCase();
      return toArr((await get(ref(db, '2x18_members'))).val()).find(
        m => m.uid === user.uid || m.id === user.uid ||
          (user.emailVerified && email && ((m.email || '').toLowerCase() === email || (m.mailSchool || '').toLowerCase() === email))
      ) || null;
    } catch {
      return null;
    }
  };
  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const { user } = await signInWithPopup(auth, provider);
      const member = await findMemberForAuth(user);
      const safePhoto = safeExternalUrl(user.photoURL) || '';
      if (!member) {
        const registeredAt = new Date().toISOString();
        const publicFresh = {
          id: user.uid,
          uid: user.uid,
          fullName: user.displayName || 'Thành viên',
          avatarUrl: safePhoto,
          avatar: 'TV',
          role: 'member',
          status: 'pending',
          mssv: '',
          gender: '',
          registeredAt,
        };
        const privateFresh = {
          email: user.email || '',
          mailSchool: user.email || '',
          phone: '',
          registeredAt,
        };
        await store.add('2x18_members', publicFresh);
        await update(ref(db), {
          [`2x18_members_public/${safeKey(user.uid)}`]: publicFresh,
          [`2x18_members_private/${safeKey(user.uid)}`]: privateFresh,
        });
        await signOut(auth);
        return { status: 'pending', name: publicFresh.fullName, email: privateFresh.email };
      }
      if (member.status !== 'active') {
        await signOut(auth);
        return { status: member.status || 'pending', name: member.fullName, email: member.email || user.email || '' };
      }
      const nextAvatar = safePhoto || safeExternalUrl(member.avatarUrl) || '';
      const { after }: any = await patch('2x18_members', member.id, { uid: user.uid, avatarUrl: nextAvatar });
      try {
        await syncMemberSplit(member.id, { ...member, ...(after || {}), uid: user.uid, avatarUrl: nextAvatar }, user.uid);
      } catch {
        /* Best-effort normalization into split nodes */
      }
      setCurrentUser({ ...member, ...(after || {}), uid: user.uid });
      return { status: 'ok' };
    } catch (error) {
      toast(error.code === 'auth/popup-blocked' ? 'Hãy cho phép cửa sổ bật lên để đăng nhập Google.' : error.message, 'error');
      throw error;
    }
  };
  const logout = async () => {
    clearLocalAiChatCaches(typeof localStorage !== 'undefined' ? localStorage : null);
    try {
      localStorage.removeItem('2x18_current_user');
      localStorage.removeItem('2x18_google_token');
    } catch { /* Ignore */ }
    await signOut(auth);
  };
  const pushNotif = (msg, type = 'system', link = '') => perform(`notify:${msg}`, () => notify(msg, type, link));
  const updateProfile = fields => perform('profile', async () => {
    const me = actor();
    const cleaned = stripImmutableSelfFields(fields);
    if ('avatarUrl' in cleaned) {
      cleaned.avatarUrl = cleaned.avatarUrl ? (safeExternalUrl(cleaned.avatarUrl) || '') : '';
    }
    const pubPatch = pickPublicMemberFields(cleaned);
    const privPatch = pickPrivateMemberFields(cleaned);
    const targetUid = auth.currentUser?.uid || me.uid || me.id;
    let updatedBase = { ...me, ...pubPatch };
    if (Object.keys(pubPatch).length) {
      const { after }: any = await patch('2x18_members', me.id, pubPatch);
      updatedBase = { ...updatedBase, ...(after || {}) };
    }
    const splitUpdates = {};
    const nextPublic = pickPublicMemberFields({ ...updatedBase, id: me.id, uid: targetUid, role: me.role, status: me.status });
    splitUpdates[`2x18_members_public/${safeKey(me.id)}`] = nextPublic;
    if (Object.keys(privPatch).length) {
      const existingPriv = (await get(ref(db, `2x18_members_private/${safeKey(targetUid)}`))).val() || {};
      const safeExistingPriv = existingPriv && typeof existingPriv === 'object' ? existingPriv : {};
      splitUpdates[`2x18_members_private/${safeKey(targetUid)}`] = {
        ...safeExistingPriv,
        ...privPatch,
        ...(me.email ? { email: me.email } : {}),
        ...(me.registeredAt ? { registeredAt: me.registeredAt } : {}),
      };
    }
    await update(ref(db), splitUpdates);
  }, 'Đã lưu hồ sơ!');
  const updateMemberProfile = (id, fields) => perform(`member:${id}`, async () => {
    core();
    const { role: _role, status: _status, id: _id, uid: _uid, ...profile } = fields;
    if ('avatarUrl' in profile) {
      profile.avatarUrl = profile.avatarUrl ? (safeExternalUrl(profile.avatarUrl) || '') : '';
    }
    const pubPatch = pickPublicMemberFields(profile);
    const privPatch = pickPrivateMemberFields(profile);
    const { after }: any = await patch('2x18_members', id, pubPatch);
    const targetUid = after?.uid || id;
    await syncMemberSplit(id, { ...(after || {}), ...privPatch }, targetUid);
    return after;
  }, 'Đã cập nhật hồ sơ thành viên!');
  const approveUser = id => perform(`member:${id}`, async () => {
    core();
    const { after }: any = await patch('2x18_members', id, { status: 'active' });
    await syncMemberSplit(id, after, after?.uid || id);
    await secondary(() => notify('Đã duyệt thành viên mới vào nhóm!', 'member', '/profile'));
  }, 'Đã duyệt thành viên!');
  const rejectUser = id => perform(`member:${id}`, async () => {
    core();
    const { after }: any = await store.change('2x18_members', id, member => {
      if (member.status !== 'pending') throw new Error('Chỉ có thể từ chối đơn đăng ký đang ở trạng thái chờ duyệt.');
      return { ...member, status: 'rejected' };
    });
    await syncMemberSplit(id, after, after?.uid || id);
  }, 'Đã từ chối đơn đăng ký.');
  const kickMember = id => perform(`member:${id}`, async () => {
    const me = core();
    if (id === me.id) throw new Error('Không thể tự vô hiệu hóa tài khoản.');
    const { after }: any = await store.change('2x18_members', id, member => {
      if (member.role === 'super_admin') throw new Error('Không thể vô hiệu hóa tài khoản Super Admin.');
      if (member.role === 'core' && me.role !== 'super_admin') throw new Error('Chỉ Super Admin mới có thể vô hiệu hóa tài khoản Core Team.');
      return { ...member, status: 'disabled' };
    });
    await syncMemberSplit(id, after, after?.uid || id);
  }, 'Đã vô hiệu hóa thành viên; hồ sơ và bảng điểm được giữ lại.');
  const updateRole = ({ memberId, role }) => perform(`role:${memberId}`, async () => {
    if (actor().role !== 'super_admin' || !['core', 'member'].includes(role)) throw new Error('Không có quyền đổi vai trò này.');
    const { after }: any = await store.change('2x18_members', memberId, member => {
      if (member.role === 'super_admin') throw new Error('Không thể hạ quyền Super Admin.');
      return { ...member, role };
    });
    await syncMemberSplit(memberId, after, after?.uid || memberId);
    return after;
  }, 'Đã cập nhật vai trò thành viên!');
  const syncGrades = (userId, gradesData) => perform(`grades:${userId}`, () => {
    if (userId !== actor().id) core();
    const updates = Object.fromEntries(Object.entries(gradesData).flatMap(([subject, fields]) =>
      Object.entries(fields).map(([field, value]) => [`${safeKey(subject)}/${safeKey(field)}`, value])));
    return update(ref(db, `${safeKey(userId)}_grades`), updates);
  }, 'Đã lưu bảng điểm!');
  const updateGrade = (userId, subjectId, field, value) => perform(`grade:${userId}:${subjectId}:${field}`, () => {
    if (userId !== actor().id) core();
    return set(ref(db, `${safeKey(userId)}_grades/${safeKey(subjectId)}/${safeKey(field)}`), value);
  });
  const addTask = task => perform(payloadKey('addTask', task), async () => {
    const me = actor();
    const record = { ...task, id: uid(), userId: task.userId || me.id, createdBy: me.id, done: false };
    await store.add('2x18_tasks', record);
    await secondary(() => notify(`📋 Task mới: ${task.task}`, 'task', '/tasks'));
    return record;
  }, 'Đã thêm task!');
  const editTask = (taskOrId, patchFields = undefined) => {
    const id = typeof taskOrId === 'string' ? taskOrId : taskOrId?.id;
    const fields = typeof taskOrId === 'string' ? (patchFields || {}) : (taskOrId || {});
    return perform(`task:${id}`, () => patch('2x18_tasks', id, { ...fields, id }), 'Đã cập nhật task!');
  };
  const deleteTask = id => perform(`task:${id}`, () => trash('2x18_tasks', id, 'task'), 'Đã chuyển vào thùng rác.');
  const toggleTask = id => perform(`task:${id}`, async () => {
    const me = actor();
    const { path, data: before } = await store.locate('2x18_tasks', id);
    const nextDone = !before.done;
    const isLate = Boolean(before.deadline) && daysDiffLocal(before.deadline) < 0;
    const rewardDelta = nextDone
      ? (isLate ? POINT_VALUES.TASK_LATE : POINT_VALUES.TASK_ON_TIME)
      : (typeof before.rewardDelta === 'number' ? -before.rewardDelta : -POINT_VALUES.TASK_ON_TIME);
    const targetUserId = nextDone ? (before.userId || me.id) : (before.rewardedBy || before.completedBy || before.userId || me.id);
    const nextTask = {
      ...before,
      done: nextDone,
      completedBy: nextDone ? me.id : null,
      rewardDelta: nextDone ? rewardDelta : null,
      rewardedBy: nextDone ? targetUserId : null,
    };

    // LOG-07: Atomic multi-path update for task + points when actor has Core write access on 2x18_contributions
    if (['core', 'super_admin'].includes(me.role) && targetUserId) {
      const currentPts = Number((await get(ref(db, `2x18_contributions/${safeKey(targetUserId)}`))).val()) || 0;
      const nextPts = Math.max(0, currentPts + rewardDelta);
      await update(ref(db), {
        [path]: nextTask,
        [`2x18_contributions/${safeKey(targetUserId)}`]: nextPts,
      });
    } else {
      await set(ref(db, path), nextTask);
    }
  });
  const addSubjectTask = (sid, task) => perform(`addChecklist:${sid}`, () => store.add(`2x18_subject_tasks/${safeKey(sid)}`, { ...task, id: uid(), doneBy: {} }), 'Đã thêm mục!');
  const editSubjectTask = (sid, task) => perform(`checklist:${sid}:${task.id}`, () => patch(`2x18_subject_tasks/${safeKey(sid)}`, task.id, task));
  const deleteSubjectTask = (sid, id) => perform(`checklist:${sid}:${id}`, () => trash(`2x18_subject_tasks/${safeKey(sid)}`, id, 'subjectTask', { subjectId: sid }), 'Đã chuyển vào thùng rác.');
  const tickSubjectTask = (sid, id, userId, done) => perform(`checklist:${sid}:${id}:${userId}`, async () => {
    if (userId !== actor().id) core();
    const { path } = await store.locate(`2x18_subject_tasks/${safeKey(sid)}`, id);
    await set(ref(db, `${path}/doneBy/${safeKey(userId)}`), Boolean(done));
  });
  const addSubjectComment = (sid, text) => perform(`comment:${sid}`, () => store.add(`2x18_subject_comments/${safeKey(sid)}`, { id: uid(), authorId: actor().id, user: actor().fullName, text, time: new Date().toLocaleTimeString('vi'), date: new Date().toLocaleDateString('vi-VN') }));
  const setSme = ({ subjectId, userId }) => perform(`sme:${subjectId}`, () => { core(); return set(ref(db, `2x18_sme/${safeKey(subjectId)}`), userId); }, 'Đã cập nhật SME!');
  const addEvent = event => perform(payloadKey('addEvent', event), () => store.add('2x18_events', { ...event, id: uid(), createdBy: actor().id }));
  const editEvent = event => perform(`event:${event.id}`, () => patch('2x18_events', event.id, event));
  const deleteEvent = id => perform(`event:${id}`, () => trash('2x18_events', id, 'event'), 'Đã chuyển vào thùng rác.');
  const updateRoadmap = ({ year, eventId, field, value }) => perform(`roadmap:${year}:${eventId}`, async () => { core(); return patch(`${await roadmapPath(year)}/events`, eventId, { [safeKey(field)]: value }); });
  const addRoadmapEvent = ({ year, event }) => perform(`addRoadmap:${year}`, async () => { core(); return store.add(`${await roadmapPath(year)}/events`, { ...event, id: uid() }); });
  const delRoadmapEvent = ({ year, eventId }) => perform(`roadmap:${year}:${eventId}`, async () => { core(); return trash(`${await roadmapPath(year)}/events`, eventId, 'roadmapEvent', { year }); }, 'Đã chuyển vào thùng rác.');
  const addRoadmapYear = year => perform(`year:${year}`, async () => {
    core();
    const existing = toArr((await get(ref(db, '2x18_roadmap'))).val()).some(item => String(item.year) === String(year));
    if (existing) throw new Error('Năm học này đã tồn tại.');
    return store.add('2x18_roadmap', { year, events: {} }, 'year');
  });
  const deleteRoadmapYear = year => perform(`year:${year}`, () => { core(); return trash('2x18_roadmap', year, 'roadmapYear', {}, 'year'); }, 'Đã chuyển cả năm và các sự kiện vào thùng rác.');
  const addVote = vote => perform(payloadKey('addVote', vote), async () => {
    core();
    const normalizedOptions = Object.fromEntries(
      toArr(vote.options).map(opt => {
        const optId = opt.id || uid();
        return [safeKey(optId), { ...opt, id: optId, votes: {} }];
      })
    );
    await store.add('2x18_votes', { ...vote, id: uid(), options: normalizedOptions });
    await secondary(() => notify(`🗳️ Bình chọn mới: ${vote.title}`, 'vote', '/voting'));
  });
  const castVote = ({ voteId, optionId, userId, multiSelect }) => perform(`vote:${voteId}`, async () => {
    if (userId !== actor().id) throw new Error('Không thể bình chọn thay người khác.');
    const { path, data: vote } = await store.locate('2x18_votes', voteId);
    if (vote.closed) throw new Error('Bình chọn đã đóng.');
    if (vote.deadline && new Date(vote.deadline).getTime() <= Date.now()) throw new Error('Bình chọn đã hết hạn.');
    const optionEntries = Object.entries(vote.options || {}) as Array<[string, any]>;
    const participatedBefore = optionEntries.some(([, opt]) => toIdList(opt?.votes).includes(userId));
    const updates = {};
    let participatedAfter = false;
    for (const [optKey, opt] of optionEntries) {
      if (!opt) continue;
      const voters = toIdList(opt.votes);
      const isChosen = opt.id === optionId;
      const currentlyVoted = voters.includes(userId);
      const shouldVote = !multiSelect ? isChosen : (isChosen ? !currentlyVoted : currentlyVoted);
      if (shouldVote) participatedAfter = true;
      if (shouldVote !== currentlyVoted) {
        updates[`${path}/options/${safeKey(optKey)}/votes/${safeKey(userId)}`] = shouldVote ? true : null;
      }
    }
    if (Object.keys(updates).length) await update(ref(db), updates);
    if (participatedBefore !== participatedAfter) await secondary(() => points(userId, participatedAfter ? 200 : -200));
  }, 'Đã ghi nhận bình chọn!');
  const closeVote = id => perform(`vote:${id}`, () => { core(); return patch('2x18_votes', id, { closed: true }); });
  const addVoteOption = ({ voteId, text }) => perform(`vote:${voteId}`, async () => {
    const { path, data: vote } = await store.locate('2x18_votes', voteId);
    if (vote.closed) throw new Error('Bình chọn đã đóng.');
    if (vote.deadline && new Date(vote.deadline).getTime() <= Date.now()) throw new Error('Bình chọn đã hết hạn.');
    return store.add(`${path}/options`, { id: uid(), text, votes: {}, createdBy: actor().id });
  });
  const deleteVote = id => perform(`vote:${id}`, () => { core(); return trash('2x18_votes', id, 'vote'); }, 'Đã chuyển bình chọn vào thùng rác.');
  const notifications = useMemo(() => personalNotifications(data.notifications, currentUser?.id), [data.notifications, currentUser?.id]);
  const markNotif = id => perform(`notif:${id}`, async () => {
    const { path } = await store.locate('2x18_notifs', id);
    await set(ref(db, `${path}/readBy/${safeKey(actor().id)}`), true);
  });
  const markAllRead = () => perform('readAll', async () => {
    const updates = {};
    const selected = new Set(notifications.filter(n => !n.read).map(n => n.id));
    const snapshot = (await get(ref(db, '2x18_notifs'))).val() || {};
    for (const [key, item] of Object.entries(snapshot) as Array<[string, any]>) {
      if (item && selected.has(item.id)) updates[`2x18_notifs/${safeKey(key)}/readBy/${safeKey(actor().id)}`] = true;
    }
    if (Object.keys(updates).length) await update(ref(db), updates);
  });
  const knownNotifications = useRef(null);
  const currentUserId = currentUser?.id;
  useEffect(() => {
    if (!currentUserId || isLoading) { knownNotifications.current = null; return; }
    const ids = new Set(notifications.map(n => n.id));
    if (knownNotifications.current) notifications.forEach(n => {
      if (!knownNotifications.current.has(n.id) && n.senderId !== currentUserId && !n.read) void showNotification('2X18 — Thông báo mới', n.msg, { tag: n.id, data: { url: n.link || '/' } });
    }); knownNotifications.current = ids;
  }, [notifications, currentUserId, isLoading]);
  useEffect(() => {
    const meetings = data.attendance.map(session => ({ ...session, id: `attendance-${session.sessionId}`, title: session.sessionTitle }));
    syncAllReminders(currentUserId ? [...data.calEvents, ...meetings] : []);
    return () => syncAllReminders([]);
  }, [data.calEvents, data.attendance, currentUserId]);
  const addAttendanceSession = session => perform(payloadKey('addAttendance', session), async () => {
    core();
    await store.add('2x18_attendance', { ...session, sessionId: uid(), present: {}, total: stateRef.current.data.members.filter(m => m.status === 'active').length }, 'sessionId');
    await secondary(() => notify(`📅 Buổi họp mới: ${session.sessionTitle}`, 'calendar', '/attendance'));
  }, 'Đã tạo buổi điểm danh!');
  const checkAttendance = ({ sessionId, userId, checked }) => perform(`attendance:${sessionId}:${userId}`, async () => {
    const me = actor();
    const isAdmin = ['core', 'super_admin'].includes(me.role);
    if (userId !== me.id) core();
    const { path, data: session } = await store.locate('2x18_attendance', sessionId, 'sessionId');
    if (!isAdmin && session.date && session.date !== localDateStr()) {
      throw new Error('Chỉ có thể điểm danh vào đúng ngày diễn ra buổi họp.');
    }
    const wasPresent = toIdList(session.present).includes(userId);
    await set(ref(db, `${path}/present/${safeKey(userId)}`), checked ? true : null);
    if (wasPresent !== Boolean(checked)) await secondary(() => points(userId, checked ? 500 : -500));
  });
  const deleteAttendanceSession = id => perform(`attendance:${id}`, () => { core(); return trash('2x18_attendance', id, 'attendanceSession', {}, 'sessionId'); }, 'Đã chuyển buổi họp vào thùng rác.');
  const editAttendanceSession = session => perform(`attendance:${session.sessionId}`, () => { core(); return patch('2x18_attendance', session.sessionId, session, 'sessionId'); }, 'Đã cập nhật buổi họp!');
  const addReport = report => perform(payloadKey('addReport', report), async () => {
    const me = actor();
    const autoApprove = ['core', 'super_admin'].includes(me.role);
    const record = {
      ...report,
      id: uid(),
      authorId: me.id,
      status: autoApprove ? 'approved' : 'pending',
      rewarded: autoApprove,
      createdAt: new Date().toISOString(),
    };
    await store.add('2x18_reports', record);
    await secondary(async () => {
      // LOG-06: Only award report points when approved (prevents pending->delete farming)
      if (autoApprove) await points(me.id, POINT_VALUES.REPORT_APPROVED);
      await audit('Đăng báo cáo', record.title);
      await notify(`📄 Báo cáo mới: ${record.title}`, 'report', '/reports');
    });
    return record;
  }, 'Đã lưu báo cáo!');
  const approveReport = id => perform(`report:${id}`, async () => {
    core();
    const { before, after }: any = await store.change('2x18_reports', id, report => ({
      ...report,
      status: 'approved',
      rewarded: true,
    }));
    if (!before?.rewarded && after?.authorId) {
      await secondary(() => points(after.authorId, POINT_VALUES.REPORT_APPROVED));
    }
  }, 'Đã phê duyệt tài liệu!');
  const reportPermission = (report, deleting = false) => { const user = actor(); if (!['core', 'super_admin'].includes(user.role) && (report.authorId !== user.id || (deleting && report.status !== 'pending'))) throw new Error('Bạn không có quyền sửa/xóa báo cáo này.'); };
  const updateReport = (id, fields) => perform(`report:${id}`, () => store.change('2x18_reports', id, report => { reportPermission(report); const { id: _id, authorId: _authorId, status: _status, rewarded: _rewarded, ...editable } = fields; return { ...report, ...editable, updatedAt: new Date().toISOString() }; }), 'Đã cập nhật báo cáo!');
  const deleteReport = id => perform(`report:${id}`, async () => {
    const { data: report } = await store.locate('2x18_reports', id);
    reportPermission(report, true);
    await trash('2x18_reports', id, 'report');
    // LOG-06: Deduct previously awarded points if an already-rewarded report is deleted
    if (report.rewarded && report.authorId) {
      await secondary(() => points(report.authorId, -POINT_VALUES.REPORT_APPROVED));
    }
  }, 'Đã chuyển báo cáo vào thùng rác.');
  const addDoc = (sid, doc) => perform(payloadKey(`addDoc:${sid}`, doc), async () => {
    const isPrivate = Boolean(doc.private);
    const collection = isPrivate ? `2x18_docs_private/${safeKey(sid)}` : `2x18_docs/${safeKey(sid)}`;
    await store.add(collection, {
      ...doc,
      private: isPrivate,
      id: uid(),
      uploadedBy: actor().id,
      uploadedByName: actor().fullName,
      uploadedAt: new Date().toLocaleDateString('vi-VN'),
      ratings: {},
      avgRating: 0,
    });
    await secondary(async () => {
      await points(actor().id, 1000);
      if (!isPrivate) await notify(`📄 Tài liệu mới: ${doc.name}`, 'sme', '/subjects');
    });
  }, 'Đã thêm tài liệu!');
  const deleteDoc = (sid, id) => perform(`doc:${sid}:${id}`, async () => {
    const currentDocs = toArr(stateRef.current.data.docs?.[sid]);
    const target = currentDocs.find(d => d.id === id);
    const isPrivate = Boolean(target?.private);
    if (isPrivate) {
      try {
        await trash(`2x18_docs_private/${safeKey(sid)}`, id, 'privateDoc', { subjectId: sid });
        return;
      } catch {
        // Fallback to legacy 2x18_docs if private doc hasn't been migrated yet
      }
    }
    await trash(`2x18_docs/${safeKey(sid)}`, id, 'doc', { subjectId: sid });
  }, 'Đã chuyển vào thùng rác.');
  const rateDoc = (sid, id, stars) => perform(`doc:${sid}:${id}`, async () => {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('Đánh giá phải từ 1 đến 5 sao.');
    const { path } = await store.locate(`2x18_docs/${safeKey(sid)}`, id);
    await set(ref(db, `${path}/ratings/${safeKey(actor().id)}`), stars);
  }, 'Đã lưu đánh giá!');
  const addContribution = ({ userId, points: amount }) => perform(`points:${userId}`, () => { core(); return points(userId, amount); });
  const updateSemesterLabel = (key, label) => perform(`semester:${key}`, () => { core(); return set(ref(db, `2x18_semester_labels/${safeKey(key)}`), label); });
  const addVocabSet = vocabulary => perform(payloadKey('addVocab', vocabulary), async () => {
    const normalizedTerms = toArr(vocabulary.terms).map(t => ({ ...t, id: t.id || uid() }));
    await store.add('2x18_vocab', {
      ...vocabulary,
      terms: normalizedTerms,
      id: uid(),
      authorId: actor().id,
      authorName: actor().fullName,
      createdAt: new Date().toISOString(),
    });
    await secondary(() => points(actor().id, POINT_VALUES.CREATE_VOCAB_SET));
  }, 'Đã tạo học phần!');
  const editVocabSet = vocabulary => perform(`vocab:${vocabulary.id}`, async () => {
    const me = actor();
    const { data: existing } = await store.locate('2x18_vocab', vocabulary.id);
    if (!['core', 'super_admin'].includes(me.role) && existing.authorId !== me.id) {
      throw new Error('Chỉ tác giả bộ thẻ hoặc Core Team mới được chỉnh sửa học phần này.');
    }
    const normalizedTerms = toArr(vocabulary.terms).map(t => ({ ...t, id: t.id || uid() }));
    return patch('2x18_vocab', vocabulary.id, { ...vocabulary, terms: normalizedTerms, authorId: existing.authorId });
  }, 'Đã cập nhật học phần!');
  const deleteVocabSet = id => perform(`vocab:${id}`, async () => {
    const me = actor();
    const { data: existing } = await store.locate('2x18_vocab', id);
    if (!['core', 'super_admin'].includes(me.role) && existing.authorId !== me.id) {
      throw new Error('Chỉ tác giả bộ thẻ hoặc Core Team mới được xóa học phần này.');
    }
    return trash('2x18_vocab', id, 'vocabSet');
  }, 'Đã chuyển học phần vào thùng rác.');
  const markWordLearned = (setId, termKey, learned) => perform(`word:${setId}:${termKey}`, async () => {
    const userId = actor().id;
    const base = `2x18_user_vocab/${safeKey(userId)}/${safeKey(setId)}`;
    await set(ref(db, `${base}/${safeKey(termKey)}`), learned ? 6 : null);
    if (learned) {
      const rewardRef = ref(db, `${base}/_rewarded/${safeKey(termKey)}`);
      const already = (await get(rewardRef)).val();
      if (!already) {
        await set(rewardRef, true);
        await secondary(() => points(userId, POINT_VALUES.VOCAB_MASTERED));
      }
    }
  });
  const incrementWordLevel = (setId, termKey) => perform(`word:${setId}:${termKey}`, async () => {
    const userId = actor().id;
    const base = `2x18_user_vocab/${safeKey(userId)}/${safeKey(setId)}`;
    const path = ref(db, `${base}/${safeKey(termKey)}`);
    await get(path);
    let previous = 0;
    await runTransaction(path, value => { previous = Number(value) || 0; return Math.min(6, previous + 1); }, { applyLocally: false });
    if (previous === 5) {
      // LOG-06: One-time mastery award per term (prevents unmark + re-learn infinite farming)
      const rewardRef = ref(db, `${base}/_rewarded/${safeKey(termKey)}`);
      const already = (await get(rewardRef)).val();
      if (!already) {
        await set(rewardRef, true);
        await secondary(() => points(userId, POINT_VALUES.VOCAB_MASTERED));
      }
    }
  });
  const addQuizResult = result => perform(payloadKey('quizResult', { setId: result?.setId, ts: result?.timestamp }), async () => {
    const userId = actor().id;
    await store.add(`2x18_quiz_history/${safeKey(userId)}`, { ...result, id: uid(), timestamp: result?.timestamp || new Date().toISOString() });
    if (result?.percentage === 100 && result?.setId) {
      // LOG-06: Award perfect quiz bonus once per vocab set
      const quizRewardRef = ref(db, `2x18_user_vocab/${safeKey(userId)}/${safeKey(result.setId)}/_quizPerfectRewarded`);
      const already = (await get(quizRewardRef)).val();
      if (!already) {
        await set(quizRewardRef, true);
        await secondary(() => points(userId, POINT_VALUES.QUIZ_PERFECT));
      }
    }
  });
  const restoreFromTrash = id => perform(`trash:${id}`, () => { core(); return store.restore(id); }, 'Đã khôi phục!');
  const permanentDeleteTrash = id => perform(`trash:${id}`, () => { core(); return store.removeTrash([id]); }, 'Đã xóa vĩnh viễn mục đã chọn.');
  const emptyTrash = () => perform('emptyTrash', () => { core(); return store.removeTrash(stateRef.current.data.trash.map(t => t.id)); }, 'Đã dọn các mục trong thùng rác.');
  const myGrades = data.grades[currentUser?.id] || EMPTY;
  const myGradesEnriched = useMemo(() => (Object.entries(myGrades) as Array<[string, any]>).map(([sid, score]) => { const subject = subjectDatabase.find(s => s.id === sid); return { subjectId: sid, subjectName: subject?.name || sid, code: subject?.code || '', credits: subject?.credits || 0, status: score?.status || 'Chưa rõ', ...(score || {}) }; }), [myGrades]);
  const getMemberById = id => data.members.find(m => m.id === id);
  const isSuperAdmin = currentUser?.role === 'super_admin', isCore = isSuperAdmin || currentUser?.role === 'core';
  const isLearningSme = Boolean(currentUser && Object.entries(data.smeMap).some(([sid, owner]) => (owner === currentUser.id || owner === currentUser.fullName) && myGrades[sid]?.status === 'Đang học'));
  const isProfileComplete = m => Boolean(m && (m.mssv || m.msv) && ['fullName', 'gender', 'dob', 'ethnicity', 'bloodType', 'pob', 'phone', 'mailVnu', 'mailSchool', 'facebook'].every(key => String(m[key] || '').trim()));
  const exportMembersCSV = () => {
    const rows = [['STT', 'MSSV', 'Họ tên', 'Giới tính', 'Email HUS', 'SĐT', 'Role'], ...data.members.filter(m => m.status === 'active').map((m, i) => [i + 1, m.mssv, m.fullName, m.gender, m.mailSchool || m.email, m.phone, m.role])];
    const csv = rows.map(row => row.map(value => { let text = String(value ?? ''); if (/^[=+@\-\t\r]/.test(text)) text = "'" + text; return `"${text.replaceAll('"', '""')}"`; }).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })); const anchor = Object.assign(document.createElement('a'), { href: url, download: '2X18_Members.csv' }); anchor.click(); URL.revokeObjectURL(url);
  };
  const value: AppContextValue = { ...data, currentUser, isLoading, dataErrors, notifications, unreadCount: notifications.filter(n => !n.read).length,
    toasts, isCore, isSuperAdmin, isLearningSme, myGrades, myGradesEnriched, activeMembers: data.members.filter(m => m.status === 'active'), pendingMembers: data.members.filter(m => m.status === 'pending'),
    selectedProfileUser, setSelectedProfileUser, logout, loginWithGoogle, requireGoogleAuth, toast, rmToast,
    updateProfile, updateMemberProfile, syncGrades, updateGrade, approveUser, rejectUser, kickMember, updateRole,
    addTask, editTask, deleteTask, toggleTask, addSubjectTask, editSubjectTask, deleteSubjectTask, tickSubjectTask, addSubjectComment, setSme,
    addEvent, editEvent, deleteEvent, updateRoadmap, addRoadmapEvent, delRoadmapEvent, addRoadmapYear, deleteRoadmapYear,
    addVote, castVote, closeVote, addVoteOption, deleteVote, markNotif, markAllRead, addNotif: pushNotif,
    addAttendanceSession, checkAttendance, deleteAttendanceSession, editAttendanceSession, addReport, approveReport, updateReport, deleteReport,
    addDoc, deleteDoc, rateDoc, addContribution, updateSemesterLabel, addVocabSet, editVocabSet, deleteVocabSet, markWordLearned, incrementWordLevel, addQuizResult,
    restoreFromTrash, permanentDeleteTrash, emptyTrash, getMemberById, isProfileComplete, exportMembersCSV, ensureAllGradesLoaded };
  return <AppContext.Provider value={value}>
    {children}
    {Object.keys(dataErrors).length > 0 && !dismissedErrors && (
      <div
        role="alert"
        className="fixed bottom-24 lg:bottom-4 right-3 left-3 sm:left-auto z-[998] max-w-md glass-strong border border-amber-500/60 p-3.5 text-sm text-[var(--text-primary)] shadow-2xl"
      >
        <div className="flex items-start gap-2.5">
          <p className="flex-1 leading-snug">
            Chưa tải được một phần dữ liệu ({Object.keys(dataErrors).join(', ')}). Kiểm tra kết nối/quyền Firebase rồi tải lại trang.
          </p>
          <button
            type="button"
            onClick={() => setDismissedErrors(true)}
            aria-label="Đóng cảnh báo lỗi dữ liệu"
            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] shrink-0"
          >
            ✕
          </button>
        </div>
        <div className="mt-2.5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDismissedErrors(true)}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] text-xs font-bold text-white"
          >
            Tải lại trang
          </button>
        </div>
      </div>
    )}
    <GlassDialog
      open={Boolean(googleDialog)}
      onClose={() => { if (!googleDialog?.busy) finishGoogle(null); }}
      title="Cấp quyền Google"
      subtitle="Đồng bộ Google Drive & Google Calendar"
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end gap-3">
          <button type="button" disabled={googleDialog?.busy} onClick={() => finishGoogle(null)} className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Hủy</button>
          <button type="button" autoFocus disabled={googleDialog?.busy} onClick={grantGoogle} className="rounded-xl bg-[#1A73E8] hover:bg-[#1557B0] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{googleDialog?.busy ? 'Đang chờ Google…' : 'Tiếp tục với Google'}</button>
        </div>
      }
    >
      <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
        Để tải tài liệu lên Drive hoặc tạo lịch/Meet, hãy cấp quyền cho tài khoản Google đang đăng nhập.
      </p>
      {googleDialog?.error && <p role="alert" className="mt-3 text-sm text-[var(--semantic-red-text)] font-medium">{googleDialog.error}</p>}
    </GlassDialog>
  </AppContext.Provider>;
}
export const useOptionalApp = (): AppContextValue | null => useContext(AppContext);
export const useApp = (): AppContextValue => { const context = useContext(AppContext); if (!context) throw new Error('useApp must be used within AppProvider'); return context; };
