import type { LessonRow } from '../../../providers/AppDataProvider';

const pad = (value: number) => String(value).padStart(2, '0');

const escapeText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

const utcStamp = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

const localStamp = (date: string, time: string) =>
  `${date.replace(/-/g, '')}T${time.slice(0, 5).replace(':', '')}00`;

/** Fold long content lines at 74 characters, as required by RFC 5545. */
const foldLine = (line: string): string => {
  if (line.length <= 74) return line;
  const parts = [line.slice(0, 74)];
  let rest = line.slice(74);
  while (rest.length) {
    parts.push(` ${rest.slice(0, 73)}`);
    rest = rest.slice(73);
  }
  return parts.join('\r\n');
};

export function buildIcs(lessons: LessonRow[], calendarName = 'Music Delight Calendar'): string {
  const generatedAt = new Date();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Music Delight//MOE Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Singapore',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:SGT',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  for (const lesson of lessons) {
    const start = lesson.start_time.slice(0, 5);
    const end = lesson.end_time.slice(0, 5);
    if (!start || !end || end <= start) continue;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${lesson.id}@musicdelight.sg`,
      `DTSTAMP:${utcStamp(generatedAt)}`,
      `DTSTART;TZID=Asia/Singapore:${localStamp(lesson.lesson_date, start)}`,
      `DTEND;TZID=Asia/Singapore:${localStamp(lesson.lesson_date, end)}`,
      `SUMMARY:${escapeText(
        `${lesson.school} — ${[lesson.class_name, lesson.programme].filter(Boolean).join(' · ') || 'Lesson'}`,
      )}`,
      `LOCATION:${escapeText(lesson.school)}`,
      `DESCRIPTION:${escapeText(
        `Teacher: ${lesson.teacher_name ?? 'Unassigned'}${lesson.cancelled ? ' (cancelled)' : ''}`,
      )}`,
      `STATUS:${lesson.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

export function downloadIcs(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
