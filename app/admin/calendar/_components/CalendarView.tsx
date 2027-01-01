'use client';

import { memo, useCallback, useEffect, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import type { DatesSetArg, EventChangeArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import { MapPin } from 'lucide-react';
import type { LessonRow } from '../../../providers/AppDataProvider';
import { mapsUrl, parseSelectedRange, rgba } from './calendarUtils';
import { teacherInitials } from './teacherInitials';
import styles from './calendar.module.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SKELETON_DAYS = Array.from({ length: 35 });

type Props = {
  calendarRef: React.Ref<FullCalendar>;
  events: EventInput[];
  loading: boolean;
  mobileCalendar: boolean;
  nativeCalendar: boolean;
  dayMaxEvents: number;
  monthStyle: 'compact' | 'detailed';
  onDatesSet: (arg: DatesSetArg) => void;
  onDateClick: (date: string) => void;
  onEventClick: (lesson: LessonRow) => void;
  onEventContextMenu: (lesson: LessonRow, x: number, y: number) => void;
  onMove: (arg: EventChangeArg) => Promise<void>;
  onSelectRange: (date: string, startTime: string, endTime: string) => void;
};

export default memo(CalendarView);

function CalendarView({
  calendarRef,
  events,
  loading,
  mobileCalendar,
  nativeCalendar,
  dayMaxEvents,
  monthStyle,
  onDatesSet,
  onDateClick,
  onEventClick,
  onEventContextMenu,
  onMove,
  onSelectRange,
}: Props) {
  // Never swap FullCalendar out for the skeleton after the first load: doing so
  // remounts it at "today" and loses the month the user navigated to.
  const hasMounted = useRef(false);
  useEffect(() => {
    if (!loading) hasMounted.current = true;
  }, [loading]);

  const eventContent = useCallback(
    (arg: { event: { extendedProps: LessonRow }; view: { type: string } }) => {
      const lesson = arg.event.extendedProps;
      const month = arg.view.type === 'dayGridMonth';
      const initials = teacherInitials(lesson.teacher_name);
      const teacherName = lesson.teacher_name ?? 'Unassigned';
      const lessonLabel = [lesson.class_name, lesson.programme].filter(Boolean).join(' · ');
      const shortLabel = lesson.class_name || lesson.programme || '';
      const title = `${lesson.school} \u00b7 ${lessonLabel || 'Lesson'} \u00b7 ${teacherName}`;
      return month ? monthStyle === 'compact' ? (
        <div className="eventCard compact" title={title}>
          <span className="eventTime">{lesson.start_time.slice(0, 5)}</span>
          <span className="eventCompactMain">
            <strong>{lesson.school}</strong>
            {shortLabel && <span className="eventCompactClass">{shortLabel}</span>}
          </span>
          <span className="teacherBadge" aria-hidden="true">
            {initials}
          </span>
        </div>
      ) : (
        <div className="eventCard compact" title={title}>
          <span>{lesson.start_time.slice(0, 5)}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}>
            <strong
              style={{
                flex: 1,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {lesson.school}
            </strong>
            <a
              href={mapsUrl(lesson.school)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              style={{ flexShrink: 0, color: 'inherit', opacity: 0.65, display: 'flex' }}
              aria-label={`Open ${lesson.school} in Google Maps`}
            >
              <MapPin size={10} aria-hidden="true" />
            </a>
          </span>
          <small style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span className="teacherBadge" aria-hidden="true">
              {initials}
            </span>
            {lessonLabel ? `${lessonLabel} · ${teacherName}` : teacherName}
          </small>
        </div>
      ) : (
        <div className="eventCard detailed">
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <strong>{lesson.school}</strong>
            <a
              href={mapsUrl(lesson.school)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              style={{ color: 'inherit', opacity: 0.65, display: 'flex' }}
              aria-label={`Open ${lesson.school} in Google Maps`}
            >
              <MapPin size={11} aria-hidden="true" />
            </a>
          </span>
          <span>{lessonLabel || 'Lesson'}</span>
          <small style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span className="teacherBadge" aria-hidden="true">
              {initials}
            </span>
            {lesson.start_time.slice(0, 5)}–{lesson.end_time.slice(0, 5)} · {teacherName}
          </small>
        </div>
      );
    },
    [monthStyle],
  );

  const eventDidMount = useCallback(
    (info: {
      event: { extendedProps: Record<string, unknown> };
      el: HTMLElement;
      view: { type: string };
    }) => {
      const color = info.event.extendedProps.teacherColour as string | undefined;
      if (color) {
        if (info.view.type === 'dayGridMonth') {
          info.el.style.setProperty('background-color', rgba(color, 0.2), 'important');
          info.el.style.setProperty('border-color', 'transparent', 'important');
          info.el.style.setProperty('border-left', `4px solid ${color}`, 'important');
        } else {
          info.el.style.setProperty('background-color', color, 'important');
        }
        info.el.style.setProperty('color', '#111827', 'important');
      }
      // 7b: Right-click context menu. Keep a reference so it can be removed
      // when FullCalendar reuses the element, otherwise listeners pile up.
      const onContextMenu = (event: Event) => {
        const mouseEvent = event as MouseEvent;
        mouseEvent.preventDefault();
        onEventContextMenu(
          info.event.extendedProps as unknown as LessonRow,
          mouseEvent.clientX,
          mouseEvent.clientY,
        );
      };
      const element = info.el as HTMLElement & { __moeContextMenu?: EventListener };
      if (element.__moeContextMenu) {
        element.removeEventListener('contextmenu', element.__moeContextMenu);
      }
      element.addEventListener('contextmenu', onContextMenu);
      element.__moeContextMenu = onContextMenu;
    },
    [onEventContextMenu],
  );

  const eventWillUnmount = useCallback((info: { el: HTMLElement }) => {
    const element = info.el as HTMLElement & { __moeContextMenu?: EventListener };
    if (element.__moeContextMenu) {
      element.removeEventListener('contextmenu', element.__moeContextMenu);
      delete element.__moeContextMenu;
    }
  }, []);

  const handleDateClick = useCallback(
    (arg: DateClickArg) => onDateClick(arg.dateStr.slice(0, 10)),
    [onDateClick],
  );

  const handleEventClick = useCallback(
    (arg: { event: { extendedProps: unknown } }) =>
      onEventClick(arg.event.extendedProps as LessonRow),
    [onEventClick],
  );

  // 7a: Drag-to-create — extract date and times from the selected range
  const handleSelect = useCallback(
    (arg: { startStr: string; endStr: string }) => {
      const range = parseSelectedRange(arg.startStr, arg.endStr);
      onSelectRange(range.date, range.startTime, range.endTime);
    },
    [onSelectRange],
  );

  return (
    <section className={styles.calendarCard} aria-label="Lesson calendar">
      {loading && events.length === 0 && !hasMounted.current ? (
        <div className={styles.skeletonGrid} role="status" aria-label="Loading calendar">
          {WEEKDAYS.map((day) => (
            <div key={day} className={styles.skeletonHeader}>
              {day}
            </div>
          ))}
          {SKELETON_DAYS.map((_, i) => (
            <div key={i} className={styles.skeletonDay}>
              <div className={styles.skeletonDayNum} />
              <div className={styles.skeletonEvent} />
              <div className={styles.skeletonEvent} />
            </div>
          ))}
        </div>
      ) : (
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right:
              mobileCalendar || nativeCalendar
                ? 'dayGridMonth,timeGridDay'
                : 'dayGridMonth,timeGridWeek,timeGridDay',
          }}
          buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day' }}
          editable
          selectable
          height="auto"
          fixedWeekCount={false}
          showNonCurrentDates={false}
          dayMaxEvents={dayMaxEvents}
          lazyFetching
          events={events}
          datesSet={onDatesSet}
          dateClick={handleDateClick}
          eventClick={handleEventClick}
          eventDrop={onMove}
          eventResize={onMove}
          eventContent={eventContent}
          eventDidMount={eventDidMount}
          eventWillUnmount={eventWillUnmount}
          select={handleSelect}
          selectMinDistance={5}
          nowIndicator
          slotMinTime="06:00:00"
          slotMaxTime="22:00:00"
        />
      )}
    </section>
  );
}
