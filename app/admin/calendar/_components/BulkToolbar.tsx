'use client';

import { memo } from 'react';
import type { TeacherRow } from '../../../providers/AppDataProvider';
import styles from './calendar.module.css';

type Props = {
  selectedCount: number;
  visibleCount: number;
  allVisibleSelected?: boolean;
  onSelectVisible: () => void;
  bulkDate: string;
  onBulkDateChange: (value: string) => void;
  bulkTeacher: string;
  onBulkTeacherChange: (value: string) => void;
  teachers: TeacherRow[];
  onMove: () => void;
  onAssign: () => void;
  onCancel: () => void;
  onDelete: () => void;
};

function BulkToolbar({
  selectedCount,
  visibleCount,
  allVisibleSelected,
  onSelectVisible,
  bulkDate,
  onBulkDateChange,
  bulkTeacher,
  onBulkTeacherChange,
  teachers,
  onMove,
  onAssign,
  onCancel,
  onDelete,
}: Props) {
  if (visibleCount === 0) return null;

  if (selectedCount === 0) {
    return (
      <section className={styles.bulkToolbar} aria-label="Bulk operations">
        <label>
          <input type="checkbox" checked={false} onChange={onSelectVisible} />
          Select visible lessons ({visibleCount})
        </label>
        <span className={styles.bulkHint}>Select lessons to enable bulk actions</span>
      </section>
    );
  }

  return (
    <section className={styles.bulkToolbar} aria-label="Bulk operations">
      <label>
        <input
          type="checkbox"
          checked={allVisibleSelected ?? (visibleCount > 0 && selectedCount === visibleCount)}
          onChange={onSelectVisible}
        />
        Select visible lessons
      </label>
      <strong aria-live="polite">{selectedCount} selected</strong>
      <input
        type="date"
        value={bulkDate}
        onChange={(event) => onBulkDateChange(event.target.value)}
        aria-label="Move selected lessons to date"
      />
      <button onClick={onMove}>Move</button>
      <select
        value={bulkTeacher}
        onChange={(event) => onBulkTeacherChange(event.target.value)}
        aria-label="Assign selected lessons to teacher"
      >
        <option value="">Assign teacher...</option>
        {teachers.map((teacher) => (
          <option key={teacher.name}>{teacher.name}</option>
        ))}
      </select>
      <button disabled={!bulkTeacher} onClick={onAssign}>
        Assign
      </button>
      <button onClick={onCancel}>Cancel classes</button>
      <button className={styles.dangerAction} onClick={onDelete}>
        Delete
      </button>
    </section>
  );
}

export default memo(BulkToolbar);
