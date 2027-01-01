import { describe, it, expect } from 'vitest';
import {
  key,
  normalizeSchool,
  displaySchoolName,
  rgba,
  flatColour,
  escapeHtml,
  mapsSchool,
  mapsUrl,
  pretty,
  blankDraft,
  blankQuickRow,
  blankRecurring,
  currentMonthRange,
  defaultTeacherColours,
  isTime,
  timeToMinutes,
  minutesToTime,
  addMinutesToTime,
  suggestLessonTimes,
  resolveLessonTimes,
  parseSelectedRange,
  nextSelection,
  weeksSpanned,
  createRecurringSeriesSource,
  isRecurringSeriesSource,
  RECURRING_SERIES_PREFIX,
} from '../app/admin/calendar/_components/calendarUtils';
import { teacherInitials } from '../app/admin/calendar/_components/teacherInitials';
import type { LessonRow } from '../app/providers/AppDataProvider';

describe('key', () => {
  it('formats a date as YYYY-MM-DD', () => {
    expect(key(new Date('2026-01-15'))).toBe('2026-01-15');
  });

  it('pads single-digit month and day', () => {
    expect(key(new Date('2026-03-05'))).toBe('2026-03-05');
  });

  it('handles year-end dates', () => {
    expect(key(new Date('2025-12-31'))).toBe('2025-12-31');
  });
});

describe('normalizeSchool', () => {
  it('lowercases and removes parentheticals', () => {
    expect(normalizeSchool('Ang Mo Kio Primary School (AMK)')).toBe('ang mo kio|primary');
  });

  it('expands "pri" to "primary school"', () => {
    expect(normalizeSchool('Tampines Pri')).toBe('tampines|primary');
  });

  it('expands "ps" to "primary school"', () => {
    expect(normalizeSchool('Hougang PS')).toBe('hougang|primary');
  });

  it('removes trailing class codes', () => {
    expect(normalizeSchool('Clementi Primary School 3A')).toBe('clementi|primary');
  });

  it('collapses multiple spaces', () => {
    expect(normalizeSchool('  River   Valley   High  ')).toBe('river valley|high');
  });

  it('strips CCA suffixes', () => {
    expect(normalizeSchool('Nan Chiau CCA')).toBe('nan chiau');
    expect(normalizeSchool('Farer Park MCCA')).toBe('farer park');
  });

  it('treats class-code variants as the same school', () => {
    expect(normalizeSchool('Chongfu School 5A')).toBe(normalizeSchool('Chongfu School'));
    expect(normalizeSchool('Rulang Pri 5A')).toBe(normalizeSchool('Rulang Primary School'));
  });

  it('treats optional school-level suffixes as the same school', () => {
    expect(normalizeSchool('Monfort Junior')).toBe(normalizeSchool('Monfort Junior School'));
    expect(normalizeSchool('Mee Toh')).toBe(normalizeSchool('Mee Toh School'));
  });
});

describe('displaySchoolName', () => {
  it('removes class codes and expands abbreviations', () => {
    expect(displaySchoolName('Rulang Pri 5A')).toBe('Rulang Primary School');
    expect(displaySchoolName('Bukit Timah PS')).toBe('Bukit Timah Primary School');
    expect(displaySchoolName('Chongfu School 5A')).toBe('Chongfu School');
  });

  it('removes CCA suffixes', () => {
    expect(displaySchoolName('Farer Park CCA')).toBe('Farer Park');
  });
});

describe('rgba', () => {
  it('converts hex to rgba with alpha', () => {
    expect(rgba('#ff0000', 0.5)).toBe('rgba(255,0,0,0.5)');
  });

  it('handles 3-digit hex', () => {
    expect(rgba('#f00', 0.3)).toBe('rgba(255,0,0,0.3)');
  });

  it('returns fallback for invalid hex', () => {
    expect(rgba('not-a-color', 0.5)).toBe('rgba(124,140,255,0.5)');
  });
});

describe('flatColour', () => {
  it('lightens a hex colour by mixing with white', () => {
    const result = flatColour('#ff0000');
    expect(result).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    // Red mixed with white should be a light pink
    const parts = result.match(/\d+/g)!.map(Number);
    expect(parts[0]).toBeGreaterThan(200); // R should be high (red + white)
    expect(parts[1]).toBeGreaterThan(200); // G should be high (white)
    expect(parts[2]).toBeGreaterThan(200); // B should be high (white)
  });

  it('returns fallback for invalid hex', () => {
    expect(flatColour('not-a-color')).toBe('#eef0ff');
  });
});

describe('escapeHtml', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
    );
  });

  it('escapes single quotes', () => {
    expect(escapeHtml("it's")).toBe('it&#39;s');
  });

  it('returns plain text unchanged', () => {
    expect(escapeHtml('Hello World')).toBe('Hello World');
  });
});

describe('mapsSchool', () => {
  it('appends "primary school" when missing', () => {
    expect(mapsSchool('Tampines')).toBe('Tampines Primary School');
  });

  it('preserves "secondary school"', () => {
    expect(mapsSchool('Clementi Secondary School')).toBe('Clementi Secondary School');
  });

  it('title-cases the result', () => {
    expect(mapsSchool('ang mo kio primary school')).toBe('Ang Mo Kio Primary School');
  });
});

describe('mapsUrl', () => {
  it('generates a Google Maps search URL with encoded school name', () => {
    const url = mapsUrl('Tampines Primary School');
    expect(url).toContain('google.com/maps/search');
    expect(url).toContain('Tampines%20Primary%20School%20Singapore');
  });
});

describe('pretty', () => {
  it('formats a date string in en-SG locale', () => {
    const result = pretty('2026-01-15');
    expect(result).toContain('January');
    expect(result).toContain('2026');
    expect(result).toContain('15');
  });
});

describe('blankDraft', () => {
  it('returns a draft with defaults', () => {
    const draft = blankDraft('2026-01-15');
    expect(draft.date).toBe('2026-01-15');
    expect(draft.school).toBe('');
    expect(draft.className).toBe('');
    expect(draft.startTime).toBe('08:00');
    expect(draft.endTime).toBe('09:00');
    expect(draft.teacher).toBe('');
    expect(draft.unavailable).toBe(false);
    expect(draft.cancelled).toBe(false);
    expect(draft.id).toBeUndefined();
  });
});

describe('blankQuickRow', () => {
  it('returns a quick row with defaults', () => {
    const row = blankQuickRow('2026-01-15', 'Ashley');
    expect(row.date).toBe('2026-01-15');
    expect(row.teacher).toBe('Ashley');
    expect(row.school).toBe('');
    expect(row.className).toBe('');
  });
});

describe('blankRecurring', () => {
  it('returns a recurring draft with Monday selected', () => {
    const draft = blankRecurring();
    expect(draft.weekdays).toEqual([1]); // Monday
    expect(draft.school).toBe('');
    expect(draft.startTime).toBe('09:00');
  });
});

describe('currentMonthRange', () => {
  it('returns the current month range', () => {
    const range = currentMonthRange();
    expect(range.view).toBe('dayGridMonth');
    expect(range.start).toMatch(/^\d{4}-\d{2}-01$/); // first of month
    expect(range.end > range.start).toBe(true);
  });
});

describe('defaultTeacherColours', () => {
  it('contains known teachers', () => {
    expect(defaultTeacherColours).toHaveProperty('ashley');
    expect(defaultTeacherColours).toHaveProperty('audrey');
    expect(defaultTeacherColours).toHaveProperty('claris');
  });

  it('all values are valid hex colours', () => {
    Object.values(defaultTeacherColours).forEach((colour) => {
      expect(colour).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });
});

const lessonFixture = (overrides: Partial<LessonRow> = {}): LessonRow => ({
  id: 'lesson-1',
  lesson_date: '2026-01-15',
  school: 'Tampines Primary School',
  class_name: '3A',
  start_time: '09:00:00',
  end_time: '10:00:00',
  teacher_name: 'Ashley',
  unavailable: false,
  cancelled: false,
  ...overrides,
});

describe('time helpers', () => {
  it('validates 24-hour HH:MM values', () => {
    expect(isTime('08:00')).toBe(true);
    expect(isTime('23:59')).toBe(true);
    expect(isTime('8:00')).toBe(false);
    expect(isTime('24:00')).toBe(false);
    expect(isTime('')).toBe(false);
    expect(isTime(null)).toBe(false);
  });

  it('converts between times and minutes', () => {
    expect(timeToMinutes('08:30')).toBe(510);
    expect(timeToMinutes('nope')).toBeNull();
    expect(minutesToTime(510)).toBe('08:30');
    expect(minutesToTime(-20)).toBe('00:00');
    expect(minutesToTime(24 * 60 + 30)).toBe('23:59');
  });

  it('adds minutes without crossing midnight', () => {
    expect(addMinutesToTime('08:00', 60)).toBe('09:00');
    expect(addMinutesToTime('23:30', 60)).toBeNull();
    expect(addMinutesToTime('00:00', -1)).toBeNull();
    expect(addMinutesToTime('bad', 60)).toBeNull();
  });
});

describe('suggestLessonTimes', () => {
  it('falls back to 08:00–09:00 when the day is empty', () => {
    expect(suggestLessonTimes([], '2026-01-15')).toEqual({
      startTime: '08:00',
      endTime: '09:00',
    });
  });

  it('continues after the latest lesson end time', () => {
    const lessons = [
      lessonFixture({ id: 'a', end_time: '11:00:00' }),
      lessonFixture({ id: 'b', end_time: '15:00:00' }),
    ];
    expect(suggestLessonTimes(lessons, '2026-01-15')).toEqual({
      startTime: '15:00',
      endTime: '16:00',
    });
  });

  it('ignores cancelled lessons and other dates', () => {
    const lessons = [
      lessonFixture({ id: 'a', end_time: '17:00:00', cancelled: true }),
      lessonFixture({ id: 'b', end_time: '18:00:00', lesson_date: '2026-01-16' }),
    ];
    expect(suggestLessonTimes(lessons, '2026-01-15')).toEqual({
      startTime: '08:00',
      endTime: '09:00',
    });
  });

  it('filters by school when one is supplied', () => {
    const lessons = [
      lessonFixture({ id: 'a', end_time: '14:00:00' }),
      lessonFixture({ id: 'b', school: 'Clementi Primary School', end_time: '17:00:00' }),
    ];
    expect(suggestLessonTimes(lessons, '2026-01-15', 'Clementi Pri')).toEqual({
      startTime: '17:00',
      endTime: '18:00',
    });
  });

  it('never wraps the suggested end past midnight', () => {
    const lessons = [lessonFixture({ end_time: '23:30:00' })];
    expect(suggestLessonTimes(lessons, '2026-01-15')).toEqual({
      startTime: '23:30',
      endTime: '23:59',
    });
  });

  it('resets to the default when the day ends at 23:59', () => {
    const lessons = [lessonFixture({ end_time: '23:59:00' })];
    expect(suggestLessonTimes(lessons, '2026-01-15')).toEqual({
      startTime: '08:00',
      endTime: '09:00',
    });
  });
});

describe('resolveLessonTimes', () => {
  it('keeps an explicit valid range', () => {
    expect(resolveLessonTimes([], '2026-01-15', '10:00', '11:30')).toEqual({
      startTime: '10:00',
      endTime: '11:30',
    });
  });

  it('uses the suggested slot for all-day selections', () => {
    expect(resolveLessonTimes([], '2026-01-15', '', '')).toEqual({
      startTime: '08:00',
      endTime: '09:00',
    });
  });

  it('repairs a reversed range instead of creating an invalid lesson', () => {
    expect(resolveLessonTimes([], '2026-01-15', '11:00', '10:00')).toEqual({
      startTime: '11:00',
      endTime: '12:00',
    });
  });

  it('clamps a late start to 23:59', () => {
    expect(resolveLessonTimes([], '2026-01-15', '23:30', '')).toEqual({
      startTime: '23:30',
      endTime: '23:59',
    });
  });
});

describe('parseSelectedRange', () => {
  it('extracts date and times from a timed selection', () => {
    expect(parseSelectedRange('2026-01-15T09:00:00', '2026-01-15T10:30:00')).toEqual({
      date: '2026-01-15',
      startTime: '09:00',
      endTime: '10:30',
    });
  });

  it('treats a month-view all-day selection as having no times', () => {
    expect(parseSelectedRange('2026-01-15', '2026-01-16')).toEqual({
      date: '2026-01-15',
      startTime: '',
      endTime: '',
    });
  });

  it('rejects reversed or malformed ranges', () => {
    expect(parseSelectedRange('2026-01-15T11:00:00', '2026-01-15T10:00:00')).toEqual({
      date: '2026-01-15',
      startTime: '',
      endTime: '',
    });
    expect(parseSelectedRange('not-a-date', 'nope')).toEqual({
      date: 'not-a-date',
      startTime: '',
      endTime: '',
    });
  });
});

describe('nextSelection', () => {
  it('adds all visible ids', () => {
    expect(nextSelection(['a'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('clears visible ids when every visible row is selected', () => {
    expect(nextSelection(['a', 'b', 'c'], ['b', 'c'])).toEqual(['a']);
  });

  it('keeps ids that are not currently visible', () => {
    expect(nextSelection(['x'], ['a'])).toEqual(['x', 'a']);
    expect(nextSelection(['x'], [])).toEqual(['x']);
  });

  it('does not duplicate ids', () => {
    expect(nextSelection(['a'], ['a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('weeksSpanned', () => {
  it('counts a single day as one week', () => {
    expect(weeksSpanned('2026-11-02', '2026-11-03')).toBe(1);
  });

  it('counts a Monday-to-Sunday range as one week', () => {
    expect(weeksSpanned('2026-11-02', '2026-11-09')).toBe(1);
  });

  it('counts a full month grid across its calendar weeks', () => {
    expect(weeksSpanned('2026-11-01', '2026-12-01')).toBe(6);
  });

  it('falls back to one week for invalid dates', () => {
    expect(weeksSpanned('nope', '2026-11-03')).toBe(1);
  });
});

describe('recurring series source', () => {
  it('creates a unique tagged source', () => {
    const first = createRecurringSeriesSource();
    const second = createRecurringSeriesSource();
    expect(first.startsWith(RECURRING_SERIES_PREFIX)).toBe(true);
    expect(first).not.toBe(second);
    expect(isRecurringSeriesSource(first)).toBe(true);
  });

  it('does not treat legacy or manual rows as series', () => {
    expect(isRecurringSeriesSource('recurring-calendar')).toBe(false);
    expect(isRecurringSeriesSource('manual')).toBe(false);
    expect(isRecurringSeriesSource(undefined)).toBe(false);
  });
});

describe('teacherInitials', () => {
  it('returns initials for a two-word name', () => {
    expect(teacherInitials('Shi Yi')).toBe('SY');
  });

  it('returns first two letters for a single-word name', () => {
    expect(teacherInitials('Ashley')).toBe('AS');
  });

  it('returns ? for null', () => {
    expect(teacherInitials(null)).toBe('?');
  });

  it('returns ? for Unassigned', () => {
    expect(teacherInitials('Unassigned')).toBe('?');
  });

  it('uses first and last name for multi-word names', () => {
    expect(teacherInitials('Siew Lynn Tan')).toBe('ST');
  });
});
