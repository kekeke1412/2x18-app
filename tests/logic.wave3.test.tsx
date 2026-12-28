import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { clampScore, calcResult, calcGpaStats } from '../src/utils/gradeUtils';
import { daysDiffLocal, isValidTimeRange, normalizeTimeStr } from '../src/utils/stringUtils';
import { computeReminderTimestamp } from '../src/services/notificationService';
import { calcRequiredFinalExamGrade } from '../src/services/aiService';
import { computeCategoryWeightedGPA } from '../src/components/dashboard/RadarChartCard';
import { computeGroupSemesterVelocity } from '../src/components/dashboard/GroupVelocityCard';
import { subjectDatabase, electiveLimits } from '../src/data';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Wave 3 — Formulas, Business Logic & Edge Cases (LOG-08..21)', () => {
  it('LOG-09 & Mục 0.1: F-grade counts in CPA denominator (VNU-Hanoi 3626), NOT in done/earnedCredits/elective quota', () => {
    const requiredSubs = subjectDatabase.filter(s => !s.electiveGroup && !s.excludeCPA);
    expect(requiredSubs.length).toBeGreaterThanOrEqual(2);
    const subA = requiredSubs[0]; // e.g., 3-4 credits
    const subF = requiredSubs[1];

    const grades: Record<string, any> = {
      [subA.id]: { status: 'Đã học', cc: 9, gk: 9, ck: 9, semester: '1' }, // he4 = 4.0
      [subF.id]: { status: 'Đã học', cc: 0, gk: 2, ck: 2, semester: '1' }, // he4 = 0.0 (F)
    };

    const stats = calcGpaStats(grades);
    const expectedCpa = (4.0 * subA.credits + 0.0 * subF.credits) / (subA.credits + subF.credits);
    expect(stats.cpa).toBeCloseTo(expectedCpa, 2);
    expect(stats.done).toBe(1);
    expect(stats.credits).toBe(subA.credits);
    expect(stats.failed).toHaveLength(1);
    expect(stats.failed[0].id).toBe(subF.id);

    // Semester GPA also includes F in denominator
    expect(stats.semGPA['1']).toBe(expectedCpa.toFixed(2));
    expect(stats.rawCredits).toBe(subA.credits + subF.credits);
    expect(stats.rawPoints).toBeCloseTo(4.0 * subA.credits, 5);
  });

  it('LOG-09: Elective block ignores failed F for quota and caps earnedCredits at electiveLimits[group]', () => {
    const firstGroup = Object.keys(electiveLimits)[0] as keyof typeof electiveLimits;
    const limit = electiveLimits[firstGroup];
    const groupSubs = subjectDatabase.filter(s => s.electiveGroup === firstGroup && !s.excludeCPA);
    expect(groupSubs.length).toBeGreaterThanOrEqual(2);

    // Pass all subjects in the group (exceeding limit) + one F
    const grades: Record<string, any> = {};
    let totalPassedRaw = 0;
    groupSubs.forEach((sub, idx) => {
      if (idx === 0) {
        grades[sub.id] = { status: 'Đã học', cc: 0, gk: 0, ck: 1, semester: '2' }; // F
      } else {
        grades[sub.id] = { status: 'Đã học', cc: 9, gk: 9, ck: 9, semester: '2' }; // A+
        totalPassedRaw += sub.credits;
      }
    });

    const stats = calcGpaStats(grades);
    expect(stats.credits).toBeLessThanOrEqual(limit);
    expect(stats.credits).toBe(Math.min(totalPassedRaw, limit));
  });

  it('LOG-08: calcResult handles score 0 properly without treating 0 as falsy/missing', () => {
    const res = calcResult(0, 8, 8);
    // 0*0.2 + 8*0.2 + 8*0.6 = 6.4 -> C
    expect(res.he10).toBe('6.4');
    expect(res.chu).toBe('C');
    expect(res.he4).toBe('2.0');
  });

  it('LOG-10: RadarChartCard computes credit-weighted GPA per category', () => {
    // Find a category with two subjects having different credit counts
    const byType = new Map<string, any[]>();
    subjectDatabase.forEach(s => {
      if (s.excludeCPA) return;
      const arr = byType.get(s.type) || [];
      arr.push(s);
      byType.set(s.type, arr);
    });
    const entry = [...byType.entries()].find(([, list]) => {
      const credits = new Set(list.map(s => s.credits));
      return credits.size >= 2;
    });
    expect(entry).toBeDefined();
    const [typeName, subs] = entry!;
    const subSmall = subs.find(s => s.credits === Math.min(...subs.map(x => x.credits)))!;
    const subLarge = subs.find(s => s.credits === Math.max(...subs.map(x => x.credits)))!;

    const grades = {
      [subSmall.id]: { status: 'Đã học', cc: 4.5, gk: 4.5, ck: 4.5 }, // D -> 1.0
      [subLarge.id]: { status: 'Đã học', cc: 9.5, gk: 9.5, ck: 9.5 }, // A+ -> 4.0
    };
    const axes = computeCategoryWeightedGPA(grades);
    const axis = axes.find(a => a.label === typeName);
    const expectedWeighted = Number(
      ((1.0 * subSmall.credits + 4.0 * subLarge.credits) / (subSmall.credits + subLarge.credits)).toFixed(2)
    );
    expect(axis?.value).toBe(expectedWeighted);
    // Must differ from naive unweighted average (2.5)
    expect(axis?.value).not.toBe(2.5);
  });

  it('LOG-10: GroupVelocityCard divides each semester by the exact member count in that semester', () => {
    const subs = subjectDatabase.filter(s => !s.excludeCPA).slice(0, 6);
    const members = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }];
    const allGrades = {
      u1: {
        [subs[0].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '1' },
        [subs[1].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '1' },
        [subs[2].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '2' },
        [subs[3].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '2' },
        [subs[4].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '2' },
        [subs[5].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '2' },
      },
      u2: {
        [subs[0].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '1' },
        [subs[1].id]: { status: 'Đã học', cc: 8, gk: 8, ck: 8, semester: '1' },
      },
      // u3 has no data in sem 1 or sem 2
      u3: {},
    };

    const { semVelocity, latestTrend } = computeGroupSemesterVelocity(allGrades, members);
    // Sem 1: u1 (2) + u2 (2) = 4 / 2 members = 2.0
    // Sem 2: u1 (4) / 1 member = 4.0 (NOT divided by 2 activeMembers overall!)
    expect(semVelocity['1']).toBe(2);
    expect(semVelocity['2']).toBe(4);
    expect(latestTrend).toBe(2);
  });

  it('LOG-16: normalizeTimeStr & isValidTimeRange reject endTime <= startTime', () => {
    expect(normalizeTimeStr('9:00')).toBe('09:00');
    expect(normalizeTimeStr('25:00')).toBeNull();
    expect(isValidTimeRange('09:00', '10:30')).toBe(true);
    expect(isValidTimeRange('10:00', '10:00')).toBe(false);
    expect(isValidTimeRange('14:00', '13:00')).toBe(false);
    expect(isValidTimeRange('', '13:00')).toBe(true);
  });

  it('LOG-21: daysDiffLocal rejects impossible dates (2026-02-31) and respects ISO timezones', () => {
    const refDate = new Date(2026, 2, 3, 12, 0, 0); // 2026-03-03 local
    expect(daysDiffLocal('2026-02-31', refDate)).toBe(999);
    expect(daysDiffLocal('2026-03-03', refDate)).toBe(0);
    expect(daysDiffLocal('2026-03-05', refDate)).toBe(2);
    expect(daysDiffLocal('2026-03-01', refDate)).toBe(-2);
    // Invalid string
    expect(daysDiffLocal('not-a-date', refDate)).toBe(999);
  });

  it('LOG-21: clampScore strictly rejects trailing junk like "8.5abc"', () => {
    expect(clampScore('8.5abc')).toBeNaN();
    expect(clampScore('0')).toBe(0);
    expect(clampScore(0)).toBe(0);
    expect(clampScore('10')).toBe(10);
    expect(clampScore('10.1')).toBeNaN();
    expect(clampScore('-1')).toBeNaN();
    expect(clampScore('')).toBeNaN();
  });

  it('LOG-21: calcRequiredFinalExamGrade handles empty strings safely without NaN', () => {
    expect(calcRequiredFinalExamGrade('', '', 8.0)).toBeNull();
    expect(calcRequiredFinalExamGrade(0, 0, 4.0)).toBe(6.7);
    expect(calcRequiredFinalExamGrade(9, '', 8.0)).toBeNull();
  });

  it('LOG-21: computeReminderTimestamp handles single-digit hours like "9:00"', () => {
    const tsSingle = computeReminderTimestamp({ date: '2026-06-15', startTime: '9:00', reminderMinutes: 15 });
    const tsPadded = computeReminderTimestamp({ date: '2026-06-15', startTime: '09:00', reminderMinutes: 15 });
    expect(Number.isFinite(tsSingle)).toBe(true);
    expect(tsSingle).toBe(tsPadded);
  });
});

describe('Wave 3 — AppContext guards (LOG-11, LOG-14, LOG-20)', () => {
  it('LOG-11 & LOG-14 & LOG-20: expired votes blocked, sparse notifs safe, lazy grades do not subscribe inactive members', async () => {
    const listeners = new Map<string, Set<(snap: { val: () => any }) => void>>();
    const dbState: Record<string, any> = {
      '2x18_members_public': {
        u_core: { id: 'u_core', uid: 'u_core', fullName: 'Core Admin', role: 'core', status: 'active' },
        u_other: { id: 'u_other', uid: 'u_other', fullName: 'Other Active', role: 'member', status: 'active' },
        u_disabled: { id: 'u_disabled', uid: 'u_disabled', fullName: 'Disabled User', role: 'member', status: 'disabled' },
      },
      '2x18_members_private': {
        u_core: { email: 'core@vnu.edu.vn', mssv: '24001001', phone: '0901234567' },
      },
      '2x18_votes': [
        {
          id: 'v_expired',
          title: 'Expired Vote',
          status: 'open',
          deadline: '2020-01-01T00:00',
          options: [{ id: 'opt1', text: 'A', votes: [] }],
        },
        {
          id: 'v_closed',
          title: 'Closed Vote',
          status: 'closed',
          options: [{ id: 'opt1', text: 'A', votes: [] }],
        },
      ],
      '2x18_notifs': [null, { id: 'n1', msg: 'Hello', readBy: {} }],
      '2x18_attendance': [
        { id: 'att_old', date: '2020-01-01', sessionTitle: 'Old session', present: [] },
      ],
    };
    const subscribedPaths: string[] = [];

    const readPath = (path: string) => {
      if (!path) return dbState;
      const parts = path.split('/').filter(Boolean);
      let cur: any = dbState;
      for (const p of parts) {
        if (cur == null || typeof cur !== 'object') return null;
        cur = cur[p];
      }
      return cur === undefined ? null : cur;
    };

    const writePath = (path: string, val: any) => {
      const parts = path.split('/').filter(Boolean);
      let cur: any = dbState;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = val;
    };

    const emit = (path: string) => {
      const setOfCbs = listeners.get(path);
      if (!setOfCbs) return;
      const val = readPath(path);
      setOfCbs.forEach(cb => cb({ val: () => (val === undefined ? null : structuredClone(val)) }));
    };

    vi.resetModules();
    vi.doMock('../src/firebase', () => ({
      db: {},
      auth: { currentUser: { uid: 'u_core', email: 'core@vnu.edu.vn' } },
      googleProvider: {},
    }));
    vi.doMock('firebase/auth', () => ({
      onAuthStateChanged: (_a: any, cb: any) => {
        cb({ uid: 'u_core', email: 'core@vnu.edu.vn', displayName: 'Core Admin' });
        return () => {};
      },
      signInWithPopup: vi.fn(),
      signOut: vi.fn(),
      GoogleAuthProvider: { credentialFromResult: () => null },
    }));
    vi.doMock('firebase/database', () => ({
      ref: (_d: any, p = '') => ({ path: p }),
      onValue: (r: any, cb: any) => {
        subscribedPaths.push(r.path);
        if (!listeners.has(r.path)) listeners.set(r.path, new Set());
        listeners.get(r.path)!.add(cb);
        cb({ val: () => structuredClone(readPath(r.path)) });
        return () => listeners.get(r.path)?.delete(cb);
      },
      get: async (r: any) => ({
        exists: () => readPath(r.path) !== null,
        val: () => structuredClone(readPath(r.path)),
      }),
      set: async (r: any, v: any) => {
        writePath(r.path, structuredClone(v));
        emit(r.path);
      },
      update: async (_r: any, updates: Record<string, any>) => {
        for (const [k, v] of Object.entries(updates)) {
          writePath(k, structuredClone(v));
          emit(k);
        }
      },
      remove: async (r: any) => {
        writePath(r.path, null);
        emit(r.path);
      },
      runTransaction: async (r: any, updater: (cur: any) => any) => {
        const next = updater(structuredClone(readPath(r.path)));
        if (next === undefined) return { committed: false };
        writePath(r.path, structuredClone(next));
        emit(r.path);
        return { committed: true, snapshot: { val: () => structuredClone(next) } };
      },
      query: (r: any) => r,
      orderByChild: () => ({}),
      equalTo: () => ({}),
    }));

    const { AppProvider, useApp } = await import('../src/context/AppContext');
    const NotificationsPage = (await import('../src/pages/Notifications')).default;

    const apiBox: { current: any } = { current: null };
    function Harness({ onReady }: { onReady: (ctx: any) => void }) {
      const ctx = useApp();
      React.useEffect(() => {
        onReady(ctx);
      }, [ctx, onReady]);
      return <NotificationsPage />;
    }

    render(
      <MemoryRouter>
        <AppProvider>
          <Harness onReady={(ctx) => { apiBox.current = ctx; }} />
        </AppProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(apiBox.current?.currentUser?.id).toBe('u_core'));

    // LOG-20: Before calling ensureAllGradesLoaded, only u_core_grades is subscribed (NOT u_other_grades or u_disabled_grades)
    expect(subscribedPaths).toContain('u_core_grades');
    expect(subscribedPaths).not.toContain('u_other_grades');
    expect(subscribedPaths).not.toContain('u_disabled_grades');

    // Calling ensureAllGradesLoaded subscribes active u_other_grades, still NOT u_disabled_grades
    apiBox.current.ensureAllGradesLoaded();
    await waitFor(() => expect(subscribedPaths).toContain('u_other_grades'));
    expect(subscribedPaths).not.toContain('u_disabled_grades');

    // LOG-11: Voting on expired vote is blocked
    const castRes = await apiBox.current.castVote('v_expired', 'opt1');
    expect(castRes).toBe(false);

    // LOG-11: Adding option on closed vote is blocked
    const addOptRes = await apiBox.current.addVoteOption('v_closed', 'New option');
    expect(addOptRes).toBe(false);

    // LOG-14: markAllRead on sparse array [null, { id: 'n1', ... }] does NOT throw
    await expect(apiBox.current.markAllRead()).resolves.toBe(true);

    // LOG-21: Notifications filter includes "Báo cáo"
    expect(screen.getByRole('button', { name: 'Báo cáo' })).toBeTruthy();
  });
});

describe('Wave 3 — Tasks Core Scope & Edit UI (LOG-12)', () => {
  it('allows Core to switch to assigned tasks and edit a task assigned to another member', async () => {
    vi.resetModules();
    const editTaskMock = vi.fn().mockResolvedValue(true);

    vi.doMock('../src/context/AppContext', () => ({
      useApp: () => ({
        currentUser: { id: 'u_core', fullName: 'Core Leader', role: 'core' },
        grades: {},
        addTask: vi.fn(),
        editTask: editTaskMock,
        deleteTask: vi.fn(),
        toggleTask: vi.fn(),
        addDoc: vi.fn(),
        deleteDoc: vi.fn(),
        getMemberById: (id: string) =>
          id === 'u_mem' ? { id: 'u_mem', fullName: 'Nguyen Van B', role: 'member', status: 'active' } : null,
        toast: vi.fn(),
      }),
    }));
    vi.doMock('../src/hooks/useDomainQueries', () => ({
      useMembers: () => ({
        data: [
          { id: 'u_core', fullName: 'Core Leader', role: 'core', status: 'active' },
          { id: 'u_mem', fullName: 'Nguyen Van B', role: 'member', status: 'active' },
        ],
      }),
      useTasks: () => ({
        data: [
          {
            id: 't_other',
            userId: 'u_mem',
            assignees: ['u_mem'],
            code: 'MAT1093',
            subjectId: 'MAT1093',
            task: 'Soạn slide chương 2',
            deadline: '2026-12-30',
            done: false,
            type: 'Bắt buộc',
          },
        ],
      }),
      useSmeMap: () => ({ data: {} }),
      useSubjectTasks: () => ({ data: {} }),
      useDocs: () => ({ data: {} }),
    }));

    const TasksPage = (await import('../src/pages/Tasks')).default;
    render(
      <MemoryRouter>
        <TasksPage />
      </MemoryRouter>
    );

    // Switch scope to "Task đã giao (1)"
    fireEvent.click(screen.getByRole('button', { name: /Task đã giao \(1\)/i }));
    expect(screen.getByText('Soạn slide chương 2')).toBeTruthy();
    expect(screen.getByText('Nguyen Van B')).toBeTruthy();

    // Open Edit modal
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa task' }));
    const titleInput = screen.getByDisplayValue('Soạn slide chương 2');
    fireEvent.change(titleInput, { target: { value: 'Soạn slide chương 2 (cập nhật)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(editTaskMock).toHaveBeenCalledWith(
        't_other',
        expect.objectContaining({ task: 'Soạn slide chương 2 (cập nhật)', userId: 'u_mem' })
      );
    });
  });
});
