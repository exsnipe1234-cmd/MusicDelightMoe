import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MobileAgenda from '../app/admin/calendar/_components/MobileAgenda';
import type { LessonRow } from '../app/providers/AppDataProvider';

const lesson = (overrides: Partial<LessonRow> = {}): LessonRow => ({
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

const colour = () => '#d6b94c';

describe('MobileAgenda', () => {
  it('renders lessons in the next seven days', () => {
    render(
      <MobileAgenda
        lessons={[lesson()]}
        today="2026-01-15"
        colour={colour}
        onOpenLesson={vi.fn()}
      />,
    );
    expect(screen.getByText('Next 7 days')).toBeInTheDocument();
    expect(screen.getByText('Tampines Primary School')).toBeInTheDocument();
    expect(screen.getByText('3A · Ashley')).toBeInTheDocument();
  });

  it('shows an empty state when nothing is upcoming', () => {
    render(
      <MobileAgenda
        lessons={[lesson({ lesson_date: '2026-02-01' })]}
        today="2026-01-15"
        colour={colour}
        onOpenLesson={vi.fn()}
      />,
    );
    expect(screen.getByText('No lessons in the next 7 days.')).toBeInTheDocument();
  });

  it('opens a lesson when clicked', async () => {
    const onOpenLesson = vi.fn();
    render(
      <MobileAgenda
        lessons={[lesson()]}
        today="2026-01-15"
        colour={colour}
        onOpenLesson={onOpenLesson}
      />,
    );
    await userEvent.click(screen.getByText('Tampines Primary School'));
    expect(onOpenLesson).toHaveBeenCalledWith(lesson());
  });
});
