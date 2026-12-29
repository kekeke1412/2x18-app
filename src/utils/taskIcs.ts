import type { TaskItem } from '../types';

function escapeIcsText(str: string): string {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDate(dateStr: string): string | null {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3]}`;
}

function nextIcsDate(dateStr: string): string | null {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${mo}${day}`;
}

/**
 * Generates an RFC 5545 .ics calendar string for pending tasks with valid YYYY-MM-DD deadlines.
 */
export function buildTasksIcsContent(tasks: TaskItem[] = []): string {
  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const events: string[] = [];

  for (const t of tasks) {
    if (!t || t.done) continue;
    const start = toIcsDate(t.deadline || t.date || '');
    const end = nextIcsDate(t.deadline || t.date || '');
    if (!start || !end) continue;
    const uid = `${String(t.id || Math.random()).replace(/[^a-zA-Z0-9._-]/g, '')}@2x18-app`;
    const summary = `[2X18${t.code ? ` · ${t.code}` : ''}] ${t.task || 'Nhiệm vụ'}`;
    const descParts = [
      t.type ? `Loại: ${t.type}` : '',
      t.priority ? `Ưu tiên: ${t.priority}` : '',
      Array.isArray(t.subtasks) && t.subtasks.length
        ? `Checklist:\n${t.subtasks.map(s => `- [${s.done ? 'x' : ' '}] ${s.title}`).join('\n')}`
        : '',
    ].filter(Boolean);

    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${start}`,
        `DTEND;VALUE=DATE:${end}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        ...(descParts.length ? [`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`] : []),
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//2X18 App//Tasks Export//VI',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadTasksIcs(tasks: TaskItem[]) {
  const ics = buildTasksIcsContent(tasks);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: '2X18_Deadlines.ics' });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
