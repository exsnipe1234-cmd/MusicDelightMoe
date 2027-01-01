'use client';

import { memo } from 'react';
import { Search } from 'lucide-react';
import type { TeacherRow } from '../../../providers/AppDataProvider';
import styles from './calendar.module.css';

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  schoolFilter: string;
  onSchoolFilterChange: (value: string) => void;
  teachers: TeacherRow[];
  schools: string[];
  programmes: string[];
  programmeFilter: string;
  onProgrammeFilterChange: (value: string) => void;
  visibleCount: number;
  onClear: () => void;
  searchInputRef?: React.Ref<HTMLInputElement>;
};

function FilterBar({
  search,
  onSearchChange,
  filter,
  onFilterChange,
  schoolFilter,
  onSchoolFilterChange,
  teachers,
  schools,
  programmes,
  programmeFilter,
  onProgrammeFilterChange,
  visibleCount,
  onClear,
  searchInputRef,
}: Props) {
  return (
    <section className={styles.filterBar} aria-label="Calendar filters">
      <div className={styles.searchBox}>
        <Search size={17} aria-hidden="true" />
        <input
          ref={searchInputRef}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search school, class or teacher"
          aria-label="Search lessons"
        />
      </div>
      <select
        value={filter}
        onChange={(event) => onFilterChange(event.target.value)}
        aria-label="Filter by teacher"
      >
        <option value="all">All teachers</option>
        <option value="unassigned">Unassigned</option>
        <option value="cancelled">Cancelled classes</option>
        {teachers.map((teacher) => (
          <option key={teacher.name}>{teacher.name}</option>
        ))}
      </select>
      <select
        value={schoolFilter}
        onChange={(event) => onSchoolFilterChange(event.target.value)}
        aria-label="Filter by school"
      >
        <option value="all">All schools</option>
        {schools.map((school) => (
          <option key={school}>{school}</option>
        ))}
      </select>
      <button onClick={onClear} aria-label="Clear all filters">
        Clear
      </button>
      <span aria-live="polite">{visibleCount} lessons</span>
      <div className={styles.programmeFilters} role="group" aria-label="Filter by programme">
        <button
          className={programmeFilter === 'all' ? styles.programmeChipActive : styles.programmeChip}
          onClick={() => onProgrammeFilterChange('all')}
        >
          All programmes
        </button>
        {programmes.map((programme) => (
          <button
            key={programme}
            className={
              programmeFilter === programme ? styles.programmeChipActive : styles.programmeChip
            }
            onClick={() => onProgrammeFilterChange(programme)}
          >
            {programme}
          </button>
        ))}
      </div>
    </section>
  );
}

export default memo(FilterBar);
