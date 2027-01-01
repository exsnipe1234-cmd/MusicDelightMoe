'use client';

import Link from 'next/link';
import {
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  Download,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  Plus,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useCalendarState } from './_components/useCalendarState';
import type { LessonRow } from '../../providers/AppDataProvider';
import SmartDashboard from '../components/SmartDashboard';
import CalendarView from './_components/CalendarView';
import DayPanel from './_components/DayPanel';
import LessonEditorDrawer from './_components/LessonEditorDrawer';
import QuickAddDrawer from './_components/QuickAddDrawer';
import RecurringDrawer from './_components/RecurringDrawer';
import FilterBar from './_components/FilterBar';
import BulkToolbar from './_components/BulkToolbar';
import WorkloadPanels from './_components/WorkloadPanels';
import UndoBanner from './_components/UndoBanner';
import UndoHistoryPanel from './_components/UndoHistoryPanel';
import ContextMenu from './_components/ContextMenu';
import MobileAgenda from './_components/MobileAgenda';
import { key } from './_components/calendarUtils';
import styles from './_components/calendar.module.css';

export default function CalendarPage() {
  const state = useCalendarState();

  // 7b: Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    lesson: LessonRow;
  } | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [monthStyle, setMonthStyle] = useState<'compact' | 'detailed'>(() => {
    if (typeof window === 'undefined') return 'compact';
    return window.localStorage.getItem('music-delight-month-style') === 'detailed'
      ? 'detailed'
      : 'compact';
  });

  useEffect(() => {
    document.body.classList.toggle('calendar-focus', focusMode);
    return () => document.body.classList.remove('calendar-focus');
  }, [focusMode]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setFocusMode(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const closeExportMenu = (event: React.MouseEvent<HTMLElement>) => {
    const details = event.currentTarget.closest('details');
    if (details) details.open = false;
  };

  const changeMonthStyle = (style: 'compact' | 'detailed') => {
    setMonthStyle(style);
    window.localStorage.setItem('music-delight-month-style', style);
  };

  const changeDayMaxEvents = (value: number) => {
    state.setDayMaxEvents(value);
    window.localStorage.setItem('music-delight-day-max-events', String(value));
  };

  const toggleFocus = useCallback(async () => {
    if (focusMode) {
      setFocusMode(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // The layout still exits focus mode even if the browser refuses.
        }
      }
    } else {
      setFocusMode(true);
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Fullscreen is optional; hiding the panels is the main benefit.
      }
    }
  }, [focusMode]);

  const handleContextMenu = useCallback((lesson: LessonRow, x: number, y: number) => {
    setContextMenu({ x, y, lesson });
  }, []);

  // 7a: Drag-to-create handler
  const handleSelectRange = useCallback(
    (date: string, startTime: string, endTime: string) => {
      // Open Quick Add pre-filled instead of the full editor for fast entry.
      state.openQuickAddForRange(date, startTime, endTime);
    },
    [state.openQuickAddForRange],
  );

  // 7b: Context menu actions
  const handleMoveToTomorrow = useCallback(
    (lesson: LessonRow) => {
      const tomorrow = key(new Date(Date.now() + 86400000));
      // Act on the right-clicked lesson, not on whatever happens to be selected.
      void state.updateLesson(lesson, { lesson_date: tomorrow }, 'moved');
    },
    [state.updateLesson],
  );

  const handleAssignTeacher = useCallback(
    (lesson: LessonRow, teacher: string) => {
      void state.updateLesson(lesson, { teacher_name: teacher, unavailable: false }, 'assigned');
    },
    [state.updateLesson],
  );

  return (
    <main className={styles.editorShell}>
      {!focusMode && <SmartDashboard />}
      <datalist id="calendar-school-options">
        {state.schools.map((school) => (
          <option key={school} value={school} />
        ))}
      </datalist>
      <datalist id="calendar-class-options">
        {state.classesForSchool(state.draft.school).map((className) => (
          <option key={className} value={className} />
        ))}
      </datalist>

      <header className={styles.editorHeader}>
        <div>
          <p>MOE SCHEDULE</p>
          <h1>Calendar</h1>
          <span
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            aria-live="polite"
            role={state.messageType === 'error' ? 'alert' : 'status'}
          >
            {!state.connected && (
              <span title="Live sync disconnected">
                <WifiOff size={14} style={{ color: '#fb7185', flexShrink: 0 }} />
              </span>
            )}
            {state.loading ? (
              'Loading\u2026'
            ) : (
              <>
                {state.message}
                {state.messageType === 'error' && state.failedPayload.current && (
                  <button
                    onClick={() => void state.retryFailed()}
                    style={{
                      marginLeft: 8,
                      padding: '3px 8px',
                      border: '1px solid #fb7185',
                      borderRadius: 6,
                      background: 'rgba(251,113,133,.12)',
                      color: '#fb7185',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    Retry
                  </button>
                )}
              </>
            )}
          </span>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.quickAddButton} onClick={state.openQuickAdd}>
            <Plus size={17} /> Quick add
          </button>
          <button className={styles.exportButton} onClick={() => void toggleFocus()}>
            {focusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}{' '}
            {focusMode ? 'Exit focus' : 'Focus'}
          </button>
          <button
            className={styles.exportButton}
            onClick={() => {
              state.setRecurringDraft({
                school: '',
                className: '',
                programme: '',
                startTime: '08:00',
                endTime: '09:00',
                teacher: '',
                startDate: '',
                endDate: '',
                weekdays: [],
              });
              state.setRecurringOpen(true);
            }}
          >
            <CalendarPlus size={17} /> Recurring
          </button>
          <details className={styles.exportMenu}>
            <summary className={styles.exportButton}>
              <SlidersHorizontal size={17} /> View
            </summary>
            <div className={styles.exportMenuList}>
              <span className={styles.viewLabel}>Month cards</span>
              <div className={styles.viewOptionsRow}>
                <button
                  className={monthStyle === 'compact' ? styles.viewOptionActive : undefined}
                  onClick={(event) => {
                    closeExportMenu(event);
                    changeMonthStyle('compact');
                  }}
                >
                  Compact
                </button>
                <button
                  className={monthStyle === 'detailed' ? styles.viewOptionActive : undefined}
                  onClick={(event) => {
                    closeExportMenu(event);
                    changeMonthStyle('detailed');
                  }}
                >
                  Detailed
                </button>
              </div>
              <span className={styles.viewLabel}>Max events per day</span>
              <div className={styles.viewOptionsRow}>
                {[2, 3, 4].map((value) => (
                  <button
                    key={value}
                    className={state.dayMaxEvents === value ? styles.viewOptionActive : undefined}
                    onClick={(event) => {
                      closeExportMenu(event);
                      changeDayMaxEvents(value);
                    }}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          </details>
          <details className={styles.exportMenu}>
            <summary className={styles.exportButton}>
              <Download size={17} /> Export <ChevronDown size={14} />
            </summary>
            <div className={styles.exportMenuList}>
              <button
                onClick={(event) => {
                  closeExportMenu(event);
                  state.exportCalendarIcs();
                }}
              >
                <Download size={15} /> Calendar ICS
              </button>
              <button
                onClick={(event) => {
                  closeExportMenu(event);
                  state.exportCalendarPdf();
                }}
              >
                <CalendarDays size={15} /> Calendar PDF
              </button>
              <button
                onClick={(event) => {
                  closeExportMenu(event);
                  state.exportSchedulePdf();
                }}
              >
                <List size={15} /> Schedule PDF
              </button>
              <Link href="/admin/conflicts" onClick={closeExportMenu}>
                <CalendarDays size={15} /> Conflicts
              </Link>
            </div>
          </details>
        </div>
      </header>

      <UndoBanner
        action={state.topAction}
        stackDepth={state.undoStack.length}
        undoing={state.undoing}
        onUndo={() => void state.undoLast()}
        onDismiss={state.dismissAllUndo}
        onOpenHistory={() => state.setUndoHistoryOpen(true)}
      />

      {/* 8a: Undo history panel */}
      {state.undoHistoryOpen && (
        <UndoHistoryPanel
          stack={state.undoStack}
          undoing={state.undoing}
          onUndoUpTo={(index) => void state.undoUpTo(index)}
          onDismissAll={state.dismissAllUndo}
          onClose={() => state.setUndoHistoryOpen(false)}
        />
      )}

      {!focusMode && (
      <FilterBar
        search={state.search}
        onSearchChange={state.setSearch}
        filter={state.filter}
        onFilterChange={state.setFilter}
        schoolFilter={state.schoolFilter}
        onSchoolFilterChange={state.setSchoolFilter}
        teachers={state.teachers}
        schools={state.schools}
        programmes={state.programmes}
        programmeFilter={state.programmeFilter}
        onProgrammeFilterChange={state.setProgrammeFilter}
        visibleCount={state.visible.length}
        onClear={() => {
          state.setSearch('');
          state.setFilter('all');
          state.setSchoolFilter('all');
          state.setProgrammeFilter('all');
        }}
        searchInputRef={state.searchInputRef}
      />
      )}

      <BulkToolbar
        selectedCount={state.selectedLessons.length}
        visibleCount={state.visible.length}
        allVisibleSelected={
          state.visible.length > 0 &&
          state.visible.every((lesson) => state.selectedIds.includes(lesson.id))
        }
        onSelectVisible={state.selectVisible}
        bulkDate={state.bulkDate}
        onBulkDateChange={state.setBulkDate}
        bulkStartTime={state.bulkStartTime}
        bulkEndTime={state.bulkEndTime}
        onBulkStartTimeChange={state.setBulkStartTime}
        onBulkEndTimeChange={state.setBulkEndTime}
        onSetTimes={() => void state.bulkSetTimes()}
        bulkTeacher={state.bulkTeacher}
        onBulkTeacherChange={state.setBulkTeacher}
        teachers={state.teachers}
        onMove={() => void state.bulkMove()}
        onAssign={() =>
          void state.bulkUpdate({ teacher_name: state.bulkTeacher, unavailable: false }, 'assigned')
        }
        onCancel={() => {
          if (
            !state.selectedLessons.length ||
            !window.confirm(`Cancel ${state.selectedLessons.length} selected lessons?`)
          )
            return;
          void state.bulkUpdate({ cancelled: true }, 'cancelled');
        }}
        onDelete={() => void state.bulkDelete()}
      />

      {!focusMode && (
      <WorkloadPanels
        teacherWorkload={state.workload}
        schoolWorkload={state.schoolWorkload}
        teacherMaxHours={state.teacherMaxHours}
        rangeWeeks={state.rangeWeeks}
        cancelledCount={state.cancelledCount}
        filter={state.filter}
        onTeacherFilter={(name) => state.setFilter(name)}
        onSchoolFilter={state.setSchoolFilter}
        onCancelledFilter={() => state.setFilter('cancelled')}
        teacherColour={state.colour}
        workloadCollapsed={state.workloadCollapsed}
        onToggleWorkload={() => state.setWorkloadCollapsed((v) => !v)}
        schoolWorkloadCollapsed={state.schoolWorkloadCollapsed}
        onToggleSchoolWorkload={() => state.setSchoolWorkloadCollapsed((v) => !v)}
      />
      )}

      <CalendarView
        calendarRef={state.calendarRef}
        events={state.events}
        loading={state.loading}
        mobileCalendar={state.mobileCalendar}
        nativeCalendar={state.nativeCalendar}
        dayMaxEvents={state.dayMaxEvents}
        monthStyle={monthStyle}
        onDatesSet={state.onDatesSet}
        onDateClick={state.setDay}
        onEventClick={state.openLesson}
        onEventContextMenu={handleContextMenu}
        onMove={state.move}
        onSelectRange={handleSelectRange}
      />

      {(state.mobileCalendar || state.nativeCalendar) && (
        <MobileAgenda
          lessons={state.visible}
          today={key(new Date())}
          colour={state.colour}
          onOpenLesson={state.openLesson}
        />
      )}

      {state.day && (
        <DayPanel
          day={state.day}
          dayLessons={state.dayLessons}
          onClose={() => state.setDay(null)}
          onAddLesson={state.addLesson}
          onOpenLesson={state.openLesson}
          onCopyToQuickAdd={state.copyDayLessons}
          onCopyToDates={state.copyDayToDates}
          onNavigateDay={state.navigateDay}
          teacherColour={state.colour}
        />
      )}

      {state.drawer && (
        <LessonEditorDrawer
          draft={state.draft}
          onDraftChange={state.setDraft}
          teachers={state.teachers}
          availability={state.availability}
          lessons={state.lessons}
          schoolHistory={state.schoolHistory}
          onSave={() => void state.save()}
          onDelete={() => void state.remove()}
          onDuplicate={state.duplicateLesson}
          onSaveSeries={() => void state.updateLessonSeries(state.draft)}
          onDeleteSeries={() => void state.deleteLessonSeries(state.draft.source ?? '')}
          onClose={() => state.setDrawer(false)}
        />
      )}

      {state.recurringOpen && (
        <RecurringDrawer
          draft={state.recurringDraft}
          onDraftChange={state.setRecurringDraft}
          teachers={state.teachers}
          programmes={state.programmes}
          onSave={() => void state.saveRecurring()}
          saving={state.recurringSaving}
          onClose={() => state.setRecurringOpen(false)}
        />
      )}

      {state.quickAdd && (
        <QuickAddDrawer
          quickRows={state.quickRows}
          onUpdateRow={state.updateQuickRow}
          onRemoveRow={state.removeQuickRow}
          onAddRow={state.addQuickRow}
          onSave={() => void state.saveQuickRows()}
          saving={state.quickSaving}
          onClose={() => state.setQuickAdd(false)}
          teachers={state.teachers}
          programmes={state.programmes}
          copySourceCount={state.copySourceLessons.length}
          copyDateInput={state.copyDateInput}
          onCopyDateInputChange={state.setCopyDateInput}
          onAddCopyDate={state.addCopyDate}
          copyDates={state.copyDates}
          onSaveCopies={() => void state.saveCopyDates()}
        />
      )}

      {/* 7b: Right-click context menu */}
      <ContextMenu
        state={contextMenu}
        teachers={state.teachers}
        onClose={() => setContextMenu(null)}
        onEdit={(lesson) => state.openLesson(lesson)}
        onDuplicate={(lesson) => {
          state.openLesson(lesson);
          state.duplicateLesson();
        }}
        onMoveToTomorrow={handleMoveToTomorrow}
        onAssign={handleAssignTeacher}
        onCancel={(lesson) => void state.updateLesson(lesson, { cancelled: true }, 'cancelled')}
        onDelete={(lesson) => void state.deleteLesson(lesson)}
      />
    </main>
  );
}
