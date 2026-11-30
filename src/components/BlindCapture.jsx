import React from 'react';

export function BlindCapture({
  scenario,
  attemptNumber,
  captureMode,
  whisperMode,
  status,
  analyzing,
  elapsedSec,
  volumeLevel,
  noiseWarning,
  liveNudge,
  silenceFreezes,
  dictatedText,
  onChangeDictatedText,
  rawTranscript,
  captureError,
  transcribeActive,
  onStopAndAnalyze,
  onCancel,
}) {
  const targetSec = scenario?.targetSec || 45;
  const remainingSec = Math.max(0, targetSec - elapsedSec);
  const rawWords = rawTranscript?.trim() ? rawTranscript.trim().split(/\s+/).length : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-5 fade-in">
      {/* Top: Prompt Card with Attempt & Category */}
      <div className="card p-5 bg-slate-50/70 border-zinc-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="badge bg-zinc-900 text-white">ATTEMPT {attemptNumber}</span>
            <span className="badge badge-neutral">{scenario?.category}</span>
          </div>
          <span className="badge badge-neutral">{status}</span>
        </div>
        <p className="text-sm sm:text-base font-medium text-zinc-900 leading-relaxed">
          {scenario?.prompt}
        </p>
      </div>

      {/* Center: Countdown Timer, Pulse Ring, Volume Meter, Whisper Pill, Freezes */}
      <div className="fm-grain-stage rounded-2xl p-3 sm:p-5">
        <div className="card p-5 sm:p-6 space-y-5 shadow-md">
          <div className="flex flex-col items-center gap-3.5 py-2">
            <div className="timer-display text-zinc-900">{remainingSec}s</div>
            <div className={`mic-ring ${status === 'recording' ? 'active' : ''}`} aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {whisperMode && (
                <span className="whisper-tag">Hostel Whisper Mode Active</span>
              )}
              <span className="badge badge-neutral">
                Freezes &gt;1.2s: <strong className="text-zinc-900 font-mono ml-1">{silenceFreezes.length}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
                <span className={`w-1.5 h-1.5 rounded-full ${transcribeActive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                {transcribeActive ? 'Amazon Transcribe Live (Text Masked)' : '16 kHz PCM + RMS Monitor'}
              </span>
            </div>
          </div>

          {/* RMS Volume Bar */}
          <div>
            <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
              <span>Mic Input Level</span>
              <span className="font-mono text-zinc-600">{volumeLevel}%</span>
            </div>
            <div className="volume-track">
              <div
                className={`volume-fill ${status === 'recording' ? 'recording' : ''}`}
                style={{ width: `${Math.max(4, volumeLevel)}%` }}
              />
            </div>
          </div>

          {/* Blind Capture Privacy Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs text-zinc-600">
            <span>
              Transcript Masked · Captured: <strong className="font-mono text-zinc-900">{rawWords} words</strong>
            </span>
            <span className="text-zinc-400">Revealed after Stop &amp; Analyze</span>
          </div>
        </div>
      </div>

      {/* Inline Alert Pills: Noise Warnings & Live Interruption Nudges */}
      {noiseWarning && (
        <div className="alert alert-warning flex items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span>{noiseWarning}</span>
        </div>
      )}
      {liveNudge && (
        <div className="alert alert-info flex items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{liveNudge}</span>
        </div>
      )}
      {captureError && (
        <div className="alert alert-error flex items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
          <span>{captureError}</span>
        </div>
      )}

      {/* Optional manual transcript box ONLY when Offline Mic mode or Transcribe is unavailable */}
      {(captureMode === 'offline_mic' || !transcribeActive) && (
        <div className="rounded-xl border border-zinc-200 bg-slate-50/70 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span className="font-medium text-zinc-800">
              {captureMode === 'offline_mic'
                ? 'Offline Mic Mode · Optional transcript note after speaking'
                : 'Local Mic Fallback · Paste spoken transcript if Cognito/Transcribe is offline'}
            </span>
            <span className="text-zinc-400">WAV audio still captured</span>
          </div>
          <textarea
            rows={2}
            value={dictatedText}
            onChange={(e) => onChangeDictatedText(e.target.value)}
            placeholder="Optional: paste what you spoke if Amazon Transcribe Streaming is not connected..."
            className="w-full rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
      )}

      {/* Bottom Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 pt-1">
        <button
          type="button"
          onClick={onStopAndAnalyze}
          disabled={analyzing || status === 'finalizing'}
          aria-busy={analyzing || status === 'finalizing'}
          className="btn btn-primary btn-lg w-full sm:w-auto inline-flex items-center justify-center gap-2"
        >
          {(analyzing || status === 'finalizing') && (
            <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
              <path className="opacity-90" d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
          )}
          <span>{analyzing || status === 'finalizing' ? 'Analyzing via Bedrock…' : 'Stop & Analyze'}</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={analyzing || status === 'finalizing'}
          className="btn btn-ghost"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
