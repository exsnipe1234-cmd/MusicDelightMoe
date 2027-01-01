import { describe, expect, it } from 'vitest';
import { buildIcs } from '../app/admin/calendar/_components/icsExport';
import type { LessonRow } from '../app/providers/AppDataProvider';

const lesson = (overrides: Partial<LessonRow> = {}): LessonRow => ({
  id: 'lesson-1',
  lesson_date: '2026-11-02',
  school: 'Tampines Primary School',
  class_name: '3A',
  start_time: '09:00:00',
  end_time: '10:00:00',
  teacher_name: 'Ashley',
  unavailable: false,
  cancelled: false,
  ...overrides,
});

describe('buildIcs', () => {
  it('builds a calendar with a timed event', () => {
    const ics = buildIcs([lesson()]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZID:Asia/Singapore');
    expect(ics).toContain('DTSTART;TZID=Asia/Singapore:20261102T090000');
    expect(ics).toContain('DTEND;TZID=Asia/Singapore:20261102T100000');
    expect(ics).toContain('SUMMARY:Tampines Primary School — 3A');
    expect(ics).toContain('DESCRIPTION:Teacher: Ashley');
    expect(ics).toContain('UID:lesson-1@musicdelight.sg');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('marks cancelled lessons', () => {
    const ics = buildIcs([lesson({ cancelled: true })]);
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('(cancelled)');
  });

  it('escapes commas and semicolons', () => {
    const ics = buildIcs([lesson({ school: 'A, B; C' })]);
    expect(ics).toContain('SUMMARY:A\\, B\\; C — 3A');
    expect(ics).toContain('LOCATION:A\\, B\\; C');
  });

  it('skips invalid time ranges', () => {
    const ics = buildIcs([lesson({ end_time: '08:00:00' })]);
    expect(ics).not.toContain('BEGIN:VEVENT');
  });
});
