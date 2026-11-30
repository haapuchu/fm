import React from 'react';

function AwsMark({ size = 13 }) {
  return (
    <img
      src="/assets/icons/aws.svg"
      alt="AWS"
      width={Math.round(size * 1.4)}
      height={size}
      className="shrink-0 object-contain"
    />
  );
}

// 44-bar natural acoustic contour matching the real FluencyMirror waveform aesthetic:
// speech burst -> amber crutch ("basically") -> shaded 1.5s freeze -> clean recovery
const DEMO_WAVE_BARS = [
  24, 42, 68, 84, 58, 76, 92, 64, 48,
  82, // index 9: amber crutch ("basically" @ 5.4s)
  54, 38, 66, 44, 28,
  13, 11, 12, 11, 13, // indices 15..19: shaded 1.5s freeze zone
  34, 62, 88, 94, 72, 80, 60, 86, 68, 50, 74, 90, 64, 52, 78, 66, 46, 58, 40, 32, 44, 30, 22, 18,
];

export function OnboardingGuide({
  isOpen,
  onDismiss,
  onRunSampleDemo,
  onLoadDemoProfile,
  analyzing,
  contextLoading,
  hasRoleContext,
  bedrockLabel = 'Amazon Bedrock Nova',
  onOpenAwsSettings,
}) {
  if (!isOpen) return null;

  return (
    <section
      aria-label="Onboarding guide and problem overview"
      className="mb-6 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-sm shadow-sm overflow-hidden"
    >
      {/* Top Hero Split: Clean Sans Typography + Framed Sky-Grain Waveform Stage */}
      <div className="p-4 sm:p-6 bg-white/80 border-b border-zinc-200/80">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-zinc-200 text-zinc-900 text-[11px] sm:text-xs font-medium tracking-tight max-w-full shadow-xs">
            <AwsMark size={12} />
            <span className="truncate">Amazon Transcribe · Bedrock Nova · Polly</span>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 px-2.5 py-1 rounded-lg hover:bg-zinc-200/60 transition-colors shrink-0"
          >
            Hide guide ✕
          </button>
        </div>

        <div className="grid gap-5 sm:gap-6 lg:grid-cols-12 lg:items-center">
          {/* Left: Problem Framing & Quickstart CTAs */}
          <div className="lg:col-span-6 min-w-0 space-y-3.5">
            <h2 className="text-lg sm:text-xl font-semibold text-zinc-950 tracking-tight leading-snug">
              Engineers often know the answer, then freeze or slip into Hinglish fillers when the mic turns on.
            </h2>

            <p className="text-[13px] sm:text-sm text-zinc-600 leading-relaxed">
              Live transcript apps let you read and fix wording mid-sentence.{' '}
              <span className="font-semibold text-zinc-900">Fluency Mirror</span> hides live text while{' '}
              <span className="font-semibold text-zinc-900">Amazon Transcribe Streaming</span> captures your speech, then pairs{' '}
              <span className="font-semibold text-zinc-900">Amazon Bedrock Nova</span> with exact audio timestamps.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onRunSampleDemo}
                disabled={analyzing || contextLoading}
                className="btn btn-primary btn-sm w-full sm:w-auto justify-center"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="6 4 20 12 6 20 6 4" />
                </svg>
                {analyzing ? 'Analyzing Sample…' : 'Try 1-Click Sample Diagnostics'}
              </button>

              <button
                type="button"
                onClick={onLoadDemoProfile}
                disabled={analyzing || contextLoading}
                className="btn btn-ghost btn-sm w-full sm:w-auto justify-center"
              >
                {contextLoading
                  ? 'Syncing Demo Role…'
                  : hasRoleContext
                    ? 'Reload Demo Resume + JD'
                    : 'Load Demo Resume + JD'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 font-medium">
              <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-500" />
              <span>
                Zero keys required · {bedrockLabel} + DynamoDB Cohort Sync ·{' '}
                {onOpenAwsSettings && (
                  <button
                    type="button"
                    onClick={onOpenAwsSettings}
                    className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-medium"
                  >
                    AWS Engine Settings →
                  </button>
                )}
              </span>
            </div>
          </div>

          {/* Right: Before vs. With Fluency Mirror Inside Signature Sky-Grain Frame */}
          <div className="lg:col-span-6 w-full min-w-0 fm-grain-stage rounded-2xl p-2.5 sm:p-4 grid grid-cols-1 gap-2.5">
            {/* Standard Dictation (Masked) */}
            <div className="w-full min-w-0 overflow-hidden rounded-xl border border-white/80 bg-white/90 px-3 py-2.5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-zinc-300 shrink-0" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 truncate">
                    Standard Live Transcript
                  </span>
                </div>
                <p className="text-xs text-zinc-400 truncate select-none blur-[0.7px]">
                  “So basically, matlab Redis handles idempotency... wait let me rephrase.”
                </p>
              </div>
              <span className="shrink-0 text-[10px] sm:text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-600 border border-zinc-200/80">
                Masks pauses
              </span>
            </div>

            {/* Fluency Mirror Audio Timeline Preview */}
            <div className="w-full min-w-0 overflow-hidden rounded-xl border border-blue-200/90 bg-white px-3 py-3 sm:px-3.5 sm:py-3.5 shadow-sm space-y-2.5 sm:space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-6 h-5 rounded-md bg-white border border-blue-200 px-1 shrink-0">
                    <AwsMark size={10} />
                  </span>
                  <span className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-wider text-blue-700 truncate">
                    AWS Transcribe · Audio Proof
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[10.5px] sm:text-[11px] font-medium tabular-nums">
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/90">
                    “basically” · 5.4s
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/90">
                    1.5s freeze
                  </span>
                </div>
              </div>

              {/* Fluid Studio Waveform + Shaded Freeze Region + Pins (fits 320px–1280px cleanly) */}
              <div
                aria-hidden="true"
                className="relative w-full h-12 sm:h-14 rounded-lg bg-zinc-50 border border-zinc-200/90 px-2 sm:px-3 py-2 flex items-center overflow-hidden"
              >
                {/* Shaded Freeze Zone */}
                <div
                  style={{ left: '34%', width: '13.5%' }}
                  className="absolute inset-y-1 rounded bg-rose-500/10 border-x border-rose-300/80 pointer-events-none"
                />

                {/* Playhead Hairline */}
                <div
                  style={{ left: '66%' }}
                  className="absolute top-1 bottom-1 w-[1.5px] bg-zinc-900/75 z-20 pointer-events-none"
                >
                  <span className="block -ml-[2.5px] -mt-[1px] w-1.5 h-1.5 rounded-full bg-zinc-900" />
                </div>

                {/* Crutch Pin Marker */}
                <span
                  style={{ left: '21.5%' }}
                  className="absolute top-1 -translate-x-1/2 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white shadow-sm z-20"
                />

                {/* Freeze Pin Marker */}
                <span
                  style={{ left: '40.5%' }}
                  className="absolute top-1 -translate-x-1/2 w-2 h-2 rounded-sm bg-rose-500 ring-2 ring-white shadow-sm z-20"
                />

                {/* Waveform Bars */}
                <div className="relative z-10 w-full h-8 sm:h-9 flex items-center justify-between gap-[1.5px] sm:gap-[2.5px]">
                  {DEMO_WAVE_BARS.map((height, idx) => {
                    const isCrutch = idx === 9;
                    const isFreeze = idx >= 15 && idx <= 19;
                    const isPlayed = idx <= 28;
                    const color = isFreeze
                      ? 'bg-rose-400/90'
                      : isCrutch
                        ? 'bg-amber-500'
                        : isPlayed
                          ? 'bg-blue-600'
                          : 'bg-zinc-300';
                    return (
                      <span
                        key={idx}
                        className={`flex-1 max-w-[3.5px] rounded-full ${color}`}
                        style={{ height: `${height}%` }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-zinc-500 tabular-nums">
                <span>0:00 · Scrub pin to replay</span>
                <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                  Time-to-Point 5.4s → Clean
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 4-Step Visual Pipeline */}
      <div className="p-4 sm:px-6 sm:py-5 bg-white">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Step 1 */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/55 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-50 text-blue-600 border border-blue-200">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-zinc-400 tabular-nums">STEP 01</span>
              </div>
              <p className="text-[13px] font-semibold text-zinc-900">Load Role &amp; Resume</p>
              <p className="text-xs text-zinc-600 leading-snug">
                Sync a JD + PDF via Textract/Bedrock to build Transcribe Custom Vocabulary.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md px-2.5 py-1.5 tabular-nums">
              <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700">JD</span>
              <span className="text-zinc-400">+</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700">PDF</span>
              <span className="ml-auto text-blue-600 font-semibold">3 tailored drills</span>
            </div>
          </div>

          {/* Step 2 */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/55 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white border border-zinc-200 px-1">
                  <AwsMark size={12} />
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-zinc-400 tabular-nums">STEP 02</span>
              </div>
              <p className="text-[13px] font-semibold text-zinc-900">Blind 45s Capture</p>
              <p className="text-xs text-zinc-600 leading-snug">
                Stream 16 kHz PCM to Amazon Transcribe while live text stays hidden.
              </p>
            </div>
            <div className="flex items-center justify-between text-[11px] font-medium bg-white border border-zinc-200 rounded-md px-2.5 py-1.5 text-zinc-700 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                No peeking
              </span>
              <span className="text-blue-600 font-semibold">16 kHz PCM</span>
            </div>
          </div>

          {/* Step 3 */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/55 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-50 text-amber-600 border border-amber-200">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M2 12h3l2-5 4 10 3-8 2 3h6" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-zinc-400 tabular-nums">STEP 03</span>
              </div>
              <p className="text-[13px] font-semibold text-zinc-900">Waveform Evidence</p>
              <p className="text-xs text-zinc-600 leading-snug">
                Jump straight to fillers, freezes, and 3 Anchor Beats.
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-medium bg-white border border-zinc-200 rounded-md px-2.5 py-1.5 tabular-nums">
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Crutch
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <span className="w-2 h-2 rounded-sm bg-rose-500" />
                Freeze
              </span>
              <span className="ml-auto text-zinc-500">0.85x–1.25x</span>
            </div>
          </div>

          {/* Step 4 */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/55 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-zinc-400 tabular-nums">STEP 04</span>
              </div>
              <p className="text-[13px] font-semibold text-zinc-900">Re-Speak &amp; Compare</p>
              <p className="text-xs text-zinc-600 leading-snug">
                Record Attempt 2 from Anchor Beats to prove improvement.
              </p>
            </div>
            <div className="flex items-center justify-between text-[11px] font-medium bg-white border border-emerald-200/80 rounded-md px-2.5 py-1.5 tabular-nums">
              <span className="text-zinc-600">Attempt 1 → 2</span>
              <span className="text-emerald-700 font-semibold">-42% pauses</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
