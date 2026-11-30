import React, { useCallback, useEffect, useState } from 'react';

export function CohortDashboard({ cohortCode, onChangeCohortCode, recentUserSessions = [] }) {
  const [inputCode, setInputCode] = useState(cohortCode || 'CAMPUS-DEMO-2026');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchCohort = useCallback(async (codeToLoad) => {
    const clean = String(codeToLoad || 'CAMPUS-DEMO-2026')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/cohort/${encodeURIComponent(clean)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Unable to load cohort readiness.');
      setSummary(data);
    } catch (err) {
      setError(err.message || 'Unable to load cohort summary.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setInputCode(cohortCode || 'CAMPUS-DEMO-2026');
    fetchCohort(cohortCode || 'CAMPUS-DEMO-2026');
  }, [cohortCode, fetchCohort]);

  const handleApplyCode = (e) => {
    e.preventDefault();
    const clean = inputCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'CAMPUS-DEMO-2026';
    onChangeCohortCode(clean);
    fetchCohort(clean);
  };

  return (
    <div className="space-y-5 fade-in">
      {/* Header & Cohort Filter */}
      <div className="card p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge bg-zinc-900 text-white">Campus Placement Cell</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
              Amazon DynamoDB + S3
            </span>
            {summary?.seededSample && (
              <span className="badge badge-warning">Demo Batch Preview</span>
            )}
          </div>
          <h2 className="text-lg font-semibold text-zinc-950 tracking-tight">
            Cohort Spoken-Readiness Dashboard
          </h2>
          <p className="text-xs text-zinc-500">
            Aggregates anonymized Attempt 1 → Attempt 2 clarity gains across campus placement drives without exposing private student audio.
          </p>
        </div>

        <form onSubmit={handleApplyCode} className="flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
            placeholder="CAMPUS-DEMO-2026"
            className="bg-white border border-zinc-200 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 w-44"
            aria-label="Campus cohort code"
          />
          <button type="submit" disabled={loading} className="btn btn-primary btn-sm">
            {loading ? 'Loading…' : 'Load Cohort'}
          </button>
        </form>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {summary && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="metric-card">
              <div className="metric-label">Drills Completed</div>
              <div className="metric-value text-zinc-950 tabular-nums">{summary.totalDrills}</div>
              <p className="text-xs text-zinc-500 mt-1">Cohort {summary.cohortCode}</p>
            </div>

            <div className="metric-card">
              <div className="metric-label">Avg Time-to-Point</div>
              <div className="metric-value text-zinc-950 tabular-nums">{summary.avgTimeToPointSec}s</div>
              <p className="text-xs text-emerald-700 font-medium mt-1">
                {summary.under5sRatePct}% under 5s target
              </p>
            </div>

            <div className="metric-card">
              <div className="metric-label">Attempt 2 Speedup</div>
              <div className="metric-value text-emerald-700 tabular-nums">
                -{summary.attempt2ImprovementSec}s
              </div>
              <p className="text-xs text-zinc-500 mt-1">Avg preamble cut per re-speak</p>
            </div>

            <div className="metric-card">
              <div className="metric-label">Avg Crutches / Min</div>
              <div className="metric-value text-zinc-950 tabular-nums">{summary.avgCrutchesPerMin}</div>
              <p className="text-xs text-zinc-500 mt-1">Avg freezes: {summary.avgFreezes}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Top Campus Crutches */}
            <div className="lg:col-span-5 card p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">Top Batch Filler &amp; Hinglish Crutches</h3>
                <p className="text-xs text-zinc-500">Helps placement coordinators prescribe targeted 5-minute warm-ups.</p>
              </div>
              {summary.topCrutches?.length > 0 ? (
                <div className="space-y-2">
                  {summary.topCrutches.map((item) => {
                    const maxCount = Math.max(...summary.topCrutches.map((c) => c.count), 1);
                    const pct = Math.max(12, Math.round((item.count / maxCount) * 100));
                    return (
                      <div key={item.word} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-800">&ldquo;{item.word}&rdquo;</span>
                          <span className="font-mono text-zinc-500">{item.count}×</span>
                        </div>
                        <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                          <div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">No drills recorded in this cohort yet.</p>
              )}
            </div>

            {/* Category Readiness */}
            <div className="lg:col-span-7 card p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">Readiness by Interview Track</h3>
                <p className="text-xs text-zinc-500">Average opening speed across Campus Placement, US Standups, and HR STAR rounds.</p>
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {(summary.categoryBreakdown || []).map((cat) => (
                  <div key={cat.category} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-1">
                    <div className="text-xs font-semibold text-zinc-900">{cat.category}</div>
                    <div className="text-xl font-bold text-zinc-950 tabular-nums">{cat.avgTimeToPointSec}s</div>
                    <div className="text-[11px] text-zinc-500">{cat.drills} drills logged</div>
                  </div>
                ))}
              </div>

              {summary.recentDrills?.length > 0 && (
                <div className="pt-2 border-t border-zinc-100">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-2">
                    Recent Anonymized Cohort Drills
                  </div>
                  <div className="space-y-1.5">
                    {summary.recentDrills.slice(0, 5).map((d, i) => (
                      <div key={i} className="flex flex-wrap items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-zinc-50/70 border border-zinc-200/70">
                        <span className="font-medium text-zinc-800">
                          {d.category} · Attempt {d.attemptNumber}
                        </span>
                        <span className="font-mono text-zinc-600 tabular-nums">
                          {d.timeToPointSec}s TTP · {d.crutchesPerMin}/min · {d.freezeCount} freezes
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Personal Saved S3 Recordings */}
      {recentUserSessions.length > 0 && (
        <div className="card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Your Saved S3 Session Recordings</h3>
              <p className="text-xs text-zinc-500">Persisted in Amazon DynamoDB with 14-day presigned Amazon S3 WAV playback.</p>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {recentUserSessions.slice(0, 4).map((sess) => (
              <div key={sess.id} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-900 truncate">{sess.scenarioTitle}</span>
                  <span className="badge badge-neutral shrink-0">Attempt {sess.attemptNumber}</span>
                </div>
                <div className="text-[11px] font-mono text-zinc-600">
                  {sess.timeToPointSec}s TTP · {sess.crutchesPerMin}/min · {sess.freezeCount} freezes
                </div>
                {sess.playbackUrl && (
                  <audio controls src={sess.playbackUrl} className="w-full h-8" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
