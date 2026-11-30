import React, { useEffect, useRef, useState } from 'react';

function formatClock(sec) {
  const safe = Math.max(0, Math.round(Number(sec) || 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatModeLabel(mode, modelUsed) {
  if (modelUsed && String(mode || '').includes('bedrock')) {
    return `Bedrock · ${modelUsed.replace('Amazon ', '')}`;
  }
  if (!mode) return 'Diagnostics';
  const m = String(mode).toLowerCase();
  if (m.includes('bedrock')) return 'Amazon Bedrock Nova';
  return 'AWS Lambda Engine';
}

function SpeakerIcon({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function SpeechPlaybackControl({ speechKey, text, ttsState, onToggle, onStop, compact = false }) {
  const isCurrent = ttsState.key === speechKey && ttsState.status !== 'idle';
  const isPaused = isCurrent && ttsState.status === 'paused';

  if (!isCurrent) {
    return (
      <button
        type="button"
        onClick={() => onToggle(speechKey, text)}
        className={
          compact
            ? 'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/60 transition-colors'
            : 'btn btn-ghost btn-sm'
        }
        title="Listen to voice playback"
      >
        <SpeakerIcon size={compact ? 12 : 13} />
        Hear
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => onToggle(speechKey, text)}
        aria-label={isPaused ? 'Resume voice playback' : 'Pause voice playback'}
        className={`inline-flex items-center gap-1 rounded-md font-medium transition-colors ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
        } ${
          isPaused
            ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
        }`}
      >
        {isPaused ? (
          <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8.2 5.2a.6.6 0 0 1 0 1.04l-8.2 5.2a.6.6 0 0 1-.9-.52V2.8z" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="4" y="3" width="2.8" height="10" rx="0.8" />
            <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" />
          </svg>
        )}
        {isPaused ? 'Resume' : 'Pause'}
      </button>
      <button
        type="button"
        onClick={onStop}
        aria-label="Stop voice playback"
        title="Stop voice playback"
        className={`inline-flex items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 hover:border-zinc-300 transition-colors ${
          compact ? 'w-6 h-6' : 'w-7 h-7'
        }`}
      >
        <svg width="8" height="8" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
          <rect x="2" y="2" width="8" height="8" rx="1" />
        </svg>
      </button>
    </div>
  );
}

function buildFallbackBars(events, totalDurationSec, count = 64) {
  const safeDur = Math.max(totalDurationSec || 26, 5);
  return Array.from({ length: count }, (_, idx) => {
    const t = ((idx + 0.5) / count) * safeDur;
    const inFreeze = (events || []).some(
      (ev) => ev.kind === 'freeze' && t >= Number(ev.timestampSec || 0) - 0.15 && t <= Number(ev.timestampSec || 0) + (Number(ev.durationSec) || 1.3)
    );
    if (inFreeze) return 0.12;
    const wave = 0.42 + 0.28 * Math.sin(idx * 0.72) + 0.18 * Math.cos(idx * 1.47);
    return Math.min(0.95, Math.max(0.18, Number(wave.toFixed(2))));
  });
}

const BEAT_STAGES = ['LEAD', 'PROOF', 'IMPACT'];

export function FluencyMirror({
  scenario,
  attemptNumber,
  analysis,
  rawTranscript,
  cleanedTranscript,
  audioUrl,
  hasRoleContext,
  pollyVoice = 'Kajal',
  onStartRespeak,
  onPracticeFollowUp,
  onBackToSetup,
  onRetrySameAttempt,
  onOpenAwsSettings,
}) {
  const audioRef = useRef(null);
  const pollyAudioRef = useRef(null);
  const pollyCacheRef = useRef(new Map());
  const ttsSessionRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [ttsState, setTtsState] = useState({ key: null, status: 'idle' });
  const [ttsError, setTtsError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [activeEventId, setActiveEventId] = useState(null);
  const [activeTimestamp, setActiveTimestamp] = useState(null);
  const [hoverTime, setHoverTime] = useState(null);
  const [hoveredEventId, setHoveredEventId] = useState(null);
  const [waveBars, setWaveBars] = useState(() => buildFallbackBars(analysis?.events, Number(analysis?.durationSec) || 26));
  const [showFullScript, setShowFullScript] = useState(false);
  const [showTranscripts, setShowTranscripts] = useState(false);

  const totalDurationSec = Math.max(audioDuration || Number(analysis?.durationSec) || 26, 5);
  const progressPct = Math.min(100, Math.max(0, (currentTime / totalDurationSec) * 100));

  const stopSpeech = () => {
    ttsSessionRef.current += 1;
    if (pollyAudioRef.current) {
      try {
        pollyAudioRef.current.pause();
        pollyAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      pollyAudioRef.current = null;
    }
    setTtsState({ key: null, status: 'idle' });
  };

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setAudioDuration(0);
    setActiveEventId(null);
    setActiveTimestamp(null);
    setHoverTime(null);
    setHoveredEventId(null);
    setTtsError('');
    stopSpeech();
  }, [audioUrl, analysis]);

  useEffect(() => {
    return () => {
      if (pollyAudioRef.current) {
        try {
          pollyAudioRef.current.pause();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    const fallback = buildFallbackBars(analysis?.events, Number(analysis?.durationSec) || 26, 64);
    setWaveBars(fallback);
    if (!audioUrl) return;

    let cancelled = false;
    let ctx = null;
    async function extractWaveform() {
      try {
        const res = await fetch(audioUrl);
        const buf = await res.arrayBuffer();
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buf);
        const channel = decoded.getChannelData(0);
        const barCount = 64;
        const step = Math.max(1, Math.floor(channel.length / barCount));
        const peaks = [];
        let maxPeak = 0.001;
        for (let i = 0; i < barCount; i++) {
          const start = i * step;
          const end = Math.min(channel.length, start + step);
          let sumSq = 0;
          for (let j = start; j < end; j++) {
            sumSq += channel[j] * channel[j];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, end - start));
          peaks.push(rms);
          if (rms > maxPeak) maxPeak = rms;
        }
        const normalized = peaks.map((p) => {
          const scaled = Math.pow(p / maxPeak, 0.72);
          return Math.min(1, Math.max(0.12, Number(scaled.toFixed(2))));
        });
        if (!cancelled) setWaveBars(normalized);
      } catch {
        // Keep deterministic fallback bars if decoding fails
      } finally {
        if (ctx && ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
      }
    }
    extractWaveform();
    return () => {
      cancelled = true;
      if (ctx && ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
    };
  }, [audioUrl, analysis]);

  const handleScrub = (sec, eventId = null) => {
    const targetSec = Math.max(0, Math.min(totalDurationSec, Number(sec) || 0));
    setActiveTimestamp(targetSec);
    if (eventId !== null) setActiveEventId(eventId);
    setCurrentTime(targetSec);

    if (audioRef.current && audioUrl) {
      stopSpeech();
      audioRef.current.currentTime = Math.max(0, targetSec - 0.3);
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  };

  const skipBy = (deltaSec) => {
    if (!audioRef.current || !audioUrl) return;
    const next = Math.max(0, Math.min(totalDurationSec, audioRef.current.currentTime + deltaSec));
    audioRef.current.currentTime = next;
    setCurrentTime(next);
  };

  const togglePlayPause = () => {
    if (!audioRef.current || !audioUrl) return;
    if (audioRef.current.paused) {
      stopSpeech();
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleSpeed = () => {
    const next = playbackRate === 1 ? 1.25 : playbackRate === 1.25 ? 0.85 : 1;
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const handleTrackClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    handleScrub(Number((ratio * totalDurationSec).toFixed(1)), null);
  };

  const handleTrackMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverTime(Number((ratio * totalDurationSec).toFixed(1)));
  };

  const toggleSpeech = async (speechKey, text) => {
    if (!text) return;
    setTtsError('');

    if (ttsState.key === speechKey && ttsState.status === 'speaking' && pollyAudioRef.current) {
      pollyAudioRef.current.pause();
      setTtsState({ key: speechKey, status: 'paused' });
      return;
    }

    if (ttsState.key === speechKey && ttsState.status === 'paused' && pollyAudioRef.current) {
      pollyAudioRef.current.play().catch(() => {});
      setTtsState({ key: speechKey, status: 'speaking' });
      return;
    }

    stopSpeech();
    const sessionId = ttsSessionRef.current;
    setTtsState({ key: speechKey, status: 'speaking' });

    try {
      const cacheKey = `${pollyVoice}:${text}`;
      let srcUrl = pollyCacheRef.current.get(cacheKey);

      if (!srcUrl) {
        const res = await fetch('/api/polly/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: pollyVoice,
            ratePct: 96,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.audioBase64) {
          throw new Error(data?.message || 'Amazon Polly playback unavailable.');
        }
        srcUrl = `data:${data.contentType || 'audio/mpeg'};base64,${data.audioBase64}`;
        pollyCacheRef.current.set(cacheKey, srcUrl);
      }

      if (ttsSessionRef.current !== sessionId) return;

      const player = new Audio(srcUrl);
      pollyAudioRef.current = player;
      player.onended = () => {
        if (ttsSessionRef.current === sessionId) {
          pollyAudioRef.current = null;
          setTtsState({ key: null, status: 'idle' });
        }
      };
      player.onerror = () => {
        if (ttsSessionRef.current === sessionId) {
          pollyAudioRef.current = null;
          setTtsState({ key: null, status: 'idle' });
        }
      };

      await player.play();
    } catch (err) {
      if (ttsSessionRef.current === sessionId) {
        setTtsState({ key: null, status: 'idle' });
        setTtsError(err.message || 'Amazon Polly unavailable right now.');
      }
    }
  };

  const rawTrimmed = (rawTranscript || '').trim();
  const cleanTrimmed = (cleanedTranscript || '').trim();
  const transcriptsIdentical = Boolean(rawTrimmed && rawTrimmed === cleanTrimmed);
  const wordCount = (cleanTrimmed || rawTrimmed).split(/\s+/).filter(Boolean).length;
  const onTimeTarget = Number(analysis.timeToPointSec) <= 5;
  const scriptWords = String(analysis.tightenedScript || '').split(/\s+/).filter(Boolean).length;

  const followUpList =
    Array.isArray(analysis.tailoredQuestions) && analysis.tailoredQuestions.length > 0
      ? analysis.tailoredQuestions
      : analysis.followUpQuestion
        ? [{ question: analysis.followUpQuestion, focus: 'Follow-Up Probe', whyAsked: 'Based on your spoken answer.' }]
        : [];

  const inspectedEvent =
    (analysis.events || []).find((ev) => ev.id === (hoveredEventId || activeEventId)) || null;

  return (
    <div className="space-y-4 sm:space-y-5 fade-in min-w-0">
      {/* Top Diagnostic Header Card */}
      <div className="card p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="badge bg-zinc-900 text-white">Attempt {attemptNumber}</span>
            {scenario?.category && <span className="badge badge-neutral">{scenario.category}</span>}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              {formatModeLabel(analysis.mode, analysis.modelUsed)}
            </span>
            {analysis.usedAcousticWordTimings && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                Transcribe Word Timestamps
              </span>
            )}
            {analysis.mode === 'local_deterministic' && onOpenAwsSettings && (
              <button
                type="button"
                onClick={onOpenAwsSettings}
                title="Inspect Amazon Bedrock & AWS Engine settings"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/70 transition-colors"
              >
                AWS Lambda Mode · Settings
              </button>
            )}
            <span className="text-[11px] sm:text-xs text-zinc-400 tabular-nums">
              {wordCount} words · {analysis.wordsPerMin || 0} WPM
            </span>
          </div>
          {scenario?.title && (
            <h2 className="text-[15px] sm:text-lg font-semibold text-zinc-900 tracking-tight break-words sm:truncate">
              {scenario.title}
            </h2>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
          <button type="button" onClick={onBackToSetup} className="btn btn-ghost btn-sm justify-center min-h-[38px] sm:min-h-0">
            ← Back to Drills
          </button>
          <button type="button" onClick={onRetrySameAttempt} className="btn btn-ghost btn-sm justify-center min-h-[38px] sm:min-h-0">
            Re-record
          </button>
          {attemptNumber === 1 && (
            <button type="button" onClick={onStartRespeak} className="btn btn-primary btn-sm col-span-2 sm:col-span-1 w-full sm:w-auto justify-center min-h-[40px] sm:min-h-0">
              Practice Tightened Version →
            </button>
          )}
        </div>
      </div>

      {ttsError ? (
        <div className="alert alert-warning flex items-start sm:items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5 sm:mt-0" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span className="min-w-0 break-words">{ttsError}</span>
        </div>
      ) : (analysis.awsWarning || analysis.llmWarning) && (
        <div className="rounded-xl border border-blue-200/80 bg-blue-50/75 px-3.5 py-2.5 text-xs text-slate-700 flex items-start sm:items-center gap-2.5">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5 sm:mt-0 text-blue-600" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span className="min-w-0 break-words">{analysis.awsWarning || analysis.llmWarning}</span>
        </div>
      )}

      {wordCount < 6 && (
        <div className="alert alert-warning flex flex-wrap items-center justify-between gap-2">
          <span>Audio unclear or very short ({wordCount} words).</span>
          <button type="button" onClick={onRetrySameAttempt} className="btn btn-sm btn-ghost bg-white">
            Re-record
          </button>
        </div>
      )}

      {/* Interactive Diagnostic Audio Waveform Player inside Sky-Grain Studio Frame */}
      <div className="fm-grain-stage rounded-xl sm:rounded-2xl p-2 sm:p-4 min-w-0">
        <div className="card overflow-hidden shadow-md min-w-0">
        <audio
          ref={audioRef}
          src={audioUrl || undefined}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
              setAudioDuration(e.currentTarget.duration);
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          className="hidden"
        />

        {/* Top Chrome Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5 sm:py-3 border-b border-zinc-100 bg-zinc-50/70">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={togglePlayPause}
              disabled={!audioUrl}
              aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm shrink-0"
            >
              {isPlaying ? (
                <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="4" y="3" width="2.8" height="10" rx="0.8" />
                  <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 translate-x-[1px]" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8.2 5.2a.6.6 0 0 1 0 1.04l-8.2 5.2a.6.6 0 0 1-.9-.52V2.8z" />
                </svg>
              )}
            </button>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <button
                type="button"
                onClick={() => skipBy(-5)}
                disabled={!audioUrl}
                title="Rewind 5s"
                className="px-1.5 sm:px-2 py-1 rounded-md text-[11px] sm:text-xs font-medium tabular-nums text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => skipBy(5)}
                disabled={!audioUrl}
                title="Forward 5s"
                className="px-1.5 sm:px-2 py-1 rounded-md text-[11px] sm:text-xs font-medium tabular-nums text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                +5s
              </button>
            </div>

            <div className="h-4 w-px bg-zinc-200 hidden sm:block" />

            <div className="text-[11px] sm:text-xs tabular-nums flex items-baseline gap-1 shrink-0">
              <span className="font-semibold text-zinc-900">{formatClock(currentTime)}</span>
              <span className="text-zinc-400">/ {formatClock(totalDurationSec)}</span>
            </div>

            {inspectedEvent && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                  inspectedEvent.kind === 'freeze'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <span className="tabular-nums font-semibold">{inspectedEvent.timestampSec}s</span>
                <span>·</span>
                <span className="truncate max-w-[200px]">
                  {inspectedEvent.word}
                  {inspectedEvent.suggestion ? ` → ${inspectedEvent.suggestion}` : ''}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSpeed}
              disabled={!audioUrl}
              title="Cycle playback speed (0.85x, 1x, 1.25x)"
              className="px-2 sm:px-2.5 py-1 rounded-md border border-zinc-200 bg-white text-[11px] sm:text-xs font-medium tabular-nums text-zinc-700 hover:border-zinc-300 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {playbackRate}x
            </button>
            <span className="inline-flex items-center px-2 sm:px-2.5 py-1 rounded-md bg-white border border-zinc-200 text-[11px] sm:text-xs font-medium text-zinc-700 tabular-nums">
              {analysis.wordsPerMin || 0} WPM
            </span>
          </div>
        </div>

        {/* Waveform Track */}
        <div className="p-3 sm:px-5 sm:py-4 space-y-2.5 bg-white">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Diagnostic audio waveform timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalDurationSec)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleTrackClick}
            onMouseMove={handleTrackMove}
            onMouseLeave={() => setHoverTime(null)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') skipBy(2);
              else if (e.key === 'ArrowLeft') skipBy(-2);
            }}
            className="relative h-16 sm:h-20 rounded-xl bg-zinc-50 border border-zinc-200/90 px-2.5 sm:px-3 py-2 sm:py-2.5 cursor-pointer select-none touch-manipulation group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {/* Shaded Freeze (>1.2s) Zones */}
            {(analysis.events || [])
              .filter((ev) => ev.kind === 'freeze')
              .map((ev) => {
                const startPct = Math.min(96, Math.max(0, (Number(ev.timestampSec || 0) / totalDurationSec) * 100));
                const durPct = Math.min(
                  100 - startPct,
                  Math.max(2.5, ((Number(ev.durationSec) || 1.3) / totalDurationSec) * 100)
                );
                const isSelected = activeEventId === ev.id || hoveredEventId === ev.id;
                return (
                  <div
                    key={`zone-${ev.id}`}
                    style={{ left: `${startPct}%`, width: `${durPct}%` }}
                    className={`absolute inset-y-1 rounded-md pointer-events-none transition-colors ${
                      isSelected
                        ? 'bg-rose-500/18 border-x border-rose-500/70'
                        : 'bg-rose-500/10 border-x border-rose-300/70'
                    }`}
                  />
                );
              })}

            {/* 64-Bar Amplitude Waveform */}
            <div className="relative z-10 h-full flex items-center justify-between gap-[2px] sm:gap-[3px] pointer-events-none">
              {waveBars.map((amp, idx) => {
                const barPct = ((idx + 0.5) / waveBars.length) * 100;
                const barSec = (barPct / 100) * totalDurationSec;
                const played = barPct <= progressPct;
                const isHoveredPos = hoverTime !== null && barSec <= hoverTime;

                const nearCrutch = (analysis.events || []).find(
                  (ev) => ev.kind !== 'freeze' && Math.abs(Number(ev.timestampSec || 0) - barSec) <= totalDurationSec / 56
                );
                const inFreeze = (analysis.events || []).some(
                  (ev) =>
                    ev.kind === 'freeze' &&
                    barSec >= Number(ev.timestampSec || 0) - 0.15 &&
                    barSec <= Number(ev.timestampSec || 0) + (Number(ev.durationSec) || 1.3)
                );

                let barColor = played
                  ? 'bg-blue-600'
                  : isHoveredPos
                    ? 'bg-zinc-400'
                    : 'bg-zinc-300/85';
                if (inFreeze) {
                  barColor = played ? 'bg-rose-500' : 'bg-rose-300/85';
                } else if (nearCrutch) {
                  barColor = played ? 'bg-amber-500' : 'bg-amber-400/90';
                }

                return (
                  <span
                    key={idx}
                    style={{ height: `${Math.round(amp * 100)}%` }}
                    className={`flex-1 max-w-[4px] rounded-full transition-colors duration-100 ${barColor}`}
                  />
                );
              })}
            </div>

            {/* Live Playhead Needle */}
            <div
              style={{ left: `${progressPct}%` }}
              className="absolute inset-y-1 w-[2px] -translate-x-1/2 bg-zinc-900 pointer-events-none z-20 transition-[left] duration-75"
            >
              <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-zinc-900 shadow-sm" />
            </div>

            {/* Hover Scrub Ghost Guide & Timestamp */}
            {hoverTime !== null && (
              <div
                style={{ left: `${Math.min(97, Math.max(3, (hoverTime / totalDurationSec) * 100))}%` }}
                className="hidden sm:block absolute inset-y-1 w-px bg-zinc-400/80 pointer-events-none z-10"
              >
                <span className="absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-zinc-900 text-white text-[10px] font-medium tabular-nums whitespace-nowrap shadow">
                  {hoverTime}s
                </span>
              </div>
            )}

            {/* Interactive Diagnostic Event Pins */}
            {(analysis.events || []).map((ev) => {
              const pct = Math.min(97, Math.max(3, (Number(ev.timestampSec || 0) / totalDurationSec) * 100));
              const isFreeze = ev.kind === 'freeze';
              const isActive = activeEventId === ev.id || hoveredEventId === ev.id;

              return (
                <button
                  key={ev.id}
                  type="button"
                  onMouseEnter={() => setHoveredEventId(ev.id)}
                  onMouseLeave={() => setHoveredEventId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleScrub(ev.timestampSec, ev.id);
                  }}
                  title={`${ev.timestampSec}s · ${ev.word}${ev.suggestion ? ` → ${ev.suggestion}` : ''}`}
                  style={{ left: `${pct}%` }}
                  className={`absolute -bottom-1.5 -translate-x-1/2 z-30 flex items-center justify-center w-5 h-5 rounded-full transition-transform ${
                    isActive ? 'scale-125' : 'hover:scale-125'
                  }`}
                >
                  <span
                    className={`block rounded-full border shadow-sm ${
                      isFreeze
                        ? `w-2.5 h-2.5 bg-rose-500 border-white ${isActive ? 'ring-2 ring-rose-500/40' : ''}`
                        : `w-2.5 h-2.5 bg-amber-500 border-white ${isActive ? 'ring-2 ring-amber-500/40' : ''}`
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Bottom Timeline Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
            <span className="tabular-nums font-medium">0:00</span>
            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Filler / Hinglish
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2 rounded-sm bg-rose-500/80" /> Freeze &gt;1.2s
              </span>
              {!audioUrl && (
                <span className="text-zinc-400">· Sample waveform</span>
              )}
            </div>
            <span className="tabular-nums font-medium">{formatClock(totalDurationSec)}</span>
          </div>

          {inspectedEvent && (
            <div
              className={`md:hidden flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                inspectedEvent.kind === 'freeze'
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <span className="truncate">
                <strong className="tabular-nums">{inspectedEvent.timestampSec}s</strong> · {inspectedEvent.word}
                {inspectedEvent.suggestion ? ` → ${inspectedEvent.suggestion}` : ''}
              </span>
              {audioUrl && <span className="shrink-0 opacity-75">Playing</span>}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Balanced 3-Column Diagnostic Core Row: Time-to-Point | Crutch & Pause Map | 3 Anchor Beats */}
      <div className="grid grid-cols-1 gap-3.5 sm:gap-4 lg:grid-cols-12 items-stretch min-w-0">
        {/* Card 1: Time-to-Point & Role Fit */}
        <div className="lg:col-span-4 metric-card flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="section-number">1</span>
                <span className="metric-label mb-0">Time-to-Point</span>
              </div>
              <span className={`badge ${onTimeTarget ? 'badge-success' : 'badge-warning'}`}>
                {onTimeTarget ? 'On Target (<5s)' : '<5s Target'}
              </span>
            </div>

            <div className="metric-value text-zinc-900 tabular-nums">{analysis.timeToPointSec}s</div>
            <p className="text-[13px] text-zinc-700 leading-relaxed">{analysis.timeToPointVerdict}</p>

            {/* Visual <5s Opening Benchmark Gauge */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 tabular-nums">
                <span>0s opening</span>
                <span className={onTimeTarget ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                  Target ≤5s · You: {analysis.timeToPointSec}s
                </span>
              </div>
              <div className="relative h-2 rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${onTimeTarget ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${Math.min(100, Math.max(8, (Number(analysis.timeToPointSec || 0) / 15) * 100))}%` }}
                />
                <span
                  title="5s target cutoff"
                  style={{ left: '33.3%' }}
                  className="absolute inset-y-0 w-[2px] bg-zinc-900/60"
                />
              </div>
            </div>
          </div>

          {analysis.roleFeedback && (
            <div className="p-3 rounded-lg bg-slate-50/90 border border-slate-200 border-l-2 border-l-blue-600 text-xs text-zinc-700 leading-relaxed">
              <div className="font-semibold text-zinc-900 uppercase tracking-wide text-[10px] mb-1">
                Role Calibration
              </div>
              {analysis.roleFeedback}
            </div>
          )}
        </div>

        {/* Card 2: Crutch & Pause Map (Timestamped Action List) */}
        <div className="lg:col-span-4 metric-card flex flex-col justify-between gap-3 min-w-0">
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="section-number">2</span>
                <span className="metric-label mb-0">Crutch &amp; Pause Map</span>
              </div>
              <span className="text-xs text-zinc-500 tabular-nums">
                <strong className="text-zinc-900">{analysis.crutchCount}</strong> crutches ·{' '}
                <strong className="text-zinc-900">{analysis.freezeCount}</strong> freezes
              </span>
            </div>

            <div className="metric-value text-zinc-900 tabular-nums">
              {analysis.crutchesPerMin}
              <span className="text-base font-medium text-zinc-400 ml-0.5">/min</span>
            </div>

            {analysis.events?.length > 0 ? (
              <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                {analysis.events.map((ev) => {
                  const isActive = activeEventId === ev.id;
                  const dotColor =
                    ev.kind === 'freeze'
                      ? 'bg-rose-500'
                      : ev.kind === 'hinglish'
                        ? 'bg-violet-500'
                        : 'bg-amber-500';
                  const rowBg = isActive
                    ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900/15'
                    : 'border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/80';

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleScrub(ev.timestampSec, ev.id)}
                      title={`Jump to ${ev.timestampSec}s`}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-all flex items-center justify-between gap-2 ${rowBg}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                        <span className="text-[11px] font-semibold tabular-nums text-zinc-500 shrink-0 w-9">
                          {ev.timestampSec}s
                        </span>
                        <span className="text-xs font-medium text-zinc-900 truncate">
                          {ev.word}
                          {ev.suggestion && (
                            <span className="text-zinc-500 font-normal"> → {ev.suggestion}</span>
                          )}
                        </span>
                      </div>
                      <span className="text-[10px] font-medium text-blue-600 shrink-0">
                        Jump
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="alert alert-success">Zero fillers, crutches, or freezes detected!</div>
            )}
          </div>

          <p className="text-[11px] text-zinc-400">
            Click any row or waveform marker to replay that timestamp.
          </p>
        </div>

        {/* Card 3: 3 Anchor Beats & Tightened 30s Script */}
        <div className="lg:col-span-4 card p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-w-0">
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="section-number">3</span>
                <span className="section-heading">3 Anchor Beats</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <SpeechPlaybackControl
                  speechKey="script"
                  text={analysis.tightenedScript}
                  ttsState={ttsState}
                  onToggle={toggleSpeech}
                  onStop={stopSpeech}
                />
                <button
                  type="button"
                  onClick={() => setShowFullScript((v) => !v)}
                  className="btn btn-ghost btn-sm"
                >
                  {showFullScript ? 'Hide Script' : '30s Script'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {(analysis.anchorBeats || []).map((beat, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-zinc-50/90 border border-zinc-200/80 space-y-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/70">
                      {BEAT_STAGES[i] || `BEAT ${i + 1}`}
                    </span>
                  </div>
                  <p className="text-[13px] font-medium text-zinc-900 leading-snug">{beat}</p>
                </div>
              ))}
            </div>

            {showFullScript && (
              <div className="p-3 bg-blue-50/40 rounded-lg text-xs text-zinc-800 leading-relaxed border border-blue-200/70 fade-in">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-blue-700 mb-1">
                  <span>Tightened 30s Target</span>
                  <span className="tabular-nums">{scriptWords} words</span>
                </div>
                {analysis.tightenedScript}
              </div>
            )}
          </div>

          <p className="text-[11px] text-zinc-400">
            Speak from these 3 beats on Attempt 2 instead of memorizing word for word.
          </p>
        </div>
      </div>

      {/* Card 4: AI Interviewer Follow-Up Questions (Horizontal 3-Col Grid) */}
      {followUpList.length > 0 && (
        <div className="card p-4 sm:p-5 space-y-3.5 sm:space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <span className="section-number mt-0.5 sm:mt-0">4</span>
              <div className="min-w-0">
                <h3 className="section-heading">AI Interviewer Follow-Up Probes</h3>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  {hasRoleContext
                    ? 'Grounded in what you spoke alongside your Resume/Projects & Target Job Posting'
                    : 'Generated from your spoken answer (add a Job Posting & Resume in setup for sharper probes)'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 min-w-0">
            {followUpList.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 sm:p-4 rounded-xl bg-zinc-50/70 border border-zinc-200/90 flex flex-col justify-between gap-3 hover:border-zinc-300 hover:bg-white transition-colors min-w-0"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-start sm:items-center justify-between gap-2">
                    <span className="badge badge-neutral max-w-full whitespace-normal text-left">{item.focus || `Question ${idx + 1}`}</span>
                    <SpeechPlaybackControl
                      speechKey={`probe-${idx}`}
                      text={item.question}
                      ttsState={ttsState}
                      onToggle={toggleSpeech}
                      onStop={stopSpeech}
                      compact
                    />
                  </div>

                  <p className="text-[13px] font-semibold text-zinc-900 leading-snug">{item.question}</p>
                  {item.whyAsked && (
                    <p className="text-xs text-zinc-500 leading-relaxed">{item.whyAsked}</p>
                  )}
                </div>

                {onPracticeFollowUp && (
                  <button
                    type="button"
                    onClick={() => onPracticeFollowUp(item)}
                    className="btn btn-ghost btn-sm w-full justify-between bg-white border border-zinc-200 hover:border-zinc-900 hover:text-zinc-900"
                  >
                    <span>Answer This Probe</span>
                    <span>→</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Row: Collapsible Transcripts + Next Step Action Banner */}
      <div className="space-y-3 min-w-0">
        <div className="card p-3.5 sm:p-4 min-w-0">
          <button
            type="button"
            onClick={() => setShowTranscripts((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-1.5 text-left text-xs font-semibold text-zinc-700 hover:text-zinc-900"
          >
            <span>{showTranscripts ? 'Hide Raw vs. Cleaned Transcript ▴' : 'Show Raw vs. Cleaned Transcript ▾'}</span>
            {transcriptsIdentical && (
              <span className="font-normal text-zinc-500">Mic monitor fallback used</span>
            )}
          </button>

          {showTranscripts && (
            <div className="mt-3.5 sm:mt-4 pt-3.5 sm:pt-4 border-t border-zinc-100 space-y-3 fade-in">
              {transcriptsIdentical && (
                <p className="text-xs text-zinc-500 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  Showing unified Amazon Transcribe output alongside acoustic RMS silence freezes.
                </p>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 min-w-0">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-1.5 sm:mb-2">Raw Verbatim</div>
                  <p className="text-sm text-zinc-700 whitespace-pre-wrap break-words leading-relaxed">{rawTrimmed || '—'}</p>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-1.5 sm:mb-2">Cleaned Transcript</div>
                  <p className="text-sm text-zinc-700 whitespace-pre-wrap break-words leading-relaxed">{cleanTrimmed || '—'}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {attemptNumber === 1 ? (
          <div className="rounded-xl bg-zinc-900 text-white px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 shadow-sm">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold">Ready to prove your Attempt 2 improvement?</div>
              <p className="text-xs text-zinc-300">
                Re-speak in 45s using your 3 Anchor Beats to beat {analysis.timeToPointSec}s Time-to-Point and {analysis.crutchesPerMin}/min markers.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onBackToSetup}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-800 text-zinc-200 text-xs sm:text-sm font-medium hover:bg-zinc-700 hover:text-white transition-colors"
              >
                ← Back to Drills
              </button>
              <button
                type="button"
                onClick={onStartRespeak}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-white text-zinc-950 text-xs sm:text-sm font-semibold hover:bg-blue-50 hover:text-blue-700 active:scale-[0.98] transition-all"
              >
                Practice Tightened Version →
              </button>
            </div>
          </div>
        ) : (
          <div className="card px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs sm:text-sm text-zinc-600">
              Done reviewing Attempt 2? Return to pick another drill or update your target role.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" onClick={onRetrySameAttempt} className="btn btn-ghost btn-sm flex-1 sm:flex-none justify-center">
                Re-record Attempt 2
              </button>
              <button type="button" onClick={onBackToSetup} className="btn btn-primary btn-sm flex-1 sm:flex-none justify-center">
                ← Back to Practice Drills
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
