'use client';

import { memo, useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import type { LessonRow } from '../../../providers/AppDataProvider';
import { key, pretty } from './calendarUtils';
import styles from './calendar.module.css';

type Props = {
  lessons: LessonRow[];
  today: string;
  colour: (name: string | null) => string;
  onOpenLesson: (lesson: LessonRow) => void;
};

export default memo(MobileAgenda);

function MobileAgenda({ lessons, today, colour, onOpenLesson }: Props) {
  const days = useMemo(() => {
    const start = new Date(`${today}T12:00:00`);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      const keyed = key(date);
      return {
        date: keyed,
        lessons: lessons
          .filter((lesson) => lesson.lesson_date === keyed)
          .sort((a, b) => a.start_time.localeCompare(b.start_time)),
      };
    }).filter((group) => group.lessons.length > 0);
  }, [lessons, today]);

  return (
    <section className={styles.mobileAgenda} aria-label="Next seven days">
      <header>
        <CalendarDays size={17} aria-hidden="true" />
        <div>
          <p>AGENDA</p>
          <h2>Next 7 days</h2>
        </div>
      </header>
      {days.length === 0 ? (
        <span className={styles.mobileAgendaEmpty}>No lessons in the next 7 days.</span>
      ) : (
        days.map((group) => (
          <div key={group.date} className={styles.mobileAgendaDay}>
            <strong>{pretty(group.date)}</strong>
            {group.lessons.map((lesson) => (
              <button
                key={lesson.id}
                onClick={() => onOpenLesson(lesson)}
                style={{ borderLeftColor: colour(lesson.teacher_name) }}
              >
                <span>
                  {lesson.start_time.slice(0, 5)}–{lesson.end_time.slice(0, 5)}
                </span>
                <b>{lesson.school}</b>
                <small>
                  {[lesson.class_name, lesson.programme].filter(Boolean).join(' · ')} ·{' '}
                  {lesson.teacher_name ?? 'Unassigned'}
                </small>
              </button>
            ))}
          </div>
        ))
      )}
    </section>
  );
}
