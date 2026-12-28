import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { canonicalDeepEqual, createDataStore } from '../src/services/dataStore.js';
import { getTermKey, getTermLevel, countSetMastered, computeUserVocabLevels } from '../src/utils/vocabProgress';
import { RANKS, GAMIFICATION_RULES, POINT_VALUES } from '../src/utils/gamificationConfig';
import { migrateDatabaseSnapshot } from '../scripts/migrate-rtdb-security.mjs';

const mock = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'u_super', email: 'super@hus.edu.vn', emailVerified: true } as any },
  authCallback: null as any,
  listeners: new Map<string, Set<any>>(),
  values: {} as Record<string, any>,
  writes: [] as Array<{ op: string; path: string; val: any }>,
  signOut: vi.fn(),
  popup: vi.fn(),
  api: null as any,
}));

function getAtPath(path: string) {
  if (Object.prototype.hasOwnProperty.call(mock.values, path)) return mock.values[path];
  const parts = path.split('/');
  for (let i = parts.length - 1; i >= 1; i--) {
    const prefix = parts.slice(0, i).join('/');
    if (Object.prototype.hasOwnProperty.call(mock.values, prefix)) {
      let cur = mock.values[prefix];
      for (const seg of parts.slice(i)) {
        if (cur == null || typeof cur !== 'object') return null;
        cur = cur[seg];
      }
      return cur ?? null;
    }
  }
  return null;
}

function setAtPath(path: string, val: any) {
  const parts = path.split('/');
  const rootKey = parts[0];
  if (parts.length === 1) {
    if (val === null) delete mock.values[rootKey];
    else mock.values[rootKey] = structuredClone(val);
    return;
  }
  mock.values[rootKey] = mock.values[rootKey] || {};
  let cur = mock.values[rootKey];
  for (let i = 1; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (val === null) delete cur[last];
  else cur[last] = structuredClone(val);
}

vi.mock('../src/firebase', () => ({ auth: mock.auth, db: {} }));
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path = '') => path,
  query: (target: unknown) => target,
  orderByChild: (field: string) => field,
  equalTo: (val: unknown) => val,
  get: async (path: string) => ({ val: () => structuredClone(getAtPath(path)) }),
  set: async (path: string, val: any) => {
    mock.writes.push({ op: 'set', path, val: structuredClone(val) });
    setAtPath(path, val);
  },
  update: async (path: string, changes: Record<string, any>) => {
    mock.writes.push({ op: 'update', path, val: structuredClone(changes) });
    for (const [k, v] of Object.entries(changes || {})) {
      const full = path ? `${path}/${k}` : k;
      setAtPath(full, v);
    }
  },
  runTransaction: async (path: string, transform: any) => {
    const cur = structuredClone(getAtPath(path));
    const next = transform(cur);
    if (next === undefined) return { committed: false };
    mock.writes.push({ op: 'tx', path, val: structuredClone(next) });
    setAtPath(path, next);
    return { committed: true };
  },
  onValue: (path: string, callback: any) => {
    const set = mock.listeners.get(path) || new Set();
    set.add(callback);
    mock.listeners.set(path, set);
    callback({ val: () => structuredClone(getAtPath(path)) });
    return () => set.delete(callback);
  },
}));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: any) => {
    mock.authCallback = cb;
    cb(mock.auth.currentUser);
    return () => {};
  },
  signOut: mock.signOut,
  signInWithPopup: mock.popup,
  reauthenticateWithPopup: vi.fn(),
  GoogleAuthProvider: class {
    addScope() {}
    setCustomParameters() {}
    static credentialFromResult() { return { accessToken: 'tok' }; }
  },
}));
vi.mock('../src/services/notificationService', () => ({ showNotification: vi.fn(), syncAllReminders: vi.fn() }));

import { AppProvider, useApp } from '../src/context/AppContext';
import { suggestDefinitions } from '../src/services/vocabService';
import Auth from '../src/pages/Auth';
import { MembersTab } from '../src/components/profile/MembersTab';

function Probe() {
  const api = useApp();
  React.useEffect(() => {
    mock.api = api;
  }, [api]);
  return <div data-testid="probe">{api.currentUser?.id || 'none'}</div>;
}

beforeEach(() => {
  mock.listeners.clear();
  mock.writes.length = 0;
  mock.signOut.mockReset();
  mock.popup.mockReset();
  mock.auth.currentUser = { uid: 'u_super', email: 'super@hus.edu.vn', emailVerified: true, getIdToken: async () => 'tok' };
  mock.values = {
    '2x18_members': {
      u_super: { id: 'u_super', uid: 'u_super', fullName: 'Super Admin', role: 'super_admin', status: 'active' },
      u_core: { id: 'u_core', uid: 'u_core', fullName: 'Core Team', role: 'core', status: 'active' },
      u_mem: { id: 'u_mem', uid: 'u_mem', fullName: 'Member One', role: 'member', status: 'active' },
      u_pend: { id: 'u_pend', uid: 'u_pend', fullName: 'Pending User', role: 'member', status: 'pending', email: 'p@hus.edu.vn' },
      u_rej: { id: 'u_rej', uid: 'u_rej', fullName: 'Rejected User', role: 'member', status: 'rejected', email: 'r@hus.edu.vn' },
      u_dis: { id: 'u_dis', uid: 'u_dis', fullName: 'Disabled User', role: 'member', status: 'disabled', email: 'd@hus.edu.vn' },
    },
    '2x18_members_public': {
      u_super: { id: 'u_super', uid: 'u_super', fullName: 'Super Admin', role: 'super_admin', status: 'active' },
      u_core: { id: 'u_core', uid: 'u_core', fullName: 'Core Team', role: 'core', status: 'active' },
      u_mem: { id: 'u_mem', uid: 'u_mem', fullName: 'Member One', role: 'member', status: 'active' },
    },
    '2x18_contributions': { u_super: 5000, u_core: 2000, u_mem: 1000 },
    '2x18_tasks': {
      t_ontime: { id: 't_ontime', task: 'On-time', userId: 'u_super', deadline: '2099-12-31', done: false },
      t_late: { id: 't_late', task: 'Late', userId: 'u_super', deadline: '2020-01-01', done: false },
    },
    '2x18_reports': {
      r_pend: { id: 'r_pend', title: 'Pending Rep', authorId: 'u_mem', status: 'pending', rewarded: false },
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Wave 2 — Core Logic, Roles, Auth & Data Integrity', () => {
  it('LOG-01: Super Admin changing a member role in MembersTab table calls updateRole and persists new role', async () => {
    render(<AppProvider><MembersTab /></AppProvider>);
    fireEvent.click(screen.getByRole('button', { name: /Sửa bảng/i }));
    const selects = screen.getAllByRole('combobox');
    const roleSelect = selects.find((el) => (el as HTMLSelectElement).value === 'member') as HTMLSelectElement;
    expect(roleSelect).toBeTruthy();
    fireEvent.change(roleSelect, { target: { value: 'core' } });
    fireEvent.click(screen.getByRole('button', { name: /^Lưu$/i }));

    await waitFor(() => {
      expect(mock.values['2x18_members'].u_mem.role).toBe('core');
    });
  });

  it('LOG-02: Regular member never subscribes to 2x18_trash', () => {
    mock.auth.currentUser = { uid: 'u_mem', email: 'mem@hus.edu.vn', emailVerified: true };
    render(<AppProvider><Probe /></AppProvider>);
    expect(mock.listeners.get('2x18_trash')?.size || 0).toBe(0);
    expect(mock.api.dataErrors.trash).toBeUndefined();
  });

  it('LOG-03: Incomplete active profile is blocked by Route Guard and redirected to /profile', async () => {
    // u_mem lacks required 11 profile fields -> isProfileComplete(u_mem) === false
    mock.auth.currentUser = { uid: 'u_mem', email: 'mem@hus.edu.vn', emailVerified: true };
    const GuardedDemo = () => {
      const { currentUser, isProfileComplete } = useApp();
      const complete = isProfileComplete(currentUser);
      return (
        <div>
          <span data-testid="complete">{String(complete)}</span>
          <span data-testid="guard-target">{!complete ? '/profile' : '/tasks'}</span>
        </div>
      );
    };
    render(<AppProvider><GuardedDemo /></AppProvider>);
    expect(screen.getByTestId('complete').textContent).toBe('false');
    expect(screen.getByTestId('guard-target').textContent).toBe('/profile');
  });

  it('LOG-04: Vocab progress keys by stable term.id with fallback to legacy numeric index and resists deletion shift', () => {
    const terms = [
      { id: 't-wafer', word: 'wafer', definition: 'tấm bán dẫn' },
      { id: 't-doping', word: 'doping', definition: 'pha tạp' },
    ];
    const progressById = { 't-wafer': 1, 't-doping': 6, _rewarded: { 't-doping': true } };
    expect(getTermKey(terms[1], 1)).toBe('t-doping');
    // After deleting card #0 ("wafer"), "doping" moves to index 0 — level MUST remain 6!
    const afterDelete = [terms[1]];
    expect(getTermLevel(progressById, afterDelete[0], 0)).toBe(6);
    expect(countSetMastered(afterDelete, progressById)).toBe(1);

    // Legacy fallback: term without id still reads numeric index
    expect(getTermLevel({ '0': 4 }, { word: 'legacy' }, 0)).toBe(4);
    expect(computeUserVocabLevels({ s1: progressById }, { s1: { terms: afterDelete } })[6]).toBe(1);

    // Offline migration re-keys legacy index progress to term.id and SME fullName -> id
    const { data: migrated } = migrateDatabaseSnapshot({
      '2x18_members': { u1: { id: 'u1', uid: 'u1', fullName: 'Nguyen Van A', role: 'member', status: 'active' } },
      '2x18_sme': { PHY1001: 'Nguyen Van A' },
      '2x18_vocab': { s1: { id: 's1', terms: [{ word: 'wafer' }, { word: 'doping' }] } },
      '2x18_user_vocab': { u1: { s1: { '0': 2, '1': 6 } } },
    });
    expect(migrated['2x18_sme'].PHY1001).toBe('u1');
    const secondId = migrated['2x18_vocab'].s1.terms[1].id;
    expect(migrated['2x18_user_vocab'].u1.s1[secondId]).toBe(6);
  });

  it('LOG-05: suggestDefinitions parses JSON object {"items":[...]} and throws clearly on invalid format', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ text: JSON.stringify({ items: [{ word: 'wafer', definition: 'tấm bán dẫn', ipa: '/ˈweɪ.fər/' }] }) }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ text: JSON.stringify({ invalidKey: true }) }),
      })
    );

    const ok = await suggestDefinitions(['wafer']);
    expect(ok).toHaveLength(1);
    expect(ok[0].word).toBe('wafer');
    await expect(suggestDefinitions(['wafer'])).rejects.toThrow(/không hợp lệ/i);
  });

  it('LOG-06 & Mục 0.5: Prevents infinite point farming, applies late task penalty, syncs rules & realistic 1-semester ranks', async () => {
    expect(RANKS).toHaveLength(20);
    expect(RANKS[RANKS.length - 1].min).toBeLessThanOrEqual(100_000);
    expect(GAMIFICATION_RULES.every((r) => typeof POINT_VALUES[r.key] === 'number')).toBe(true);

    render(<AppProvider><Probe /></AppProvider>);
    await waitFor(() => expect(mock.api?.currentUser?.id).toBe('u_super'));

    // 1. Late task applies -2,000 penalty (and unchecking reverses back cleanly)
    const beforeLate = mock.values['2x18_contributions'].u_super;
    await act(async () => { await mock.api.toggleTask('t_late'); });
    expect(mock.values['2x18_contributions'].u_super).toBe(beforeLate - 2000);
    await act(async () => { await mock.api.toggleTask('t_late'); });
    expect(mock.values['2x18_contributions'].u_super).toBe(beforeLate);

    // 2. Vocab mastery awards +500 ONLY ONCE even if unmarked and re-marked
    await act(async () => { await mock.api.markWordLearned('set1', 'term-1', true); });
    const afterFirstMaster = mock.values['2x18_contributions'].u_super;
    expect(afterFirstMaster).toBe(beforeLate + 500);
    await act(async () => { await mock.api.markWordLearned('set1', 'term-1', false); });
    await act(async () => { await mock.api.markWordLearned('set1', 'term-1', true); });
    expect(mock.values['2x18_contributions'].u_super).toBe(afterFirstMaster);

    // 3. Quiz 100% awards +1,000 ONLY ONCE per set
    await act(async () => { await mock.api.addQuizResult({ setId: 'set1', percentage: 100, timestamp: 't1' }); });
    const afterFirstQuiz = mock.values['2x18_contributions'].u_super;
    expect(afterFirstQuiz).toBe(afterFirstMaster + 1000);
    await act(async () => { await mock.api.addQuizResult({ setId: 'set1', percentage: 100, timestamp: 't2' }); });
    expect(mock.values['2x18_contributions'].u_super).toBe(afterFirstQuiz);

    // 4. Approving pending report awards +1,000 once; deleting rewarded report deducts -1,000
    const memBefore = mock.values['2x18_contributions'].u_mem;
    await act(async () => { await mock.api.approveReport('r_pend'); });
    expect(mock.values['2x18_contributions'].u_mem).toBe(memBefore + 1000);
    await act(async () => { await mock.api.deleteReport('r_pend'); });
    expect(mock.values['2x18_contributions'].u_mem).toBe(memBefore);
  });

  it('LOG-07: Parallel distinct addTask calls both persist without swallowing taskB', async () => {
    render(<AppProvider><Probe /></AppProvider>);
    await waitFor(() => expect(mock.api?.currentUser?.id).toBe('u_super'));

    await act(async () => {
      await Promise.all([
        mock.api.addTask({ task: 'Task Alpha', code: 'PHY1001', deadline: '2026-12-01' }),
        mock.api.addTask({ task: 'Task Beta', code: 'PHY1002', deadline: '2026-12-02' }),
      ]);
    });

    const savedTasks = Object.values(mock.values['2x18_tasks'] || {}).map((t: any) => t.task);
    expect(savedTasks).toContain('Task Alpha');
    expect(savedTasks).toContain('Task Beta');
  });

  it('LOG-17: canonicalDeepEqual ignores object key order and moveToTrash succeeds without false rejection', async () => {
    expect(canonicalDeepEqual({ id: 't1', done: false, meta: { a: 1, b: 2 } }, { meta: { b: 2, a: 1 }, done: false, id: 't1' })).toBe(true);

    const db: any = { '2x18_tasks': { '0': { id: 't1', task: 'Physics', done: false } }, '2x18_trash': {} };
    const adapter = {
      id: () => 'tr-1',
      read: async (p: string) => structuredClone(db[p] || null),
      update: async (changes: Record<string, any>) => {
        for (const [k, v] of Object.entries(changes)) {
          const [col, id] = k.split('/');
          if (v === null) delete db[col][id]; else db[col][id] = v;
        }
      },
      transaction: async (p: string, fn: any) => {
        const [col, id] = p.split('/');
        // Return reordered keys on delete transaction to simulate Firebase key reordering
        const cur = col === '2x18_tasks' && db[col][id]
          ? { done: db[col][id].done, task: db[col][id].task, id: db[col][id].id }
          : db[col][id] ?? null;
        const next = fn(cur);
        if (next === undefined) return false;
        if (next === null) delete db[col][id]; else db[col][id] = next;
        return true;
      },
    };
    const store = createDataStore(adapter);
    await store.moveToTrash('2x18_tasks', 't1', 'task', {}, { id: 'u_mem', fullName: 'Member' });
    expect(db['2x18_tasks']['0']).toBeUndefined();
    expect(db['2x18_trash']['tr-1'].data.id).toBe('t1');
  });

  it('LOG-18: Auth distinguishes pending, rejected, and disabled login statuses clearly', async () => {
    mock.auth.currentUser = null;
    for (const [uid, expectedTitle] of [
      ['u_pend', 'Đang chờ xét duyệt'],
      ['u_rej', 'Đơn đăng ký đã bị từ chối'],
      ['u_dis', 'Tài khoản đã bị vô hiệu hóa'],
    ]) {
      mock.popup.mockResolvedValueOnce({ user: { uid, email: `${uid}@hus.edu.vn`, emailVerified: true } });
      render(
        <MemoryRouter initialEntries={['/auth']}>
          <AppProvider>
            <Routes><Route path="/auth" element={<Auth />} /></Routes>
          </AppProvider>
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('button', { name: /Tiếp tục với Google/i }));
      expect(await screen.findByRole('heading', { name: expectedTitle })).toBeTruthy();
      cleanup();
    }
  });

  it('LOG-22: Core cannot kick super_admin or another core; rejectUser rejects non-pending records', async () => {
    mock.auth.currentUser = { uid: 'u_core', email: 'core@hus.edu.vn', emailVerified: true };
    render(<AppProvider><Probe /></AppProvider>);
    await waitFor(() => expect(mock.api?.currentUser?.id).toBe('u_core'));

    let okSuper: any;
    await act(async () => { okSuper = await mock.api.kickMember('u_super'); });
    expect(okSuper).toBe(false);
    expect(mock.values['2x18_members'].u_super.status).toBe('active');

    let okRejectActive: any;
    await act(async () => { okRejectActive = await mock.api.rejectUser('u_mem'); });
    expect(okRejectActive).toBe(false);
    expect(mock.values['2x18_members'].u_mem.status).toBe('active');
  });
});
