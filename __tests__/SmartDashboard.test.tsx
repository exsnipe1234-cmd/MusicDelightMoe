import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SmartDashboard from '../app/admin/components/SmartDashboard';

const summary = {
  today: '2026-01-15',
  counts: {
    lessonsToday: 4,
    teachersWorking: 3,
    schoolsToday: 2,
    conflictsToday: 0,
    pendingRequests: 1,
    openReplacements: 0,
    unassignedTomorrow: 1,
  },
  unavailableTomorrow: [],
  suggestions: [],
  alertCounts: { unassigned: 1, conflicts: 0, requests: 1, replacements: 0 },
  alerts: { unassigned: [], conflicts: [], requests: [], replacements: [] },
};

const jsonResponse = (body: unknown) => ({ ok: true, json: async () => body });

describe('SmartDashboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('renders a cached summary immediately while refreshing', () => {
    sessionStorage.setItem(
      'music-delight-dashboard-summary',
      JSON.stringify({ savedAt: Date.now(), data: summary }),
    );
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<SmartDashboard />);

    expect(screen.getByText('Lessons today')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('keeps the last successful summary when a refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(summary))
      .mockRejectedValueOnce(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);
    render(<SmartDashboard />);

    expect(await screen.findByText('Lessons today')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /refresh/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('network down');
    expect(screen.getByText('Lessons today')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('shows an error and a retry action when the first load fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<SmartDashboard />);

    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
