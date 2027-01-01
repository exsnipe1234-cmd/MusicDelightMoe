'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import FullCalendar from '@fullcalendar/react';
import type { DatesSetArg, EventChangeArg } from '@fullcalendar/core';
import { createClient } from '../../../../utils/supabase/client';
import { LessonRow, useAppData } from '../../../providers/AppDataProvider';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { openPrintPreview, buildCalendarPdfBody, buildSchedulePdfBody } from './PdfExport';
import { buildIcs, downloadIcs } from './icsExport';
import {
  type Draft,
  type Range,
  type QuickRow,
  type UndoAction,
  type RecurringDraft,
  type NativeWindow,
  blankDraft,
  blankQuickRow,
  blankRecurring,
  key,
  currentMonthRange,
  normalizeSchool,
  displaySchoolName,
  defaultTeacherColours,
  DEFAULT_PROGRAMMES,
  colourFromName,
  isTime,
  nextSelection,
  resolveLessonTimes,
  weeksSpanned,
  createRecurringSeriesSource,
  isRecurringSeriesSource,
} from './calendarUtils';

const MAX_UNDO = 20;
const RETRY_DELAYS = [1000, 2000, 4000];
const DAY_MAX_EVENTS_KEY = 'music-delight-day-max-events';

async function withRetry<T>(fn: () => Promise<T>, delays: number[] = RETRY_DELAYS): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i <= delays.length; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < delays.length) await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
  throw lastError;
}

function tempId(): string {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useCalendarState() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const requestId = useRef(0);
  const calendarRef = useRef<FullCalendar | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const {
    teachers,
    availability,
    ensureReferences,
    getLessons,
    upsertCachedLesson,
    removeCachedLesson,
  } = useAppData();

  // ── State ──
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('Loading calendar\u2026');
  const [messageType, setMessageType] = useState<'info' | 'error'>('info');
  const [range, setRange] = useState<Range>(currentMonthRange);
  // Latest view range, updated before React commits so stale loads can be ignored.
  const rangeRef = useRef(range);
  const [filter, setFilter] = useState('all');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => blankDraft());
  const [quickAdd, setQuickAdd] = useState(false);
  const [quickRows, setQuickRows] = useState<QuickRow[]>([]);
  const [quickSaving, setQuickSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTeacher, setBulkTeacher] = useState('');
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recurringDraft, setRecurringDraft] = useState<RecurringDraft>(blankRecurring);
  const [recurringSaving, setRecurringSaving] = useState(false);
  const [bulkDate, setBulkDate] = useState(key(new Date()));
  const [bulkStartTime, setBulkStartTime] = useState('08:00');
  const [bulkEndTime, setBulkEndTime] = useState('09:00');
  const [copySourceLessons, setCopySourceLessons] = useState<LessonRow[]>([]);
  const [copyDateInput, setCopyDateInput] = useState(key(new Date()));
  const [copyDates, setCopyDates] = useState<string[]>([]);
  const [mobileCalendar, setMobileCalendar] = useState(false);
  const [nativeCalendar, setNativeCalendar] = useState(false);
  const [connected, setConnected] = useState(true);
  const [workloadCollapsed, setWorkloadCollapsed] = useState(false);
  const [schoolWorkloadCollapsed, setSchoolWorkloadCollapsed] = useState(false);
  const [undoHistoryOpen, setUndoHistoryOpen] = useState(false);
  const [dayMaxEvents, setDayMaxEvents] = useState(() => {
    if (typeof window === 'undefined') return 3;
    const stored = window.localStorage.getItem(DAY_MAX_EVENTS_KEY);
    const parsed = stored ? Number(stored) : NaN;
    return Number.isFinite(parsed) && parsed >= 2 && parsed <= 6 ? parsed : 3;
  });
  const failedPayload = useRef<(() => Promise<void>) | null>(null);
  // Mirror of the undo stack so sequential undos (and undo-to-index) always
  // read the latest stack instead of a stale render closure.
  const undoStackRef = useRef<UndoAction[]>([]);
  const undoingRef = useRef(false);
  const filtersInitialized = useRef(false);

  // ── Helpers ──
  const pushUndo = useCallback((action: UndoAction) => {
    setUndoStack((prev) => {
      const next = [action, ...prev].slice(0, MAX_UNDO);
      undoStackRef.current = next;
      return next;
    });
  }, []);

  const showError = useCallback((msg: string, retry?: () => Promise<void>) => {
    setMessage(msg);
    setMessageType('error');
    failedPayload.current = retry ?? null;
  }, []);

  const showInfo = useCallback((msg: string) => {
    setMessage(msg);
    setMessageType('info');
    failedPayload.current = null;
  }, []);

  // ── Auth & Data Loading ──
  useEffect(() => {
    void (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.replace('/login');
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role,active')
        .eq('id', sessionData.session.user.id)
        .single();
      if (!profile?.active || profile.role !== 'admin') {
        router.replace(profile?.role === 'teacher' ? '/teacher' : '/login');
        return;
      }
      try {
        await ensureReferences();
      } catch (error) {
        showError(error instanceof Error ? error.message : 'Could not load teachers.');
      }
    })();
  }, [ensureReferences, router, supabase, showError]);

  const loadRange = useCallback(
    async (next: Range, force = false, background = false) => {
      const id = ++requestId.current;
      const requestedStart = next.start;
      const requestedEnd = next.end;
      const isStillCurrent = () =>
        rangeRef.current.start === requestedStart && rangeRef.current.end === requestedEnd;
      if (!background) setLoading(true);
      try {
        const rows: LessonRow[] = await withRetry(() => getLessons(next, force));
        if (id !== requestId.current || !isStillCurrent()) return;
        setLessons(rows);
        // Drop selections that no longer exist in the loaded range.
        setSelectedIds((current) => {
          const existing = new Set(rows.map((row) => row.id));
          const kept = current.filter((selectedId) => existing.has(selectedId));
          return kept.length === current.length ? current : kept;
        });
        if (!background) showInfo(`${rows.length} lessons loaded for this view.`);
      } catch (error) {
        if (id !== requestId.current || !isStillCurrent()) return;
        showError(
          `Could not load calendar: ${error instanceof Error ? error.message : 'Unknown error'}`,
          () => loadRange(next, true),
        );
      } finally {
        if (id === requestId.current && !background && isStillCurrent()) setLoading(false);
      }
    },
    [getLessons, showError, showInfo],
  );

  useEffect(() => {
    void loadRange(range);
  }, [range, loadRange]);

  // ── Real-time sync ──
  // The channel is created once and reuses the latest range from rangeRef.
  useEffect(() => {
    const channel = supabase
      .channel('admin-calendar-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lessons' }, () => {
        void loadRange(rangeRef.current, true, true);
      })
      .subscribe((status: string) => {
        setConnected(status === 'SUBSCRIBED');
        if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          showError('Live sync disconnected. Changes may not appear in real time.', () =>
            loadRange(rangeRef.current, true),
          );
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadRange, supabase, showError]);

  // ── Side effects ──

  // 3a: Persist filters to sessionStorage so they survive navigation.
  // Skip the first pass so restoration can read the previous values first.
  useEffect(() => {
    if (typeof window === 'undefined' || !filtersInitialized.current) return;
    sessionStorage.setItem('calendar-filter', filter);
  }, [filter]);
  useEffect(() => {
    if (typeof window === 'undefined' || !filtersInitialized.current) return;
    sessionStorage.setItem('calendar-school-filter', schoolFilter);
  }, [schoolFilter]);
  useEffect(() => {
    if (typeof window === 'undefined' || !filtersInitialized.current) return;
    sessionStorage.setItem('calendar-search', search);
  }, [search]);
  useEffect(() => {
    if (typeof window === 'undefined' || !filtersInitialized.current) return;
    sessionStorage.setItem('calendar-programme-filter', programmeFilter);
  }, [programmeFilter]);

  // Restore filters from the URL first, then sessionStorage. A teacher filter
  // waits for the teacher list so it can be validated.
  useEffect(() => {
    if (typeof window === 'undefined' || filtersInitialized.current) return;
    const params = new URLSearchParams(window.location.search);
    const urlFilter = params.get('filter');
    const urlSchool = params.get('school');
    const urlProgramme = params.get('programme');
    const urlSearch = params.get('search');
    const needsTeacherList = Boolean(
      urlFilter && urlFilter !== 'unassigned' && urlFilter !== 'cancelled',
    );
    if (needsTeacherList && !teachers.length) return;

    if (
      urlFilter &&
      (urlFilter === 'unassigned' ||
        urlFilter === 'cancelled' ||
        teachers.some((teacher) => teacher.name === urlFilter))
    ) {
      setFilter(urlFilter);
    } else if (!urlFilter) {
      const stored = sessionStorage.getItem('calendar-filter');
      if (stored) setFilter(stored);
    }

    if (urlSchool) {
      setSchoolFilter(urlSchool);
    } else {
      const storedSchool = sessionStorage.getItem('calendar-school-filter');
      if (storedSchool) setSchoolFilter(storedSchool);
    }

    if (urlProgramme) {
      setProgrammeFilter(urlProgramme);
    } else {
      const storedProgramme = sessionStorage.getItem('calendar-programme-filter');
      if (storedProgramme) setProgrammeFilter(storedProgramme);
    }

    if (urlSearch) {
      setSearch(urlSearch);
    } else {
      const storedSearch = sessionStorage.getItem('calendar-search');
      if (storedSearch) setSearch(storedSearch);
    }

    filtersInitialized.current = true;
  }, [teachers]);

  // Keep the URL shareable and back-button friendly.
  useEffect(() => {
    if (typeof window === 'undefined' || !filtersInitialized.current) return;
    const params = new URLSearchParams(window.location.search);
    if (filter === 'all') params.delete('filter');
    else params.set('filter', filter);
    if (schoolFilter === 'all') params.delete('school');
    else params.set('school', schoolFilter);
    if (programmeFilter === 'all') params.delete('programme');
    else params.set('programme', programmeFilter);
    if (search.trim()) params.set('search', search);
    else params.delete('search');

    const query = params.toString();
    const next = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, '', next);
  }, [filter, schoolFilter, programmeFilter, search]);

  // A filter restored from a previous session may point at a deleted teacher.
  useEffect(() => {
    if (!teachers.length) return;
    if (
      filter !== 'all' &&
      filter !== 'unassigned' &&
      filter !== 'cancelled' &&
      !teachers.some((teacher) => teacher.name === filter)
    ) {
      setFilter('all');
    }
  }, [teachers, filter]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const update = () => setMobileCalendar(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const capacitor = (window as NativeWindow).Capacitor;
    setNativeCalendar(
      Boolean(
        capacitor?.isNativePlatform?.() ||
        window.localStorage.getItem('music-delight-native-app') === '1',
      ),
    );
  }, []);

  useEffect(() => {
    if (mobileCalendar || nativeCalendar) calendarRef.current?.getApi().changeView('timeGridDay');
  }, [mobileCalendar, nativeCalendar]);

  // ── Derived State ──
  const schools = useMemo(() => {
    const labels = new Map<string, string>();
    for (const lesson of lessons) {
      if (!lesson.school) continue;
      const key = normalizeSchool(lesson.school);
      const display = displaySchoolName(lesson.school) || lesson.school;
      const current = labels.get(key);
      // Prefer the most descriptive variant (e.g. "Monfort Junior School").
      if (!current || display.length > current.length) labels.set(key, display);
    }
    return [...labels.values()].sort((a, b) => a.localeCompare(b));
  }, [lessons]);

  const programmes = useMemo(
    () =>
      Array.from(
        new Set([
          ...DEFAULT_PROGRAMMES,
          ...lessons
            .map((lesson) => lesson.programme?.trim())
            .filter((programme): programme is string => Boolean(programme)),
        ]),
      ).sort((a, b) => a.localeCompare(b)),
    [lessons],
  );

  const classesForSchool = useCallback(
    (school: string) => {
      const nKey = normalizeSchool(school);
      return Array.from(
        new Set(
          lessons
            .filter((lesson) => normalizeSchool(lesson.school) === nKey)
            .map((lesson) => lesson.class_name)
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b));
    },
    [lessons],
  );

  const colour = useCallback((name: string | null) => {
    return defaultTeacherColours[name?.trim().toLowerCase() ?? ''] ?? colourFromName(name);
  }, []);

  // 3c: Quick-fill history — most recent class/duration per school
  const schoolHistory = useMemo(() => {
    const map = new Map<string, { className: string; startTime: string; endTime: string }>();
    // Process in reverse so the most recent entry wins
    for (let i = lessons.length - 1; i >= 0; i--) {
      const lesson = lessons[i];
      const key = normalizeSchool(lesson.school);
      if (!map.has(key)) {
        map.set(key, {
          className: lesson.class_name,
          startTime: lesson.start_time.slice(0, 5),
          endTime: lesson.end_time.slice(0, 5),
        });
      }
    }
    return map;
  }, [lessons]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return lessons.filter(
      (lesson) =>
        (filter === 'cancelled'
          ? lesson.cancelled
          : !lesson.cancelled &&
            (filter === 'all' ||
              (filter === 'unassigned' ? !lesson.teacher_name : lesson.teacher_name === filter))) &&
        (schoolFilter === 'all' ||
          normalizeSchool(lesson.school) === normalizeSchool(schoolFilter)) &&
        (programmeFilter === 'all' ||
          (lesson.programme ?? '').toLowerCase() === programmeFilter.toLowerCase()) &&
        (!query ||
          `${lesson.school} ${lesson.class_name} ${lesson.programme ?? ''} ${lesson.teacher_name ?? 'unassigned'}`
            .toLowerCase()
            .includes(query)),
    );
  }, [lessons, filter, schoolFilter, programmeFilter, search]);

  const selectedLessons = useMemo(
    () => lessons.filter((lesson) => selectedIds.includes(lesson.id)),
    [lessons, selectedIds],
  );

  const events = useMemo(
    () =>
      visible.map((lesson) => {
        const teacherColour = lesson.cancelled ? '#f87171' : colour(lesson.teacher_name);
        return {
          id: lesson.id,
          title: lesson.school,
          start: `${lesson.lesson_date}T${lesson.start_time.slice(0, 5)}`,
          end: `${lesson.lesson_date}T${lesson.end_time.slice(0, 5)}`,
          backgroundColor: teacherColour,
          borderColor: teacherColour,
          textColor: '#111827',
          extendedProps: { ...lesson, teacherColour },
        };
      }),
    [visible, colour],
  );

  const workload = useMemo(() => {
    const map = new Map<string, { count: number; hours: number }>();
    lessons
      .filter((lesson) => !lesson.cancelled)
      .forEach((lesson) => {
        const name = lesson.teacher_name ?? 'Unassigned';
        const entry = map.get(name) ?? { count: 0, hours: 0 };
        const [sh, sm] = lesson.start_time.slice(0, 5).split(':').map(Number);
        const [eh, em] = lesson.end_time.slice(0, 5).split(':').map(Number);
        const duration = Math.max(0, eh * 60 + em - sh * 60 - sm) / 60;
        entry.count += 1;
        entry.hours += duration;
        map.set(name, entry);
      });
    return [...map.entries()]
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count);
  }, [lessons]);

  // 8c: Teacher max hours lookup
  const teacherMaxHours = useMemo(() => {
    const map = new Map<string, number>();
    teachers.forEach((t) => {
      if (t.max_weekly_hours != null) map.set(t.name, t.max_weekly_hours);
    });
    return map;
  }, [teachers]);

  const schoolWorkload = useMemo(() => {
    const groups = new Map<string, { name: string; count: number }>();
    lessons
      .filter((lesson) => !lesson.cancelled)
      .forEach((lesson) => {
        const group = normalizeSchool(lesson.school);
        const display = displaySchoolName(lesson.school) || lesson.school;
        const current = groups.get(group);
        groups.set(group, {
          name: current && current.name.length >= display.length ? current.name : display,
          count: (current?.count ?? 0) + 1,
        });
      });
    return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [lessons]);

  const cancelledCount = useMemo(
    () => lessons.filter((lesson) => lesson.cancelled).length,
    [lessons],
  );

  const dayLessons = useMemo(
    () =>
      day
        ? visible
            .filter((lesson) => lesson.lesson_date === day)
            .sort((a, b) => a.start_time.localeCompare(b.start_time))
        : [],
    [day, visible],
  );

  const exportRange = useMemo(
    () =>
      range.view === 'dayGridMonth'
        ? { start: range.currentStart, end: range.currentEnd }
        : { start: range.start, end: range.end },
    [range],
  );

  // Teacher caps are weekly, so comparisons must scale to the visible range.
  const rangeWeeks = useMemo(() => weeksSpanned(range.start, range.end), [range.start, range.end]);

  const exportLessons = useMemo(
    () =>
      visible.filter(
        (lesson) => lesson.lesson_date >= exportRange.start && lesson.lesson_date < exportRange.end,
      ),
    [visible, exportRange],
  );

  // ── CRUD Operations ──
  const openLesson = useCallback((lesson: LessonRow) => {
    setDraft({
      id: lesson.id,
      date: lesson.lesson_date,
      school: lesson.school,
      className: lesson.class_name,
      programme: lesson.programme ?? '',
      startTime: lesson.start_time.slice(0, 5),
      endTime: lesson.end_time.slice(0, 5),
      teacher: lesson.teacher_name ?? '',
      unavailable: lesson.unavailable,
      cancelled: lesson.cancelled,
      source: lesson.source,
    });
    setDay(null);
    setDrawer(true);
  }, []);

  const addLesson = useCallback(
    (date: string, startTime?: string, endTime?: string) => {
      // Smart time suggestion: the latest end time already booked that day,
      // falling back to 08:00–09:00. All-day selections get the same fallback.
      const times = resolveLessonTimes(lessons, date, startTime, endTime);
      setDraft(blankDraft(date, times.startTime, times.endTime));
      setDay(null);
      setDrawer(true);
    },
    [lessons],
  );

  const onDatesSet = useCallback((arg: DatesSetArg) => {
    const next = {
      start: key(arg.start),
      end: key(arg.end),
      view: arg.view.type,
      currentStart: key(arg.view.currentStart),
      currentEnd: key(arg.view.currentEnd),
    };
    // Update the ref immediately so a realtime event that arrives before the
    // next render reloads the range the user is actually looking at.
    rangeRef.current = next;
    setRange((current) =>
      current.start === next.start &&
      current.end === next.end &&
      current.view === next.view &&
      current.currentStart === next.currentStart &&
      current.currentEnd === next.currentEnd
        ? current
        : next,
    );
  }, []);

  const applyLessonTimeChange = useCallback(
    async (lesson: LessonRow, date: string, start: string, end: string): Promise<boolean> => {
      const before = lesson;
      const optimistic: LessonRow = {
        ...lesson,
        lesson_date: date,
        start_time: start,
        end_time: end,
      };
      setLessons((current) => current.map((l) => (l.id === lesson.id ? optimistic : l)));
      upsertCachedLesson(optimistic);

      const { data, error } = await supabase
        .from('lessons')
        .update({ lesson_date: date, start_time: start, end_time: end })
        .eq('id', lesson.id)
        .select()
        .single();
      if (error) {
        setLessons((current) => current.map((l) => (l.id === lesson.id ? before : l)));
        upsertCachedLesson(before);
        // Retry with the captured values — the dragged event has already been
        // reverted, so passing the original change argument again would not work.
        showError(`Could not move lesson: ${error.message}`, async () => {
          await applyLessonTimeChange(lesson, date, start, end);
        });
        return false;
      }
      const saved = (data as LessonRow | null) ?? optimistic;
      setLessons((current) => current.map((l) => (l.id === lesson.id ? saved : l)));
      upsertCachedLesson(saved);
      pushUndo({
        label: 'moved',
        mode: 'update',
        before: [before],
        after: [saved],
        timestamp: Date.now(),
      });
      showInfo('Lesson moved and saved.');
      return true;
    },
    [pushUndo, showError, showInfo, supabase, upsertCachedLesson],
  );

  const move = async (arg: EventChangeArg) => {
    const startDate = arg.event.start;
    const endDate = arg.event.end;
    const moved = lessons.find((lesson) => lesson.id === arg.event.id);
    const start = startDate?.toTimeString().slice(0, 5) ?? '';
    const end = endDate?.toTimeString().slice(0, 5) ?? '';
    if (!startDate || !endDate || !moved || !isTime(start) || !isTime(end) || end <= start) {
      arg.revert();
      if (moved) showError('Lessons must end after they start.');
      return;
    }
    const ok = await applyLessonTimeChange(moved, key(startDate), start, end);
    if (!ok) arg.revert();
  };

  const save = async () => {
    if (!draft.school.trim() || (!draft.className.trim() && !draft.programme.trim())) {
      showError('Choose a school and either a class or a programme before saving.');
      return;
    }
    if (!draft.date) {
      showError('Choose a lesson date before saving.');
      return;
    }
    if (!isTime(draft.startTime) || !isTime(draft.endTime) || draft.endTime <= draft.startTime) {
      showError('Enter a valid time range — the end must be after the start.');
      return;
    }
    const isUpdate = Boolean(draft.id);
    const before = isUpdate ? lessons.find((l) => l.id === draft.id) : undefined;
    const payload = {
      lesson_date: draft.date,
      school: draft.school.trim(),
      class_name: draft.className.trim(),
      programme: draft.programme.trim() || null,
      start_time: draft.startTime,
      end_time: draft.endTime,
      teacher_name: draft.teacher || null,
      unavailable: draft.unavailable,
      cancelled: draft.cancelled,
      source: draft.source ?? (isUpdate ? 'manual' : 'calendar-editor'),
    };

    const optimisticId = isUpdate ? draft.id! : tempId();
    const optimistic: LessonRow = {
      id: optimisticId,
      lesson_date: payload.lesson_date,
      school: payload.school,
      class_name: payload.class_name,
      programme: payload.programme,
      start_time: payload.start_time,
      end_time: payload.end_time,
      teacher_name: payload.teacher_name,
      unavailable: payload.unavailable,
      cancelled: payload.cancelled,
      source: payload.source,
    };
    const previousLessons = lessons;
    setLessons((current) => {
      const next = current.filter((l) => l.id !== optimisticId);
      next.push(optimistic);
      return next.sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      );
    });
    upsertCachedLesson(optimistic);
    setDrawer(false);

    const result = isUpdate
      ? await supabase.from('lessons').update(payload).eq('id', draft.id).select().single()
      : await supabase.from('lessons').insert(payload).select().single();

    if (result.error) {
      setLessons(previousLessons);
      if (!isUpdate) removeCachedLesson(optimisticId);
      showError(result.error.message, () => save());
      return;
    }
    const saved = result.data as LessonRow;
    setLessons((current) => {
      const next = current.filter((l) => l.id !== optimisticId);
      next.push(saved);
      return next.sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      );
    });
    upsertCachedLesson(saved);
    if (optimisticId !== saved.id) removeCachedLesson(optimisticId);
    pushUndo({
      label: isUpdate ? 'updated' : 'added',
      mode: isUpdate ? 'update' : 'insert',
      before: before ? [before] : [],
      after: [saved],
      timestamp: Date.now(),
    });
    showInfo(saved.cancelled ? 'Lesson cancelled.' : 'Lesson saved.');
  };

  const remove = async () => {
    if (!draft.id || !window.confirm('Delete this lesson?')) return;
    const before = lessons.find((l) => l.id === draft.id);
    if (!before) return;

    const previousLessons = lessons;
    setLessons((current) => current.filter((l) => l.id !== draft.id));
    removeCachedLesson(draft.id!);
    setDrawer(false);

    const { error } = await supabase.from('lessons').delete().eq('id', draft.id);
    if (error) {
      setLessons(previousLessons);
      upsertCachedLesson(before);
      showError(error.message, () => remove());
      return;
    }
    pushUndo({
      label: 'deleted',
      mode: 'delete',
      before: [before],
      after: [],
      timestamp: Date.now(),
    });
    showInfo('Lesson deleted.');
  };

  const setSelection = useCallback(
    (id: string) =>
      setSelectedIds((current) =>
        current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
      ),
    [],
  );

  const selectVisible = useCallback(
    () => setSelectedIds((current) => nextSelection(current, visible.map((lesson) => lesson.id))),
    [visible],
  );

  const updateLessons = useCallback(
    async (
      targets: LessonRow[],
      changes: Partial<LessonRow>,
      label: string,
    ): Promise<boolean> => {
      if (!targets.length) return false;
      const ids = targets.map((lesson) => lesson.id);
      const previous = targets;

      setLessons((current) =>
        current.map((lesson) => (ids.includes(lesson.id) ? { ...lesson, ...changes } : lesson)),
      );

      const { data, error } = await supabase
        .from('lessons')
        .update(changes)
        .in('id', ids)
        .select();
      if (error) {
        // Roll back and retry with the explicit rows we tried to change, so a
        // retry still works after the selection has been cleared.
        setLessons((current) =>
          current.map((lesson) => previous.find((item) => item.id === lesson.id) ?? lesson),
        );
        showError(`Could not ${label.toLowerCase()}: ${error.message}`, async () => {
          await updateLessons(previous, changes, label);
        });
        return false;
      }

      const updated = (data ?? []) as LessonRow[];
      const after = updated.length
        ? updated
        : previous.map((lesson) => ({ ...lesson, ...changes }));
      setLessons((current) =>
        current.map((lesson) => after.find((item) => item.id === lesson.id) ?? lesson),
      );
      after.forEach(upsertCachedLesson);
      pushUndo({ label, mode: 'update', before: previous, after, timestamp: Date.now() });
      showInfo(`${after.length} lesson${after.length === 1 ? '' : 's'} ${label.toLowerCase()}.`);
      return true;
    },
    [pushUndo, showError, showInfo, supabase, upsertCachedLesson],
  );

  /** Update exactly one lesson — used by the right-click menu. */
  const updateLesson = useCallback(
    (lesson: LessonRow, changes: Partial<LessonRow>, label: string) =>
      updateLessons([lesson], changes, label),
    [updateLessons],
  );

  /** Delete exactly one lesson without going through the editor drawer. */
  const deleteLesson = useCallback(
    async (lesson: LessonRow): Promise<boolean> => {
      if (!window.confirm(`Delete the ${lesson.school} · ${lesson.class_name} lesson?`)) {
        return false;
      }
      setLessons((current) => current.filter((item) => item.id !== lesson.id));
      removeCachedLesson(lesson.id);

      const { error } = await supabase.from('lessons').delete().eq('id', lesson.id);
      if (error) {
        setLessons((current) =>
          current.some((item) => item.id === lesson.id)
            ? current
            : [...current, lesson].sort(
                (a, b) =>
                  a.lesson_date.localeCompare(b.lesson_date) ||
                  a.start_time.localeCompare(b.start_time),
              ),
        );
        upsertCachedLesson(lesson);
        showError(`Could not delete lesson: ${error.message}`, async () => {
          await deleteLesson(lesson);
        });
        return false;
      }
      pushUndo({
        label: 'deleted',
        mode: 'delete',
        before: [lesson],
        after: [],
        timestamp: Date.now(),
      });
      showInfo('Lesson deleted.');
      return true;
    },
    [pushUndo, removeCachedLesson, showError, showInfo, supabase, upsertCachedLesson],
  );

  /** Delete every lesson that belongs to the same recurring series. */
  const deleteLessonSeries = useCallback(
    async (source: string): Promise<boolean> => {
      if (!isRecurringSeriesSource(source)) return false;
      const targets = lessons.filter((lesson) => lesson.source === source);
      if (!targets.length) return false;
      if (!window.confirm(`Delete all ${targets.length} lessons in this recurring series?`)) {
        return false;
      }

      setLessons((current) => current.filter((lesson) => lesson.source !== source));
      targets.forEach((lesson) => removeCachedLesson(lesson.id));

      const { error } = await supabase.from('lessons').delete().eq('source', source);
      if (error) {
        setLessons((current) =>
          [
            ...current,
            ...targets.filter((lesson) => !current.some((item) => item.id === lesson.id)),
          ].sort(
            (a, b) =>
              a.lesson_date.localeCompare(b.lesson_date) ||
              a.start_time.localeCompare(b.start_time),
          ),
        );
        targets.forEach(upsertCachedLesson);
        showError(`Could not delete series: ${error.message}`, async () => {
          await deleteLessonSeries(source);
        });
        return false;
      }

      pushUndo({
        label: 'deleted series',
        mode: 'delete',
        before: targets,
        after: [],
        timestamp: Date.now(),
      });
      showInfo(`${targets.length} series lessons deleted.`);
      return true;
    },
    [lessons, pushUndo, removeCachedLesson, showError, showInfo, supabase, upsertCachedLesson],
  );

  /** Apply the editor fields to this lesson and every later lesson in the series. */
  const updateLessonSeries = useCallback(
    async (target: Draft): Promise<boolean> => {
      if (!isRecurringSeriesSource(target.source)) return false;
      if (!target.school.trim() || !target.className.trim()) {
        showError('Choose a school and class before updating the series.');
        return false;
      }
      if (!isTime(target.startTime) || !isTime(target.endTime) || target.endTime <= target.startTime) {
        showError('Enter a valid time range — the end must be after the start.');
        return false;
      }
      const targets = lessons.filter(
        (lesson) => lesson.source === target.source && lesson.lesson_date >= target.date,
      );
      if (!targets.length) {
        showError('No series lessons found from this date onward.');
        return false;
      }
      if (!window.confirm(`Update ${targets.length} series lessons from ${target.date} onward?`)) {
        return false;
      }

      const ok = await updateLessons(
        targets,
        {
          school: target.school.trim(),
          class_name: target.className.trim(),
          programme: target.programme.trim() || null,
          start_time: target.startTime,
          end_time: target.endTime,
          teacher_name: target.teacher || null,
          unavailable: target.unavailable,
          cancelled: target.cancelled,
        },
        'updated in series',
      );
      if (ok) setDrawer(false);
      return ok;
    },
    [lessons, showError, updateLessons],
  );

  const bulkUpdate = async (changes: Partial<LessonRow>, label: string) => {
    const targets = selectedLessons;
    if (!targets.length) return;
    const ids = new Set(targets.map((lesson) => lesson.id));
    const ok = await updateLessons(targets, changes, label);
    if (ok) setSelectedIds((current) => current.filter((id) => !ids.has(id)));
  };

  const bulkMove = async () => {
    if (!selectedLessons.length || !bulkDate) return;
    await bulkUpdate({ lesson_date: bulkDate }, 'moved');
  };

  const bulkSetTimes = async () => {
    if (!selectedLessons.length) return;
    if (!isTime(bulkStartTime) || !isTime(bulkEndTime) || bulkEndTime <= bulkStartTime) {
      showError('Choose a valid bulk time range — the end must be after the start.');
      return;
    }
    await bulkUpdate({ start_time: bulkStartTime, end_time: bulkEndTime }, 'retimed');
  };

  const bulkDelete = async () => {
    if (
      !selectedLessons.length ||
      !window.confirm(`Delete ${selectedLessons.length} selected lessons?`)
    )
      return;
    const before = selectedLessons;
    const ids = before.map((lesson) => lesson.id);
    const idSet = new Set(ids);

    setLessons((current) => current.filter((lesson) => !idSet.has(lesson.id)));
    ids.forEach(removeCachedLesson);

    const { error } = await supabase.from('lessons').delete().in('id', ids);
    if (error) {
      setLessons((current) =>
        [
          ...current,
          ...before.filter((lesson) => !current.some((item) => item.id === lesson.id)),
        ].sort(
          (a, b) =>
            a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
        ),
      );
      before.forEach(upsertCachedLesson);
      showError(`Could not delete lessons: ${error.message}`, () => bulkDelete());
      return;
    }
    setSelectedIds((current) => current.filter((id) => !idSet.has(id)));
    pushUndo({ label: 'deleted', mode: 'delete', before, after: [], timestamp: Date.now() });
    showInfo(`${before.length} lessons deleted.`);
  };

  const undoLast = useCallback(async (): Promise<boolean> => {
    if (undoingRef.current) return false;
    const action = undoStackRef.current[0];
    if (!action) return false;
    undoingRef.current = true;
    setUndoing(true);
    let error: { message: string } | null = null;
    try {
      if (action.mode === 'update') {
        const result = await Promise.all(
          action.before.map((lesson) =>
            supabase
              .from('lessons')
              .update({
                lesson_date: lesson.lesson_date,
                school: lesson.school,
                class_name: lesson.class_name,
                programme: lesson.programme ?? null,
                start_time: lesson.start_time,
                end_time: lesson.end_time,
                teacher_name: lesson.teacher_name,
                unavailable: lesson.unavailable,
                cancelled: lesson.cancelled,
                source: lesson.source,
              })
              .eq('id', lesson.id),
          ),
        );
        error =
          result.find((item: { error: { message: string } | null }) => item.error)?.error ?? null;
      } else if (action.mode === 'delete') {
        const result = await supabase.from('lessons').insert(action.before);
        error = result.error;
      } else {
        const result = await supabase
          .from('lessons')
          .delete()
          .in(
            'id',
            action.after.map((lesson) => lesson.id),
          );
        error = result.error;
      }
    } catch (err) {
      error = { message: err instanceof Error ? err.message : 'Unknown error' };
    }

    if (error) {
      undoingRef.current = false;
      setUndoing(false);
      showError(`Undo failed: ${error.message}`, async () => {
        await undoLast();
      });
      return false;
    }

    setLessons((current) => {
      if (action.mode === 'delete')
        return [...current, ...action.before].sort(
          (a, b) =>
            a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
        );
      if (action.mode === 'insert')
        return current.filter((l) => !action.after.some((item) => item.id === l.id));
      return current.map((l) => action.before.find((item) => item.id === l.id) ?? l);
    });
    action.before.forEach(upsertCachedLesson);
    // Pop the latest action from the ref and state together so a loop of
    // undos never repeats the same action from a stale closure.
    undoStackRef.current = undoStackRef.current.slice(1);
    setUndoStack(undoStackRef.current);
    showInfo('Last change undone.');
    undoingRef.current = false;
    setUndoing(false);
    return true;
  }, [showError, showInfo, supabase, upsertCachedLesson]);

  const dismissAllUndo = useCallback(() => {
    undoStackRef.current = [];
    setUndoStack([]);
  }, []);

  // 8a: Undo up to a specific action (undoes that action + all newer ones)
  const undoUpTo = useCallback(
    async (index: number) => {
      const count = Math.min(index + 1, undoStackRef.current.length);
      let undone = 0;
      for (let i = 0; i < count; i++) {
        if (!(await undoLast())) break;
        undone += 1;
      }
      if (undone > 0 && undone === count) {
        showInfo(`${undone} change${undone === 1 ? '' : 's'} undone.`);
      }
    },
    [showInfo, undoLast],
  );

  const saveRecurring = async () => {
    if (
      !recurringDraft.school.trim() ||
      (!recurringDraft.className.trim() && !recurringDraft.programme.trim()) ||
      !recurringDraft.weekdays.length ||
      recurringDraft.endDate < recurringDraft.startDate
    ) {
      showError(
        'Complete the recurring lesson details, choose at least one weekday, and check the date range.',
      );
      return;
    }
    if (
      !isTime(recurringDraft.startTime) ||
      !isTime(recurringDraft.endTime) ||
      recurringDraft.endTime <= recurringDraft.startTime
    ) {
      showError('The recurring end time must be after the start time.');
      return;
    }
    const rows: Array<{
      lesson_date: string;
      school: string;
      class_name: string;
      programme: string | null;
      start_time: string;
      end_time: string;
      teacher_name: string | null;
      unavailable: boolean;
      cancelled: boolean;
      source: string;
    }> = [];
    const seriesSource = createRecurringSeriesSource();
    const cursor = new Date(`${recurringDraft.startDate}T12:00:00`);
    const end = new Date(`${recurringDraft.endDate}T12:00:00`);
    while (cursor <= end) {
      if (recurringDraft.weekdays.includes(cursor.getDay()))
        rows.push({
          lesson_date: key(cursor),
          school: recurringDraft.school.trim(),
          class_name: recurringDraft.className.trim(),
          programme: recurringDraft.programme.trim() || null,
          start_time: recurringDraft.startTime,
          end_time: recurringDraft.endTime,
          teacher_name: recurringDraft.teacher || null,
          unavailable: false,
          cancelled: false,
          source: seriesSource,
        });
      cursor.setDate(cursor.getDate() + 1);
    }
    if (!rows.length) {
      showError('No selected weekdays fall inside this date range.');
      return;
    }

    const tempRows: LessonRow[] = rows.map((r) => ({ id: tempId(), ...r }));
    const previousLessons = lessons;
    setLessons((current) =>
      [...current, ...tempRows].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach(upsertCachedLesson);
    setRecurringSaving(true);
    setRecurringOpen(false);

    const { data, error } = await supabase.from('lessons').insert(rows).select();
    setRecurringSaving(false);
    if (error) {
      setLessons(previousLessons);
      tempRows.forEach((r) => removeCachedLesson(r.id));
      showError(`Could not create recurring lessons: ${error.message}`, () => saveRecurring());
      return;
    }
    const saved = (data ?? []) as LessonRow[];
    setLessons((current) =>
      [...current.filter((l) => !tempRows.some((t) => t.id === l.id)), ...saved].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach((r) => removeCachedLesson(r.id));
    saved.forEach(upsertCachedLesson);
    pushUndo({
      label: 'added recurring lessons',
      mode: 'insert',
      before: [],
      after: saved,
      timestamp: Date.now(),
    });
    setRecurringDraft(blankRecurring());
    showInfo(`${saved.length} recurring lessons added.`);
  };

  const openQuickAdd = () => {
    const teacher =
      filter !== 'all' && filter !== 'unassigned' && filter !== 'cancelled' ? filter : '';
    setQuickRows([blankQuickRow(day ?? key(new Date()), teacher)]);
    setQuickAdd(true);
  };

  /** Open Quick Add pre-filled from a dragged/clicked empty time slot. */
  const openQuickAddForRange = (date: string, startTime: string, endTime: string) => {
    const teacher =
      filter !== 'all' && filter !== 'unassigned' && filter !== 'cancelled' ? filter : '';
    const times = resolveLessonTimes(lessons, date, startTime, endTime);
    setQuickRows([
      {
        id: Date.now(),
        date,
        startTime: times.startTime,
        endTime: times.endTime,
        school: '',
        className: '',
        programme: '',
        teacher,
      },
    ]);
    setQuickAdd(true);
  };

  const copyDayLessons = () => {
    if (!day || !dayLessons.length) return;
    setQuickRows(
      dayLessons.map((lesson, index) => ({
        id: Date.now() + index,
        date: day,
        startTime: lesson.start_time.slice(0, 5),
        endTime: lesson.end_time.slice(0, 5),
        school: lesson.school,
        className: lesson.class_name,
        programme: lesson.programme ?? '',
        teacher: lesson.teacher_name ?? '',
      })),
    );
    setQuickAdd(true);
  };

  const copyDayToDates = () => {
    if (!day || !dayLessons.length) return;
    setCopySourceLessons(dayLessons);
    setCopyDates([]);
    setCopyDateInput(day);
    setQuickAdd(true);
  };

  const addCopyDate = () => {
    if (copyDateInput && !copyDates.includes(copyDateInput))
      setCopyDates((current) => [...current, copyDateInput].sort());
  };

  const saveCopyDates = async () => {
    if (!copySourceLessons.length || !copyDates.length) return;
    const payload = copyDates.flatMap((date) =>
      copySourceLessons.map((lesson) => ({
        lesson_date: date,
        school: lesson.school,
        class_name: lesson.class_name,
        programme: lesson.programme ?? null,
        start_time: lesson.start_time,
        end_time: lesson.end_time,
        teacher_name: lesson.teacher_name,
        unavailable: false,
        cancelled: false,
        source: 'calendar-copy',
      })),
    );
    const tempRows: LessonRow[] = payload.map((r) => ({ id: tempId(), ...r }));
    const previousLessons = lessons;
    setLessons((current) =>
      [...current, ...tempRows].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach(upsertCachedLesson);
    setQuickSaving(true);

    const { data, error } = await supabase.from('lessons').insert(payload).select();
    setQuickSaving(false);
    if (error) {
      setLessons(previousLessons);
      tempRows.forEach((r) => removeCachedLesson(r.id));
      showError(`Could not copy lessons: ${error.message}`, () => saveCopyDates());
      return;
    }
    const saved = (data ?? []) as LessonRow[];
    setLessons((current) =>
      [...current.filter((l) => !tempRows.some((t) => t.id === l.id)), ...saved].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach((r) => removeCachedLesson(r.id));
    saved.forEach(upsertCachedLesson);
    pushUndo({
      label: 'copied lessons',
      mode: 'insert',
      before: [],
      after: saved,
      timestamp: Date.now(),
    });
    setCopySourceLessons([]);
    setCopyDates([]);
    setQuickRows([]);
    setQuickAdd(false);
    showInfo(`${saved.length} lesson copies added.`);
  };

  const duplicateLesson = () => {
    // A duplicate starts a new record, not a new member of a recurring series.
    setDraft((current) => ({ ...current, id: undefined, source: undefined }));
    setDrawer(true);
  };

  const navigateDay = useCallback((direction: -1 | 1) => {
    setDay((current) => {
      if (!current) return current;
      const d = new Date(`${current}T12:00:00`);
      d.setDate(d.getDate() + direction);
      return key(d);
    });
  }, []);

  const closeAll = useCallback(() => {
    setDay(null);
    setDrawer(false);
    setQuickAdd(false);
    setRecurringOpen(false);
  }, []);

  useKeyboardShortcuts({
    onQuickAdd: openQuickAdd,
    onUndo: () => {
      void undoLast();
    },
    onCloseAll: closeAll,
    calendarRef,
    searchInputRef,
  });

  const addQuickRow = () => {
    const last = quickRows[quickRows.length - 1];
    setQuickRows((current) => [
      ...current,
      blankQuickRow(
        last?.date ?? day ?? key(new Date()),
        last?.teacher ??
          (filter !== 'all' && filter !== 'unassigned' && filter !== 'cancelled' ? filter : ''),
      ),
    ]);
  };

  const updateQuickRow = (id: number, patch: Partial<QuickRow>) =>
    setQuickRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const removeQuickRow = (id: number) =>
    setQuickRows((current) => current.filter((row) => row.id !== id));

  const saveQuickRows = async () => {
    if (!quickRows.length) return;
    if (
      quickRows.some(
        (row) => !row.school.trim() || (!row.className.trim() && !row.programme.trim()),
      )
    ) {
      showError('Complete the school and either a class or programme for every lesson.');
      return;
    }
    if (
      quickRows.some(
        (row) => !isTime(row.startTime) || !isTime(row.endTime) || row.endTime <= row.startTime,
      )
    ) {
      showError('Every quick-add lesson needs a valid time range — end must be after start.');
      return;
    }
    const payload = quickRows.map((row) => ({
      lesson_date: row.date,
      school: row.school.trim(),
      class_name: row.className.trim(),
      programme: row.programme.trim() || null,
      start_time: row.startTime,
      end_time: row.endTime,
      teacher_name: row.teacher || null,
      unavailable: false,
      cancelled: false,
      source: 'calendar-editor',
    }));
    const tempRows: LessonRow[] = payload.map((r) => ({ id: tempId(), ...r }));
    const previousLessons = lessons;
    setLessons((current) =>
      [...current, ...tempRows].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach(upsertCachedLesson);
    setQuickSaving(true);

    const { data, error } = await supabase.from('lessons').insert(payload).select();
    setQuickSaving(false);
    if (error) {
      setLessons(previousLessons);
      tempRows.forEach((r) => removeCachedLesson(r.id));
      showError(`Could not save quick add: ${error.message}`, () => saveQuickRows());
      return;
    }
    const saved = (data ?? []) as LessonRow[];
    setLessons((current) =>
      [...current.filter((l) => !tempRows.some((t) => t.id === l.id)), ...saved].sort(
        (a, b) =>
          a.lesson_date.localeCompare(b.lesson_date) || a.start_time.localeCompare(b.start_time),
      ),
    );
    tempRows.forEach((r) => removeCachedLesson(r.id));
    saved.forEach(upsertCachedLesson);
    pushUndo({
      label: 'added quick lessons',
      mode: 'insert',
      before: [],
      after: saved,
      timestamp: Date.now(),
    });
    setQuickRows([]);
    setQuickAdd(false);
    showInfo(`${saved.length} lessons added.`);
  };

  const retryFailed = async () => {
    if (failedPayload.current) {
      const fn = failedPayload.current;
      failedPayload.current = null;
      await fn();
    }
  };

  // ── PDF Export ──
  const exportCalendarPdf = () => {
    if (!exportLessons.length) {
      showError('There are no visible lessons to export.');
      return;
    }
    const body = buildCalendarPdfBody(exportLessons, exportRange, colour);
    openPrintPreview(
      filter === 'all'
        ? 'Music Delight Calendar'
        : filter === 'unassigned'
          ? 'Unassigned Lessons Calendar'
          : filter === 'cancelled'
            ? 'Cancelled Classes Calendar'
            : `${filter} Calendar`,
      body,
      true,
      exportRange,
      exportLessons,
      showInfo,
    );
  };

  const exportSchedulePdf = () => {
    if (!exportLessons.length) {
      showError('There are no visible lessons to export.');
      return;
    }
    const body = buildSchedulePdfBody(exportLessons, colour);
    openPrintPreview(
      'Music Delight Teacher Schedule PDF',
      body,
      false,
      exportRange,
      exportLessons,
      showInfo,
    );
  };

  const exportCalendarIcs = () => {
    if (!exportLessons.length) {
      showError('There are no visible lessons to export.');
      return;
    }
    const name =
      filter === 'all'
        ? 'Music Delight Calendar'
        : filter === 'unassigned'
          ? 'Unassigned Lessons'
          : filter === 'cancelled'
            ? 'Cancelled Classes'
            : `${filter} Calendar`;
    const filename = `music-delight-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}`;
    downloadIcs(filename, buildIcs(exportLessons, name));
    showInfo('Calendar ICS downloaded.');
  };

  const topAction = undoStack[0] ?? null;

  return {
    // Refs
    calendarRef,
    searchInputRef,

    // State
    teachers,
    availability,
    lessons,
    loading,
    message,
    messageType,
    range,
    filter,
    schoolFilter,
    programmeFilter,
    search,
    day,
    drawer,
    draft,
    quickAdd,
    quickRows,
    quickSaving,
    selectedIds,
    bulkTeacher,
    undoStack,
    undoing,
    recurringOpen,
    recurringDraft,
    recurringSaving,
    bulkDate,
    bulkStartTime,
    bulkEndTime,
    copySourceLessons,
    copyDateInput,
    copyDates,
    mobileCalendar,
    nativeCalendar,
    connected,
    dayMaxEvents,
    failedPayload,
    topAction,
    workloadCollapsed,
    schoolWorkloadCollapsed,
    undoHistoryOpen,

    // Derived
    schools,
    programmes,
    classesForSchool,
    schoolHistory,
    colour,
    visible,
    selectedLessons,
    events,
    workload,
    schoolWorkload,
    teacherMaxHours,
    cancelledCount,
    dayLessons,
    exportRange,
    exportLessons,
    rangeWeeks,

    // Setters
    setFilter,
    setSchoolFilter,
    setProgrammeFilter,
    setSearch,
    setDay,
    setDrawer,
    setDraft,
    setQuickAdd,
    setQuickRows,
    setBulkTeacher,
    setBulkDate,
    setBulkStartTime,
    setBulkEndTime,
    setCopyDateInput,
    setRecurringOpen,
    setRecurringDraft,
    setDayMaxEvents,
    setWorkloadCollapsed,
    setSchoolWorkloadCollapsed,
    setUndoHistoryOpen,

    // Actions
    openLesson,
    addLesson,
    onDatesSet,
    move,
    save,
    remove,
    setSelection,
    selectVisible,
    updateLesson,
    deleteLesson,
    deleteLessonSeries,
    updateLessonSeries,
    bulkUpdate,
    bulkMove,
    bulkSetTimes,
    bulkDelete,
    undoLast,
    undoUpTo,
    dismissAllUndo,
    saveRecurring,
    openQuickAdd,
    openQuickAddForRange,
    copyDayLessons,
    copyDayToDates,
    addCopyDate,
    saveCopyDates,
    duplicateLesson,
    navigateDay,
    closeAll,
    addQuickRow,
    updateQuickRow,
    removeQuickRow,
    saveQuickRows,
    retryFailed,
    exportCalendarPdf,
    exportSchedulePdf,
    exportCalendarIcs,
  };
}
