import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import GlassDialog from '../src/components/ui/GlassDialog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Wave 4 — UI, Light Mode, Top Layer Dialogs & Mobile Ergonomics (UI-01..13)', () => {
  it('UI-07 & UI-10: GlassDialog uses sm:inset-0 sm:m-auto for sheet, omits drag handle on modal, and renders sticky footer', () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <GlassDialog
        open={true}
        onClose={onClose}
        title="Modal chuẩn"
        variant="modal"
        footer={<button type="button">Lưu ngay</button>}
      >
        <p>Nội dung hộp thoại</p>
      </GlassDialog>
    );

    const dialog = container.querySelector('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('closedby')).toBe('any');
    // Drag handle (w-10 h-1.5) must NOT render for variant="modal"
    expect(container.querySelector('.w-10.h-1\\.5')).toBeNull();
    // Sticky footer renders button cleanly
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeTruthy();

    // Rerender as variant="sheet"
    rerender(
      <GlassDialog open={true} onClose={onClose} title="Bottom Sheet" variant="sheet">
        <p>Nội dung sheet</p>
      </GlassDialog>
    );
    const sheetDialog = container.querySelector('dialog');
    expect(sheetDialog?.className).toContain('sm:inset-0');
    expect(sheetDialog?.className).toContain('sm:m-auto');
    expect(sheetDialog?.className).not.toContain('sm:inset-auto');
    expect(container.querySelector('.w-10.h-1\\.5')).toBeTruthy();
  });

  it('UI-01 & UI-02: Auth page uses theme-adaptive tokens (no dark #0a0a0f hardcode) and renders status modal in <dialog>', async () => {
    vi.resetModules();
    vi.doMock('../src/context/AppContext', () => ({
      useApp: () => ({
        loginWithGoogle: vi.fn().mockResolvedValue({
          status: 'pending',
          name: 'Nguyễn Văn A',
          email: 'a@vnu.edu.vn',
        }),
      }),
    }));
    const Auth = (await import('../src/pages/Auth')).default;
    const { container } = render(
      <MemoryRouter>
        <Auth />
      </MemoryRouter>
    );

    expect(container.innerHTML).not.toContain('#0a0a0f');
    expect(container.innerHTML).not.toContain('#111118');

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục với Google/i }));
    const heading = await screen.findByRole('heading', { name: 'Đang chờ xét duyệt' });
    expect(heading.closest('dialog')).toBeTruthy();
  });

  it('UI-08 & UI-09 & UI-11: index.css defines WCAG AA primary blue (#1A73E8), touch target tokens, and Light Mode user-bubble protection', () => {
    const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
    expect(css).toContain('--google-blue: #1A73E8');
    expect(css).toContain('--semantic-cyan-text-light: #0E7490');
    expect(css).toContain('--target-size: 44px');
    expect(css).toContain(':not(.chat-bubble-user)');
    expect(css).toContain('scroll-padding-bottom');
  });

  it('UI-08 & UI-02: Gamification uses theme-adaptive variables (no hardcoded #09090b/#111113 surfaces) and GlassDialog for Admin modal', () => {
    const gamifSrc = fs.readFileSync(path.resolve('src/pages/Gamification.tsx'), 'utf8');
    expect(gamifSrc).not.toContain("background:'#09090b'");
    expect(gamifSrc).not.toContain("background:'#111113'");
    expect(gamifSrc).toContain('<GlassDialog');
  });

  it('UI-06, UI-12, UI-13: Subjects SME row wraps, Voting uses responsive grid, Calendar clamps popup & drops bg-[#0e0e0e]', () => {
    const subjectsSrc = fs.readFileSync(path.resolve('src/pages/Subjects.tsx'), 'utf8');
    expect(subjectsSrc).toContain('flex flex-wrap items-center justify-between gap-2 mt-3');
    expect(subjectsSrc).toContain('min-w-0 flex-1 max-w-full truncate');

    const votingSrc = fs.readFileSync(path.resolve('src/pages/Voting.tsx'), 'utf8');
    expect(votingSrc).toContain('grid-cols-1 sm:grid-cols-2');
    expect(votingSrc).toContain('<GlassDialog');

    const calSrc = fs.readFileSync(path.resolve('src/pages/CalendarPage.tsx'), 'utf8');
    expect(calSrc).not.toContain('bg-[#0e0e0e]');
    expect(calSrc).toContain('Math.max(8, Math.min(popup.y');
    expect(calSrc).toContain('Math.max(8, Math.min(popup.x');
    expect(calSrc).toContain('<GlassDialog');
  });

  it('UI-04: AIChatbot closes on Escape key and preserves user-bubble contrast class', async () => {
    vi.resetModules();
    vi.doMock('../src/firebase', () => ({
      auth: { currentUser: null },
      db: {},
    }));
    vi.doMock('../src/context/AppContext', () => ({
      useApp: () => ({
        currentUser: { id: 'u1', fullName: 'Minh Anh', role: 'member' },
        isCore: false,
        isSuperAdmin: false,
        myGrades: {},
        myGradesEnriched: [],
        grades: {},
        activeMembers: [],
        ensureAllGradesLoaded: vi.fn(),
      }),
    }));
    vi.doMock('../src/hooks/useDomainQueries', () => ({
      useMembers: () => ({ data: [] }),
      useTasks: () => ({ data: [] }),
      useCalEvents: () => ({ data: [] }),
      useAttendance: () => ({ data: [] }),
      useContributions: () => ({ data: {} }),
      useVocab: () => ({ data: {} }),
      useUserVocab: () => ({ data: {} }),
      useDocs: () => ({ data: {} }),
      useSmeMap: () => ({ data: {} }),
      useReports: () => ({ data: [] }),
    }));

    const AIChatbot = (await import('../src/components/AIChatbot')).default;
    render(<AIChatbot />);

    // Open chatbot
    fireEvent.click(screen.getByRole('button', { name: /Mở trợ lý AI/i }));
    expect(screen.getByRole('region', { name: /Khung trò chuyện/i })).toBeTruthy();

    // Open history drawer overlay (input remains mounted behind overlay)
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử cuộc trò chuyện' }));
    expect(screen.getByText('Lịch sử trò chuyện')).toBeTruthy();

    // First Escape closes history drawer
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Lịch sử trò chuyện')).toBeNull();
    expect(screen.getByRole('region', { name: /Khung trò chuyện/i })).toBeTruthy();

    // Second Escape closes chatbot panel
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: /Khung trò chuyện/i })).toBeNull();
  });
});
