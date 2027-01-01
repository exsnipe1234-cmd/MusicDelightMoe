'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Loader2,
  RefreshCw,
  Repeat2,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';

type Summary = {
  today: string;
  counts: {
    lessonsToday: number;
    teachersWorking: number;
    schoolsToday: number;
    conflictsToday: number;
    pendingRequests: number;
    openReplacements: number;
    unassignedTomorrow: number;
  };
  unavailableTomorrow: string[];
  suggestions: string[];
  alertCounts: { unassigned: number; conflicts: number; requests: number; replacements: number };
  alerts: {
    unassigned: Array<{
      id: string;
      lesson_date: string;
      school: string;
      class_name: string;
      start_time: string;
    }>;
    conflicts: Array<{ teacher_name: string; lesson_date: string; first: string; second: string }>;
    requests: Array<{
      id: string;
      teacher_name: string;
      start_date: string;
      end_date: string;
      reason: string;
    }>;
    replacements: Array<{
      id: string;
      original_teacher: string;
      lesson_date: string;
      school: string;
      class_name: string;
    }>;
  };
};

type ReplacementAlert = Summary['alerts']['replacements'][number];

const SUMMARY_CACHE_KEY = 'music-delight-dashboard-summary';
const SUMMARY_CACHE_TTL = 10 * 60 * 1000;

/** Render the previous summary immediately while a fresh one loads. */
function readSummaryCache(): Summary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SUMMARY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: Summary };
    if (!parsed.savedAt || !parsed.data?.counts || !parsed.data?.today) return null;
    if (Date.now() - parsed.savedAt > SUMMARY_CACHE_TTL) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSummaryCache(summary: Summary) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      SUMMARY_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: summary }),
    );
  } catch {
    // Storage can be disabled or full; the live request still succeeded.
  }
}

/** The API can return multiple tasks for the same uncovered lesson. */
function uniqueReplacements(items: ReplacementAlert[]): ReplacementAlert[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = [item.lesson_date, item.original_teacher, item.school, item.class_name].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default memo(SmartDashboard);

function SmartDashboard() {
  const [initialSummary] = useState<Summary | null>(readSummaryCache);
  const [data, setData] = useState<Summary | null>(initialSummary);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!initialSummary);
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    // Cancel an in-flight refresh so an older response cannot overwrite a newer one.
    abortRef.current?.abort();
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    timeoutRef.current = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12_000);
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/dashboard-summary', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const body = await response.json();
      if (id !== requestId.current) return;
      if (!response.ok) throw new Error(body.error || 'Could not load AI dashboard.');
      setData(body);
      writeSummaryCache(body as Summary);
    } catch (err) {
      if (id !== requestId.current) return;
      if ((err as Error)?.name === 'AbortError' && !timedOut) return;
      // Keep the last successful summary visible; only surface the refresh error.
      setError(
        timedOut
          ? 'The dashboard took too long to load. Try Refresh.'
          : err instanceof Error
            ? err.message
            : 'Could not load dashboard.',
      );
    } finally {
      if (timeoutRef.current) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      abortRef.current?.abort();
    };
  }, [load]);

  // Keep the overview fresh when the admin returns to the tab and at a slow
  // interval, instead of requiring a manual Refresh.
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.clearInterval(timer);
    };
  }, [load]);

  return (
    <section className="smartDashboard">
      <header>
        <div>
          <p>
            <Sparkles size={14} /> CALENDAR AI OVERVIEW
          </p>
          <h2>Today at a glance</h2>
          <span>
            {data
              ? new Intl.DateTimeFormat('en-SG', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }).format(new Date(`${data.today}T12:00:00`))
              : 'Live Supabase summary'}
          </span>
        </div>
        <button onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />} Refresh
        </button>
      </header>
      {error && (
        <div className="summaryError" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} disabled={loading}>
            Try again
          </button>
        </div>
      )}
      {loading && !data ? (
        <>
          <div className="summaryCards">
            {Array.from({ length: 6 }).map((_, i) => (
              <article key={i} className="skeletonStat">
                <div className="skeletonIcon" />
                <div className="skeletonLine short" />
                <div className="skeletonLine long" />
              </article>
            ))}
          </div>
          <div className="alertGrid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeletonAlert">
                <div className="skeletonLine medium" />
                <div className="skeletonLine" />
                <div className="skeletonLine" />
                <div className="skeletonLine short" />
              </div>
            ))}
          </div>
        </>
      ) : data ? (
        <>
          <div className="summaryCards">
            <article>
              <CalendarDays />
              <span>Lessons today</span>
              <strong>{data?.counts.lessonsToday ?? '—'}</strong>
            </article>
            <article>
              <Users />
              <span>Teachers working</span>
              <strong>{data?.counts.teachersWorking ?? '—'}</strong>
            </article>
            <article>
              <Building2 />
              <span>Schools today</span>
              <strong>{data?.counts.schoolsToday ?? '—'}</strong>
            </article>
            <Link href="/admin/conflicts">
              <AlertTriangle />
              <span>Conflicts today</span>
              <strong>{data?.counts.conflictsToday ?? '—'}</strong>
            </Link>
            <Link href="/admin/replacements">
              <Repeat2 />
              <span>Open replacements</span>
              <strong>{data?.counts.openReplacements ?? '—'}</strong>
            </Link>
            <Link href="/admin/requests">
              <UserRound />
              <span>Pending requests</span>
              <strong>{data?.counts.pendingRequests ?? '—'}</strong>
            </Link>
          </div>
          <div className="alertGrid">
            <Link href="/admin/calendar?filter=unassigned">
              <b>
                Unassigned lessons <i>{data?.alertCounts.unassigned ?? 0}</i>
              </b>
              {data?.alerts.unassigned.length ? (
                data.alerts.unassigned.slice(0, 3).map((item) => (
                  <span key={item.id}>
                    {item.lesson_date} · {item.school} · {item.start_time.slice(0, 5)}
                  </span>
                ))
              ) : (
                <span>All upcoming lessons are assigned.</span>
              )}
            </Link>
            <Link href="/admin/conflicts">
              <b>
                Schedule conflicts <i>{data?.alertCounts.conflicts ?? 0}</i>
              </b>
              {data?.alerts.conflicts.length ? (
                data.alerts.conflicts.slice(0, 3).map((item, index) => (
                  <span key={`${item.teacher_name}-${item.lesson_date}-${index}`}>
                    {item.lesson_date} · {item.teacher_name} · {item.first} / {item.second}
                  </span>
                ))
              ) : (
                <span>No upcoming overlaps detected.</span>
              )}
            </Link>
            <Link href="/admin/requests">
              <b>
                Pending leave requests <i>{data?.alertCounts.requests ?? 0}</i>
              </b>
              {data?.alerts.requests.length ? (
                data.alerts.requests.slice(0, 3).map((item) => (
                  <span key={item.id}>
                    {item.teacher_name} · {item.start_date} · {item.reason}
                  </span>
                ))
              ) : (
                <span>No requests awaiting review.</span>
              )}
            </Link>
            <Link href="/admin/replacements">
              <b>
                Uncovered replacements <i>{data?.alertCounts.replacements ?? 0}</i>
              </b>
              {data && data.alerts.replacements.length ? (
                <>
                  {uniqueReplacements(data.alerts.replacements)
                    .slice(0, 3)
                    .map((item) => (
                      <span key={item.id}>
                        {item.lesson_date} · {item.original_teacher} · {item.school}
                      </span>
                    ))}
                  <span style={{ color: '#8b7cff', fontWeight: 700 }}>View all →</span>
                </>
              ) : (
                <span>All replacement tasks are covered.</span>
              )}
            </Link>
          </div>
        </>
      ) : null}
      <style jsx>{`
        .smartDashboard {
          margin: 0 0 16px;
          padding: 17px;
          border: 1px solid rgba(148, 163, 184, 0.14);
          border-radius: 18px;
          background: linear-gradient(145deg, rgba(25, 31, 56, 0.96), rgba(10, 15, 29, 0.93));
          color: #eef2ff;
        }
        .smartDashboard header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          margin-bottom: 14px;
        }
        .smartDashboard p {
          margin: 0 0 5px;
          display: flex;
          align-items: center;
          gap: 6px;
          color: #8b7cff;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: 0.14em;
        }
        .smartDashboard h2 {
          margin: 0;
          font-size: 21px;
        }
        .smartDashboard header span {
          color: #7f8ca4;
          font-size: 11px;
        }
        .smartDashboard header button {
          display: flex;
          align-items: center;
          gap: 7px;
          border: 1px solid rgba(148, 163, 184, 0.14);
          border-radius: 10px;
          background: #121b2f;
          color: #b9c3d5;
          padding: 9px 11px;
          cursor: pointer;
        }
        .summaryCards {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 9px;
        }
        .summaryCards article,
        .summaryCards :global(a) {
          min-height: 88px;
          padding: 12px;
          border: 1px solid rgba(148, 163, 184, 0.11);
          border-radius: 13px;
          background: #0c1426;
          color: #8e80f5;
          text-decoration: none;
          display: grid;
          grid-template-columns: auto 1fr;
          gap: 5px 8px;
          align-items: center;
        }
        .summaryCards span {
          color: #8491a8;
          font-size: 10px;
        }
        .summaryCards strong {
          grid-column: 2;
          color: #f7f8ff;
          font-size: 23px;
        }
        .alertGrid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 9px;
          margin-top: 9px;
        }
        .alertGrid :global(a) {
          display: grid;
          align-content: start;
          gap: 5px;
          min-height: 105px;
          padding: 12px;
          border: 1px solid rgba(148, 163, 184, 0.11);
          border-radius: 12px;
          background: rgba(8, 14, 27, 0.76);
          color: #8996ac;
          text-decoration: none;
          font-size: 10px;
        }
        .alertGrid :global(b) {
          display: flex;
          justify-content: space-between;
          color: #dce4f2;
          font-size: 11px;
        }
        .alertGrid :global(i) {
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(251, 113, 133, 0.15);
          color: #fda4af;
          font-style: normal;
        }
        .summaryError {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin: 0 0 10px;
          padding: 10px 12px;
          border: 1px solid rgba(251, 113, 133, 0.32);
          border-radius: 11px;
          background: rgba(251, 113, 133, 0.08);
          color: #fb7185;
          font-size: 11px;
        }
        .summaryError button {
          flex-shrink: 0;
          border: 1px solid rgba(251, 113, 133, 0.45);
          border-radius: 8px;
          background: rgba(251, 113, 133, 0.14);
          color: #fda4af;
          padding: 6px 10px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .summaryError button:disabled {
          opacity: 0.55;
          cursor: default;
        }
        .skeletonStat,
        .skeletonAlert {
          min-height: 88px;
          padding: 12px;
          border: 1px solid rgba(148, 163, 184, 0.11);
          border-radius: 13px;
          background: #0c1426;
          display: grid;
          gap: 6px;
        }
        .skeletonAlert {
          min-height: 105px;
          align-content: start;
        }
        .skeletonIcon {
          width: 22px;
          height: 22px;
          border-radius: 6px;
          background: rgba(148, 163, 184, 0.12);
          animation: pulse 1.5s ease-in-out infinite;
        }
        .skeletonLine {
          height: 10px;
          border-radius: 5px;
          background: rgba(148, 163, 184, 0.1);
          animation: pulse 1.5s ease-in-out infinite;
        }
        .skeletonLine.short {
          width: 55%;
        }
        .skeletonLine.medium {
          width: 75%;
        }
        .skeletonLine.long {
          height: 18px;
          width: 40%;
        }
        @keyframes pulse {
          0%,
          100% {
            opacity: 0.4;
          }
          50% {
            opacity: 0.8;
          }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 1000px) {
          .summaryCards {
            grid-template-columns: repeat(2, 1fr);
          }
          .alertGrid {
            grid-template-columns: 1fr 1fr;
          }
        }
        @media (max-width: 600px) {
          .alertGrid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
