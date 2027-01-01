import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LessonEditorDrawer from '../app/admin/calendar/_components/LessonEditorDrawer';
import type { Draft } from '../app/admin/calendar/_components/calendarUtils';
import type { AvailabilityRow, LessonRow } from '../app/providers/AppDataProvider';

const teachers = [
  { name: 'Ashley', color: '#d6b94c' },
  { name: 'Audrey', color: '#c77bd5' },
];

const emptyLessons: never[] = [];
const emptyAvailability: never[] = [];
const emptyHistory = new Map<string, { className: string; startTime: string; endTime: string }>();

const lessonFixture = (overrides: Partial<LessonRow> = {}): LessonRow => ({
  id: 'other-lesson',
  lesson_date: '2026-01-15',
  school: 'Tampines Primary School',
  class_name: '4IN',
  start_time: '09:30:00',
  end_time: '10:30:00',
  teacher_name: 'Ashley',
  unavailable: false,
  cancelled: false,
  ...overrides,
});

const leaveFixture: AvailabilityRow = {
  id: 'leave-1',
  teacher_name: 'Ashley',
  availability_type: 'leave',
  weekday: null,
  start_time: null,
  end_time: null,
  start_date: '2026-01-14',
  end_date: '2026-01-16',
  reason: 'Medical appointment',
};

const newDraft: Draft = {
  date: '2026-01-15',
  school: '',
  className: '',
  programme: '',
  startTime: '09:00',
  endTime: '10:00',
  teacher: '',
  unavailable: false,
  cancelled: false,
};

const editDraft: Draft = {
  id: 'lesson-1',
  date: '2026-01-15',
  school: 'Tampines Primary School',
  className: '4IN',
  programme: '',
  startTime: '09:00',
  endTime: '10:00',
  teacher: 'Ashley',
  unavailable: false,
  cancelled: false,
};

const defaultProps = {
  lessons: emptyLessons,
  availability: emptyAvailability,
  schoolHistory: emptyHistory,
  onDraftChange: vi.fn(),
  teachers,
  onSave: vi.fn(),
  onDelete: vi.fn(),
  onDuplicate: vi.fn(),
  onSaveSeries: vi.fn(),
  onDeleteSeries: vi.fn(),
  onClose: vi.fn(),
};

describe('LessonEditorDrawer', () => {
  it('renders new lesson form', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} />);
    expect(screen.getByText('NEW LESSON')).toBeInTheDocument();
    expect(screen.getByText('Add lesson')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save lesson/i })).toBeInTheDocument();
  });

  it('renders edit lesson form with school name', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={editDraft} />);
    expect(screen.getByText('EDIT LESSON')).toBeInTheDocument();
    expect(screen.getByText('Tampines Primary School')).toBeInTheDocument();
  });

  it('shows delete and duplicate buttons for existing lessons', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={editDraft} />);
    expect(screen.getByText('Delete')).toBeInTheDocument();
    expect(screen.getByText('Duplicate')).toBeInTheDocument();
  });

  it('hides delete and duplicate for new lessons', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} />);
    expect(screen.queryByText('Delete')).toBeNull();
    expect(screen.queryByText('Duplicate')).toBeNull();
  });

  it('calls onSave when save button clicked', async () => {
    const onSave = vi.fn();
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: /save lesson/i }));
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('calls onClose when backdrop clicked', async () => {
    const onClose = vi.fn();
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} onClose={onClose} />);
    const backdrop = screen.getByRole('dialog').parentElement!;
    await userEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('warns when the selected teacher is double-booked', () => {
    render(
      <LessonEditorDrawer
        {...defaultProps}
        lessons={[lessonFixture()]}
        availability={emptyAvailability}
        draft={editDraft}
      />,
    );
    expect(screen.getByText(/already has 1 overlapping lesson/i)).toBeInTheDocument();
  });

  it('warns when the selected teacher is on leave', () => {
    render(
      <LessonEditorDrawer
        {...defaultProps}
        lessons={emptyLessons}
        availability={[leaveFixture]}
        draft={editDraft}
      />,
    );
    expect(screen.getByText(/Ashley is on leave: Medical appointment/i)).toBeInTheDocument();
  });

  it('shows series actions for a recurring series', () => {
    render(
      <LessonEditorDrawer
        {...defaultProps}
        lessons={[
          lessonFixture({ id: 'other', source: 'recurring-calendar:test' }),
          lessonFixture({ id: 'other-2', source: 'recurring-calendar:test' }),
        ]}
        draft={{ ...editDraft, source: 'recurring-calendar:test' }}
      />,
    );
    expect(screen.getByText('Update future')).toBeInTheDocument();
    expect(screen.getByText('Delete series')).toBeInTheDocument();
  });

  it('renders teacher options in select', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} />);
    expect(screen.getByText('Ashley')).toBeInTheDocument();
    expect(screen.getByText('Audrey')).toBeInTheDocument();
  });

  it('has dialog role for accessibility', () => {
    render(<LessonEditorDrawer {...defaultProps} draft={newDraft} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
