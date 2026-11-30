import React, { useEffect, useState } from 'react';

function AwsMark({ size = 14 }) {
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

export function ScenarioSetup({
  scenarios,
  selectedScenario,
  onSelectScenario,
  activeFilter,
  onChangeFilter,
  whisperMode,
  onToggleWhisperMode,
  languageCode,
  onChangeLanguageCode,
  captureModeLabel,
  bedrockLabel = 'Amazon Bedrock Nova',
  transcribeVocab,
  onOpenSettings,
  dictionaryContext,
  resumeText,
  onChangeResumeText,
  jobUrl,
  onChangeJobUrl,
  jobText,
  onChangeJobText,
  onFetchJobUrl,
  jobFetching,
  jobFetchError,
  jobFetchSuccess,
  onExtractContext,
  onLoadDemoProfile,
  contextLoading,
  contextSummary,
  onClearProfile,
  analyzing,
  onStartSpeaking,
  onRunSampleDemo,
  highlightProfile = false,
}) {
  const [termsExpanded, setTermsExpanded] = useState(false);

  const tailoredScenarios = scenarios.filter((s) => s.isTailored);
  const tailoredCount = tailoredScenarios.length;

  useEffect(() => {
    if (activeFilter === 'Tailored' && tailoredCount === 0) {
      onChangeFilter('All');
    }
  }, [activeFilter, onChangeFilter, tailoredCount]);

  const filterTabs = [
    { key: 'All', label: 'All' },
    ...(tailoredCount > 0 ? [{ key: 'Tailored', label: 'Tailored', count: tailoredCount }] : []),
    { key: 'Placement', label: 'Placement', category: 'Campus Placement' },
    { key: 'Standup', label: 'Standup', category: 'US Client Standup' },
    { key: 'Behavioral', label: 'Behavioral', category: 'HR Behavioral' },
  ];

  const visibleScenarios = scenarios.filter((item) => {
    if (activeFilter === 'All') return true;
    if (activeFilter === 'Tailored') return Boolean(item.isTailored);
    const tab = filterTabs.find((t) => t.key === activeFilter);
    return tab?.category ? item.category === tab.category : true;
  });

  const handlePdfUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onExtractContext({ pdfError: 'PDF file exceeds the 10 MB limit. Upload a smaller PDF or paste your resume text.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      onExtractContext({ resumeText: '', pdfBase64: base64 });
    };
    reader.onerror = () => {
      onExtractContext({ pdfError: 'Unable to read the selected PDF file.' });
    };
    reader.readAsDataURL(file);
  };

  const hasContextInput = Boolean(resumeText.trim() || jobText.trim());
  const isSynced = Boolean(contextSummary || dictionaryContext.length > 0 || tailoredCount > 0);
  const hasSavedProfile = Boolean(jobUrl.trim() || hasContextInput || isSynced);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start fade-in">
      {/* Left Column (~60%): Unified Studio Practice Deck */}
      <section className="lg:col-span-7">
        <div className="card overflow-hidden">
          {/* Compact Brand Accent Visual Strip inside Setup Deck Header */}
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-200/80 bg-gradient-to-r from-slate-50/90 via-white to-blue-50/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-950 tracking-tight">
                    Choose a 45-Second Drill
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
                    Blind Capture
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Speak with text hidden so real pauses and crutches appear on playback.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onChangeFilter(tab.key)}
                  className={`cat-pill inline-flex items-center gap-1.5 ${activeFilter === tab.key ? 'active' : ''}`}
                >
                  <span>{tab.label}</span>
                  {tab.count ? (
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-full tabular-nums ${
                        activeFilter === tab.key ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          {/* Drill List */}
          <div className="p-3.5 sm:px-5 sm:py-3.5 space-y-2 bg-white">
            {visibleScenarios.map((item) => {
              const isSelected = selectedScenario?.id === item.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectScenario(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectScenario(item);
                    }
                  }}
                  className={`rounded-xl px-3.5 py-3 border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/30 ring-1 ring-blue-600/15 shadow-sm'
                      : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="badge badge-neutral">{item.category}</span>
                      {item.isTailored && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-blue-50 text-blue-700 border border-blue-200">
                          Tailored
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-zinc-500 font-medium tabular-nums">
                        {item.targetSec}s
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full flex items-center justify-center border transition-colors ${
                          isSelected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-zinc-300 bg-white'
                        }`}
                      >
                        {isSelected && (
                          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <polyline points="3.5 8.5 6.5 11.5 12.5 5" />
                          </svg>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="font-semibold text-sm text-zinc-950">{item.title}</div>
                  <p className="text-xs text-zinc-600 mt-0.5 leading-snug line-clamp-2">{item.prompt}</p>
                </div>
              );
            })}
          </div>

          {/* Integrated Capture Settings & Launch Dock */}
          <div className="border-t border-zinc-200 bg-zinc-50/80 px-4 py-3.5 sm:px-5 sm:py-4 space-y-3">
            {/* Capture Mode & Whisper Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-zinc-700">
                <span className="inline-flex items-center justify-center w-6 h-5 rounded-md bg-white border border-zinc-200 px-1">
                  <AwsMark size={11} />
                </span>
                <span>
                  <strong className="text-zinc-950">{captureModeLabel}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {bedrockLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-zinc-600 hover:text-zinc-950 font-medium underline underline-offset-2"
              >
                AWS Engine Settings
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 border-y border-zinc-200/80">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div
                  className={`toggle-track ${whisperMode ? 'on' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onToggleWhisperMode(!whisperMode);
                  }}
                >
                  <div className="toggle-thumb" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-medium text-zinc-900">Hostel Whisper Mode</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${whisperMode ? 'bg-amber-100 text-amber-800' : 'bg-zinc-200/70 text-zinc-600'}`}>
                      3.2× gain
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500">Boosts quiet speech in shared rooms</p>
                </div>
              </label>

              <div className="flex items-center gap-2">
                <label htmlFor="code-switch-select" className="text-xs font-medium text-zinc-600">
                  Language:
                </label>
                <select
                  id="code-switch-select"
                  value={languageCode}
                  onChange={(e) => onChangeLanguageCode(e.target.value)}
                  className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="hi">EN + Hindi</option>
                  <option value="ta">EN + Tamil</option>
                  <option value="te">EN + Telugu</option>
                  <option value="bn">EN + Bengali</option>
                  <option value="mr">EN + Marathi</option>
                </select>
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <button
                type="button"
                onClick={onStartSpeaking}
                disabled={!selectedScenario || analyzing}
                className="btn btn-accent btn-lg w-full sm:flex-1 justify-center shadow-sm"
              >
                Start Blind Capture ({selectedScenario?.targetSec || 45}s) →
              </button>
              <button
                type="button"
                onClick={onRunSampleDemo}
                disabled={!selectedScenario || analyzing}
                aria-busy={Boolean(analyzing)}
                className="btn btn-ghost bg-white border border-zinc-200 hover:border-zinc-300 w-full sm:w-auto justify-center inline-flex items-center gap-2"
              >
                {analyzing && (
                  <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
                    <path className="opacity-90" d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                )}
                <span>{analyzing ? 'Analyzing Sample…' : 'Try Sample Answer'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right Column (~40%): Target Role & Resume Profile */}
      <aside id="fm-role-profile" className="lg:col-span-5 scroll-mt-6">
        <div
          className={`card p-4 sm:p-5 space-y-3.5 transition-all ${
            highlightProfile ? 'ring-2 ring-rose-500 border-rose-300 shadow-md' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-zinc-950 tracking-tight">
                Target Role &amp; Resume Profile
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Syncs your stack to Amazon Transcribe Custom Vocabulary and tailors drills via Bedrock.
              </p>
            </div>
            {hasSavedProfile ? (
              <button
                type="button"
                onClick={onClearProfile}
                className="text-xs text-zinc-400 hover:text-red-600 font-medium shrink-0"
              >
                Clear Profile
              </button>
            ) : (
              onLoadDemoProfile && (
                <button
                  type="button"
                  onClick={onLoadDemoProfile}
                  disabled={contextLoading}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800 shrink-0"
                >
                  Load Demo
                </button>
              )
            )}
          </div>

          {/* Target Job Posting */}
          <div className="p-3 rounded-xl bg-zinc-50/70 border border-zinc-200/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="job-url-input" className="block text-[11px] font-semibold text-zinc-700 uppercase tracking-wide">
                Target Job Posting
              </label>
              {jobText.trim() && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Ready
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="job-url-input"
                type="url"
                value={jobUrl}
                onChange={(e) => onChangeJobUrl(e.target.value)}
                placeholder="https://www.linkedin.com/jobs/view/…"
                className="flex-1 min-w-0 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={onFetchJobUrl}
                disabled={jobFetching || !jobUrl.trim()}
                className="btn btn-ghost btn-sm bg-white border border-zinc-200 shrink-0 w-full sm:w-auto justify-center"
              >
                {jobFetching ? 'Fetching…' : 'Fetch URL'}
              </button>
            </div>

            {jobFetchError && (
              <p className="text-xs text-amber-700 leading-snug">
                Could not fetch this URL automatically (common on LinkedIn). Paste the job description below instead.
              </p>
            )}
            {!jobFetchError && jobFetchSuccess && (
              <p className="text-xs text-emerald-700 leading-snug">{jobFetchSuccess}</p>
            )}

            <textarea
              rows={3}
              value={jobText}
              onChange={(e) => onChangeJobText(e.target.value)}
              placeholder="Paste the job description, required stack, or responsibilities…"
              className="w-full bg-white border border-zinc-200 rounded-lg p-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
            />
          </div>

          {/* Resume / Projects */}
          <div className="p-3 rounded-xl bg-zinc-50/70 border border-zinc-200/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[11px] font-semibold text-zinc-700 uppercase tracking-wide">
                Resume / Projects
              </label>
              <label className="btn btn-ghost btn-sm bg-white border border-zinc-200 cursor-pointer shrink-0">
                Upload Resume PDF
                <input type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
              </label>
            </div>
            <textarea
              rows={3}
              value={resumeText}
              onChange={(e) => onChangeResumeText(e.target.value)}
              placeholder="Paste your resume bullets, internships, or shipped projects…"
              className="w-full bg-white border border-zinc-200 rounded-lg p-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
            />
          </div>

          <button
            type="button"
            disabled={contextLoading || !hasContextInput}
            onClick={() => onExtractContext({ resumeText, jobText, jobUrl })}
            className={`btn w-full ${
              contextLoading || !hasContextInput
                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                : 'btn-primary'
            }`}
          >
            {contextLoading ? 'Syncing Role & Generating Drills…' : 'Sync Role & Generate Drills'}
          </button>

          <p className="text-[11px] text-zinc-500 text-center leading-snug">
            Powered by Amazon Bedrock Nova + Amazon Textract OCR fallback for scanned PDFs.
          </p>

          {/* Compact Synced Role Alignment Summary + Collapsible Transcribe Custom Vocabulary */}
          {isSynced && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 space-y-2 fade-in">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Role Context Active
                </span>
                {transcribeVocab?.vocabularyName && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                    Transcribe Vocab: {transcribeVocab.status || 'SYNCED'}
                  </span>
                )}
              </div>

              {contextSummary && (
                <p className="text-xs text-zinc-800 leading-relaxed line-clamp-2" title={contextSummary}>
                  {contextSummary}
                </p>
              )}

              {dictionaryContext.length > 0 && (
                <div className="pt-1.5 border-t border-emerald-200/60">
                  <button
                    type="button"
                    onClick={() => setTermsExpanded((v) => !v)}
                    className="text-xs font-medium text-zinc-700 hover:text-zinc-950 flex items-center gap-1.5"
                  >
                    <AwsMark size={11} />
                    <span>
                      {dictionaryContext.length} terms synced to Transcribe Custom Vocabulary {termsExpanded ? '▴' : '▾'}
                    </span>
                  </button>
                  {termsExpanded && (
                    <div className="mt-2 flex flex-wrap gap-1 fade-in">
                      {dictionaryContext.map((term, i) => (
                        <span key={i} className="badge bg-white border border-zinc-200 text-zinc-700">{term}</span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
