import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SCENARIOS } from './data/scenarios.js';
import { useVoiceSession } from './audio/useVoiceSession.js';
import {
  getOrCreateGuestUserId,
  loadAwsRuntimeConfig,
  loadStoredCognitoSession,
} from './aws/awsSession.js';
import { ApiKeyPanel, getCaptureModeLabel } from './components/ApiKeyPanel.jsx';
import { ScenarioSetup } from './components/ScenarioSetup.jsx';
import { BlindCapture } from './components/BlindCapture.jsx';
import { FluencyMirror } from './components/FluencyMirror.jsx';
import { RespeakComparison } from './components/RespeakComparison.jsx';
import { CrutchMemoryBar } from './components/CrutchMemoryBar.jsx';
import { OnboardingGuide } from './components/OnboardingGuide.jsx';
import { CohortDashboard } from './components/CohortDashboard.jsx';
import { LandingPage } from './pages/LandingPage.jsx';

const SETTINGS_STORAGE_KEY = 'fm_aws_settings_v2';
const MEMORY_STORAGE_KEY = 'fm_crutch_memory_v1';
const ROLE_PROFILE_STORAGE_KEY = 'fm_role_profile_v1';
const ONBOARDING_STORAGE_KEY = 'fm_onboarding_dismissed_v1';

const DEMO_JOB_TEXT = `Cloud & Full-Stack Software Engineer (Campus Hire)
BharatScale Cloud Systems · Bengaluru, India (US Engineering Collaboration)
Responsibilities:
- Build responsive React and Tailwind CSS interfaces for real-time voice capture and waveform scrubbing.
- Architect 16 kHz mono PCM browser pipelines streaming to Amazon Transcribe Streaming via Cognito STS credentials.
- Build serverless Node.js 22 APIs on AWS Lambda and API Gateway backed by Amazon DynamoDB and Amazon S3.
- Integrate Amazon Bedrock (Nova 2 Lite / Nova Micro) and Amazon Polly (Kajal Neural) for low-latency spoken coaching.
- Deliver concise, <5s Time-to-Point project demos and blocker updates in daily standups.`;

const DEMO_RESUME_TEXT = `Adit Singh — Creator of Fluency Mirror (Team Lotux, Techfest Campus to Cloud)
Architecture — 100% AWS Serverless (CloudFront, S3, API Gateway, Lambda, Cognito, Transcribe, Bedrock, Polly, DynamoDB):
- Built a voice-first spoken clarity coach helping Indian college graduates eliminate >1.2s mid-sentence freezes, Hinglish filler crutches (matlab, toh, basically), and slow preambles during campus placement interviews.
- Engineered a 16 kHz mono PCM AudioWorklet pipeline with Hostel Whisper Mode (3.2x gain boost) streaming to Amazon Transcribe Streaming with Custom Vocabulary and exact word-level timestamps.
- Integrated Amazon Bedrock (Nova 2 Lite / Nova Micro) for evidence-grounded Anchor Beats and follow-up probes, Amazon Polly (Kajal Neural) for pacing playback, and Amazon DynamoDB + S3 for Cohort Readiness tracking.`;

const DEFAULT_SETTINGS = {
  captureMode: 'transcribe_en_in',
  bedrockModel: 'nova-2-lite',
  pollyVoice: 'Kajal',
  cohortCode: 'CAMPUS-DEMO-2026',
};

const DEFAULT_ROLE_PROFILE = {
  jobUrl: '',
  jobText: '',
  resumeText: '',
  contextSummary: '',
  dictionaryContext: [],
  transcribeVocab: null,
  customQuestions: [],
};

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function getBedrockShortLabel(model = 'nova-2-lite') {
  if (model === 'nova-micro') return 'Bedrock · Nova Micro';
  if (model === 'nova-lite') return 'Bedrock · Nova Lite';
  if (model === 'local') return 'Local Rules Engine';
  return 'Bedrock · Nova 2 Lite';
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const isCohortRoute = pathname.startsWith('/cohort');
  const isAppRoute = pathname.startsWith('/app') || isCohortRoute;

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.route = isAppRoute ? 'app' : 'landing';
    if (isAppRoute) {
      document.body.classList.remove('nav-locked');
    }
    document.querySelectorAll('[data-landing-css]').forEach((el) => {
      el.disabled = isAppRoute;
    });
    document.querySelectorAll('link[rel="stylesheet"]:not([data-landing-css]):not([data-shared-fonts])').forEach((el) => {
      el.disabled = !isAppRoute;
    });
  }, [isAppRoute]);

  const navigateTo = useCallback((targetPath) => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
      setPathname(targetPath);
      window.scrollTo(0, 0);
    }
  }, []);

  if (!isAppRoute) {
    return (
      <LandingPage
        onNavigateApp={() => navigateTo('/app')}
        onNavigateCohort={() => navigateTo('/cohort')}
      />
    );
  }

  return (
    <ProductWorkspace
      initialTab={isCohortRoute ? 'cohort' : 'practice'}
      onNavigatePath={navigateTo}
      onBackToLanding={() => navigateTo('/')}
    />
  );
}

function ProductWorkspace({ initialTab = 'practice', onNavigatePath, onBackToLanding }) {
  const [settings, setSettings] = useState(() => loadJsonStorage(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS));
  const [crutchMemory, setCrutchMemory] = useState(() =>
    loadJsonStorage(MEMORY_STORAGE_KEY, { sessionsCompleted: 0, topCrutches: {} })
  );

  const initialRoleProfile = loadJsonStorage(ROLE_PROFILE_STORAGE_KEY, DEFAULT_ROLE_PROFILE);
  const initialCustomQuestions = Array.isArray(initialRoleProfile.customQuestions)
    ? initialRoleProfile.customQuestions.map((q) => ({ ...q, isTailored: true }))
    : [];

  const [awsStatus, setAwsStatus] = useState(null);
  const [awsConfig, setAwsConfig] = useState(null);
  const [cognitoSession, setCognitoSession] = useState(() => loadStoredCognitoSession());
  const [recentSessions, setRecentSessions] = useState([]);
  const [workspaceTab, setWorkspaceTab] = useState(initialTab);

  useEffect(() => {
    setWorkspaceTab(initialTab);
  }, [initialTab]);

  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDING_STORAGE_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  const [step, setStep] = useState('setup');
  const [scenarios, setScenarios] = useState(() => [...initialCustomQuestions, ...SCENARIOS]);
  const [selectedScenario, setSelectedScenario] = useState(() => initialCustomQuestions[0] || SCENARIOS[0]);
  const [activeFilter, setActiveFilter] = useState(() => (initialCustomQuestions.length > 0 ? 'Tailored' : 'All'));
  const [whisperMode, setWhisperMode] = useState(false);
  const [languageCode, setLanguageCode] = useState('hi');

  const [resumeText, setResumeText] = useState(initialRoleProfile.resumeText || '');
  const [jobUrl, setJobUrl] = useState(initialRoleProfile.jobUrl || '');
  const [jobText, setJobText] = useState(initialRoleProfile.jobText || '');
  const [jobFetching, setJobFetching] = useState(false);
  const [jobFetchError, setJobFetchError] = useState(false);
  const [jobFetchSuccess, setJobFetchSuccess] = useState('');

  const [contextLoading, setContextLoading] = useState(false);
  const [contextSummary, setContextSummary] = useState(initialRoleProfile.contextSummary || '');
  const [dictionaryContext, setDictionaryContext] = useState(
    Array.isArray(initialRoleProfile.dictionaryContext) ? initialRoleProfile.dictionaryContext : []
  );
  const [transcribeVocab, setTranscribeVocab] = useState(initialRoleProfile.transcribeVocab || null);

  const [attemptNumber, setAttemptNumber] = useState(1);
  const [dictatedText, setDictatedText] = useState('');
  const [attempt1Analysis, setAttempt1Analysis] = useState(null);
  const [attempt2Analysis, setAttempt2Analysis] = useState(null);
  const [isSampleSession, setIsSampleSession] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [profileRequiredModal, setProfileRequiredModal] = useState(false);
  const [highlightRoleProfile, setHighlightRoleProfile] = useState(false);

  const voice = useVoiceSession();
  const stopInFlightRef = useRef(false);
  const analysisRunIdRef = useRef(0);

  const activeUserId = cognitoSession?.sub || getOrCreateGuestUserId();

  useEffect(() => {
    loadAwsRuntimeConfig().then((cfg) => setAwsConfig(cfg)).catch(() => {});
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => setAwsStatus(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!awsConfig?.ddbConfigured) return;
    fetch(`/api/sessions?userId=${encodeURIComponent(activeUserId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.memory && data.memory.sessionsCompleted > 0) {
          setCrutchMemory(data.memory);
          try {
            localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(data.memory));
          } catch {}
        }
        if (Array.isArray(data?.sessions)) {
          setRecentSessions(data.sessions);
        }
      })
      .catch(() => {});
  }, [activeUserId, awsConfig?.ddbConfigured]);

  // Poll Transcribe Custom Vocabulary status until READY when newly created
  useEffect(() => {
    if (!transcribeVocab?.vocabularyName || transcribeVocab.status !== 'PENDING') return;
    let cancelled = false;
    let attempts = 0;

    const timer = setInterval(async () => {
      attempts += 1;
      if (attempts > 10 || cancelled) {
        clearInterval(timer);
        return;
      }
      try {
        const res = await fetch('/api/transcribe/vocabulary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ vocabularyName: transcribeVocab.vocabularyName }),
        });
        const data = await res.json();
        if (!cancelled && data?.status && data.status !== 'PENDING') {
          setTranscribeVocab((prev) => ({ ...prev, status: data.status }));
          clearInterval(timer);
        }
      } catch {
        // ignore transient poll failure
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [transcribeVocab?.vocabularyName, transcribeVocab?.status]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  useEffect(() => {
    try {
      const customQuestions = scenarios.filter((s) => s.isTailored);
      localStorage.setItem(
        ROLE_PROFILE_STORAGE_KEY,
        JSON.stringify({
          jobUrl,
          jobText,
          resumeText,
          contextSummary,
          dictionaryContext,
          transcribeVocab,
          customQuestions,
        })
      );
    } catch {}
  }, [contextSummary, dictionaryContext, jobText, jobUrl, resumeText, scenarios, transcribeVocab]);

  const recordMemory = useCallback((analysis) => {
    setCrutchMemory((prev) => {
      const nextCounts = { ...prev.topCrutches };
      for (const ev of analysis?.events || []) {
        if (ev.kind === 'freeze') continue;
        const k = ev.word.toLowerCase();
        nextCounts[k] = (nextCounts[k] || 0) + 1;
      }
      const next = { sessionsCompleted: (prev.sessionsCompleted || 0) + 1, topCrutches: nextCounts };
      try {
        localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const persistToAws = useCallback(
    async ({ analysis, targetAttempt, activeScenario, audioBlob, baselineAttempt1 }) => {
      let audioS3Key = '';
      if (awsConfig?.s3Configured && audioBlob) {
        try {
          const presignRes = await fetch('/api/sessions/upload-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: activeUserId, contentType: 'audio/wav' }),
          });
          const presign = await presignRes.json();
          if (presignRes.ok && presign.uploadUrl && presign.audioS3Key) {
            const putRes = await fetch(presign.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': 'audio/wav' },
              body: audioBlob,
            });
            if (putRes.ok) audioS3Key = presign.audioS3Key;
          }
        } catch {
          // non-blocking: playback still works from local Blob URL
        }
      }

      if (awsConfig?.ddbConfigured) {
        try {
          const saveRes = await fetch('/api/sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: activeUserId,
              cohortCode: settings.cohortCode,
              attemptNumber: targetAttempt,
              scenario: activeScenario,
              analysis,
              audioS3Key,
              attempt1Baseline: baselineAttempt1,
            }),
          });
          const saved = await saveRes.json();
          if (saveRes.ok && saved?.memory) {
            setCrutchMemory(saved.memory);
          }
        } catch {
          // non-blocking
        }
      }
    },
    [activeUserId, awsConfig?.ddbConfigured, awsConfig?.s3Configured, settings.cohortCode]
  );

  const runAnalysis = useCallback(
    async ({
      rawTranscript,
      cleanedTranscript,
      durationSec,
      silenceFreezes,
      wordTimings = [],
      audioBlob = null,
      targetAttempt,
      overrideScenario,
      skipAwsSave = false,
    }) => {
      const activeScenario = overrideScenario || selectedScenario;
      const runId = analysisRunIdRef.current + 1;
      analysisRunIdRef.current = runId;
      const startedAt = Date.now();
      const MIN_ANALYSIS_MS = 1600;
      setAnalyzing(true);
      setErrorBanner('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: activeScenario?.prompt,
            category: activeScenario?.category,
            roleFocus: activeScenario?.roleFocus,
            rawTranscript,
            cleanedTranscript,
            durationSec,
            silenceFreezes,
            wordTimings,
            dictionaryContext,
            resumeContextText: resumeText,
            jobContextText: jobText,
            jobUrl,
            bedrockModel: settings.bedrockModel,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (analysisRunIdRef.current !== runId) return;
        if (!res.ok) throw new Error(data.message || 'Analysis failed');

        const remainingMs = Math.max(0, MIN_ANALYSIS_MS - (Date.now() - startedAt));
        if (remainingMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, remainingMs));
        }
        if (analysisRunIdRef.current !== runId) return;

        const baseline = targetAttempt === 2 ? attempt1Analysis : null;
        if (targetAttempt === 1) {
          setAttempt1Analysis(data);
          setAttempt2Analysis(null);
        } else {
          setAttempt2Analysis(data);
        }
        recordMemory(data);
        setStep('mirror');

        if (!skipAwsSave) {
          persistToAws({
            analysis: data,
            targetAttempt,
            activeScenario,
            audioBlob,
            baselineAttempt1: baseline,
          });
        }
      } catch (err) {
        if (analysisRunIdRef.current !== runId) return;
        setErrorBanner(err.message || 'Unable to analyze transcript.');
      } finally {
        if (analysisRunIdRef.current === runId) {
          setAnalyzing(false);
        }
      }
    },
    [
      attempt1Analysis,
      dictionaryContext,
      jobText,
      jobUrl,
      persistToAws,
      recordMemory,
      resumeText,
      selectedScenario,
      settings.bedrockModel,
    ]
  );

  const handleStopAndAnalyze = useCallback(async () => {
    if (stopInFlightRef.current) return;
    stopInFlightRef.current = true;
    try {
      setIsSampleSession(false);
      const result = await voice.stopRecording({
        manualDictatedText: dictatedText,
      });
      await runAnalysis({
        rawTranscript: result.rawTranscript,
        cleanedTranscript: result.cleanedTranscript,
        durationSec: result.durationSec,
        silenceFreezes: result.silenceFreezes,
        wordTimings: result.wordTimings,
        audioBlob: result.audioBlob,
        targetAttempt: attemptNumber,
      });
    } finally {
      stopInFlightRef.current = false;
    }
  }, [attemptNumber, dictatedText, runAnalysis, voice]);

  const beginCapture = useCallback(
    async (nextAttempt, customScenario) => {
      const targetScenario = customScenario || selectedScenario;
      if (customScenario) setSelectedScenario(customScenario);
      setIsSampleSession(false);
      setErrorBanner('');
      setAttemptNumber(nextAttempt);
      setDictatedText('');
      setWorkspaceTab('practice');
      setStep('capture');
      await voice.startRecording({
        captureMode: settings.captureMode,
        whisperMode,
        targetSec: targetScenario?.targetSec || 45,
        languageCode,
        vocabularyName: transcribeVocab?.vocabularyName || '',
        vocabularyReady: transcribeVocab?.status === 'READY',
        cognitoSession,
        onAutoTimerEnd: () => {
          handleStopAndAnalyze();
        },
      });
    },
    [
      cognitoSession,
      handleStopAndAnalyze,
      languageCode,
      selectedScenario,
      settings.captureMode,
      transcribeVocab,
      voice,
      whisperMode,
    ]
  );

  const handleFetchJobUrl = async () => {
    if (!jobUrl.trim()) return;
    setJobFetching(true);
    setJobFetchError(false);
    setJobFetchSuccess('');
    setErrorBanner('');
    try {
      const res = await fetch('/api/job-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data?.fetched || !data?.jobText) {
        setJobFetchError(true);
        return;
      }
      setJobText(data.jobText);
      setJobFetchSuccess(data.message || 'Job description loaded.');
    } catch {
      setJobFetchError(true);
    } finally {
      setJobFetching(false);
    }
  };

  const handleExtractContext = async ({ resumeText: textArg, pdfBase64, pdfError, jobText: jobArg, jobUrl: urlArg }) => {
    if (pdfError) {
      setErrorBanner(pdfError);
      return;
    }
    setContextLoading(true);
    setErrorBanner('');
    try {
      const resolvedResumeText = pdfBase64 ? '' : textArg !== undefined ? textArg : resumeText;

      const res = await fetch('/api/resume-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeText: resolvedResumeText,
          pdfBase64,
          jobText: jobArg !== undefined ? jobArg : jobText,
          jobUrl: urlArg !== undefined ? urlArg : jobUrl,
          bedrockModel: settings.bedrockModel,
          syncVocabulary: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Context extraction failed (${res.status})`);
      if (data.extractedResumeText && (pdfBase64 || !resumeText.trim())) {
        setResumeText(data.extractedResumeText);
      }
      setDictionaryContext(data.dictionaryContext || []);
      if (data.transcribeVocab) {
        setTranscribeVocab(data.transcribeVocab);
      }
      const engineBadge = data.extractionEngine === 'amazon-textract' ? ' · OCR via Amazon Textract' : '';
      setContextSummary(
        data.awsWarning
          ? `${data.summary || 'Context synced.'}${engineBadge} (${data.awsWarning})`
          : `${data.summary || 'Context synced.'}${engineBadge}`
      );
      if (Array.isArray(data.customQuestions) && data.customQuestions.length > 0) {
        const tailoredDrills = data.customQuestions.map((q) => ({ ...q, isTailored: true }));
        setScenarios([...tailoredDrills, ...SCENARIOS]);
        setSelectedScenario(tailoredDrills[0]);
        setActiveFilter('Tailored');
      }
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setContextLoading(false);
    }
  };

  const handleClearProfile = () => {
    setJobUrl('');
    setJobText('');
    setResumeText('');
    setJobFetchError(false);
    setJobFetchSuccess('');
    setContextSummary('');
    setDictionaryContext([]);
    setTranscribeVocab(null);
    setScenarios(SCENARIOS);
    setSelectedScenario(SCENARIOS[0]);
    if (activeFilter === 'Tailored') setActiveFilter('All');
    try {
      localStorage.removeItem(ROLE_PROFILE_STORAGE_KEY);
    } catch {}
  };

  const handleRunSampleDemo = async () => {
    const isProfileLoaded = Boolean(
      resumeText.trim() || jobText.trim() || contextSummary.trim() || dictionaryContext.length > 0
    );
    if (!isProfileLoaded) {
      setProfileRequiredModal(true);
      setHighlightRoleProfile(true);
      return;
    }
    if (!selectedScenario) return;
    setIsSampleSession(true);
    setAttemptNumber(1);
    const sampleRaw =
      selectedScenario.sampleRaw ||
      'So basically matlab I built this project using React and Lambda and actually it reduced manual effort by 50 percent.';
    const sampleClean =
      selectedScenario.sampleClean ||
      'I built this project using React and AWS Lambda, reducing manual effort by 50 percent.';
    voice.setRawTranscript(sampleRaw);
    voice.setCleanedTranscript(sampleClean);
    await runAnalysis({
      rawTranscript: sampleRaw,
      cleanedTranscript: sampleClean,
      durationSec: 26,
      silenceFreezes: [{ startSec: 11.2, durationSec: 1.5 }],
      targetAttempt: 1,
      skipAwsSave: true,
    });
  };

  const handlePracticeFollowUp = (item) => {
    const followUpScenario = {
      id: `followup-${Date.now()}`,
      category: selectedScenario?.category || 'Campus Placement',
      title: `Follow-Up: ${item.focus || 'Deep Dive'}`,
      prompt: item.question,
      targetSec: 45,
      roleFocus: item.whyAsked || 'Answer the follow-up directly in the first 5 seconds.',
    };
    beginCapture(1, followUpScenario);
  };

  const handleDismissGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    } catch {}
  };

  const handleLoadDemoProfile = async () => {
    setProfileRequiredModal(false);
    setHighlightRoleProfile(false);
    setJobText(DEMO_JOB_TEXT);
    setResumeText(DEMO_RESUME_TEXT);
    await handleExtractContext({ resumeText: DEMO_RESUME_TEXT, jobText: DEMO_JOB_TEXT });
  };

  const scrollToRoleProfile = useCallback(() => {
    setProfileRequiredModal(false);
    setHighlightRoleProfile(true);
    requestAnimationFrame(() => {
      const el = document.getElementById('fm-role-profile');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const openAwsSettings = useCallback(() => {
    setShowSettingsPanel(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const panel = document.getElementById('fm-capture-settings');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }, []);

  const handleBackToSetup = useCallback(async () => {
    analysisRunIdRef.current += 1;
    if (step === 'capture' || voice.status === 'recording') {
      try {
        await voice.stopRecording();
      } catch {}
    }
    setAnalyzing(false);
    setErrorBanner('');
    setStep('setup');
    setWorkspaceTab('practice');
    onNavigatePath('/app');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [onNavigatePath, step, voice]);

  const hasCognitoIdentity = Boolean(awsConfig?.identityPoolId);
  const captureModeLabel = getCaptureModeLabel(settings.captureMode, hasCognitoIdentity);
  const bedrockLabel = getBedrockShortLabel(settings.bedrockModel);

  const currentAnalysis = attemptNumber === 2 ? attempt2Analysis : attempt1Analysis;
  const hasRoleContext = Boolean(resumeText.trim() || jobText.trim());
  const [analysisPhase, setAnalysisPhase] = useState(0);

  useEffect(() => {
    if (!analyzing) {
      setAnalysisPhase(0);
      return;
    }
    const id = setInterval(() => {
      setAnalysisPhase((prev) => (prev < 2 ? prev + 1 : 2));
    }, 550);
    return () => clearInterval(id);
  }, [analyzing]);

  useEffect(() => {
    if (hasRoleContext) {
      setHighlightRoleProfile(false);
      setProfileRequiredModal(false);
    }
  }, [hasRoleContext]);

  useEffect(() => {
    if (!highlightRoleProfile || profileRequiredModal) return;
    const t = setTimeout(() => setHighlightRoleProfile(false), 3500);
    return () => clearTimeout(t);
  }, [highlightRoleProfile, profileRequiredModal]);

  useEffect(() => {
    if (!profileRequiredModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setProfileRequiredModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profileRequiredModal]);

  const analysisSteps = [
    'Scanning 16 kHz PCM audio & silence freezes (>1.2s)',
    'Aligning Amazon Transcribe word timestamps & Hinglish fillers',
    hasRoleContext
      ? 'Running Amazon Bedrock Nova against Role Profile & Resume'
      : 'Generating 3 Anchor Beats & 30s script via Amazon Bedrock Nova',
  ];

  return (
    <div className="fm-app">
      <main className="max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-7">
        {/* Product Header + Navigation Tabs + Single AWS Status Pill */}
        <header className="mb-4 sm:mb-5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 pb-3 sm:pb-4 border-b border-zinc-200/80">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500">
              {analyzing || step !== 'setup' ? (
                <>
                  <button
                    type="button"
                    onClick={handleBackToSetup}
                    className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 font-medium transition-colors"
                  >
                    ← Back to Practice Drills
                  </button>
                  <span className="text-zinc-300" aria-hidden="true">/</span>
                  <a
                    href="/"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onBackToLanding();
                    }}
                    className="text-zinc-400 hover:text-zinc-800 transition-colors"
                  >
                    Overview
                  </a>
                </>
              ) : (
                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onBackToLanding();
                  }}
                  className="hover:text-zinc-900 transition-colors"
                >
                  ← Back to Overview
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 leading-none">
                Fluency Mirror
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white border border-zinc-200 text-zinc-700">
                <img src="/assets/icons/aws.svg" alt="AWS" width="18" height="11" />
                Campus to Cloud
              </span>
            </div>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1">
              Think clearly. Speak precisely.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
            <div className="inline-flex rounded-full border border-zinc-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceTab('practice');
                  onNavigatePath('/app');
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  workspaceTab === 'practice' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Practice Drills
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceTab('cohort');
                  onNavigatePath('/cohort');
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  workspaceTab === 'cohort' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Placement Cohort
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors shrink-0 ${
                showGuide
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900'
              }`}
              title="Toggle Onboarding & Judge Walkthrough"
            >
              {showGuide ? 'Hide Guide' : '? How it works'}
            </button>

            <button
              type="button"
              onClick={() => (showSettingsPanel ? setShowSettingsPanel(false) : openAwsSettings())}
              className="status-pill flex-1 sm:flex-none justify-between sm:justify-start min-w-0"
              aria-expanded={showSettingsPanel}
              title="Open AWS Engine & Cohort Settings"
            >
              <span className={`status-dot ${hasCognitoIdentity ? 'active' : 'fallback'}`} />
              <span className="truncate">{captureModeLabel} · {bedrockLabel}</span>
              <span className="text-zinc-400 text-[11px] shrink-0">{showSettingsPanel ? '▴' : '▾'}</span>
            </button>
          </div>
        </header>

        <ApiKeyPanel
          isOpen={showSettingsPanel}
          onClose={() => setShowSettingsPanel(false)}
          settings={settings}
          onChange={setSettings}
          awsStatus={awsStatus}
          awsConfig={awsConfig}
          cognitoSession={cognitoSession}
          onChangeCognitoSession={setCognitoSession}
        />

        {workspaceTab === 'cohort' ? (
          <CohortDashboard
            cohortCode={settings.cohortCode}
            onChangeCohortCode={(code) => setSettings((s) => ({ ...s, cohortCode: code }))}
            recentUserSessions={recentSessions}
          />
        ) : (
          <>
            <OnboardingGuide
              isOpen={showGuide && !analyzing && step === 'setup'}
              onDismiss={handleDismissGuide}
              onRunSampleDemo={handleRunSampleDemo}
              onLoadDemoProfile={handleLoadDemoProfile}
              analyzing={analyzing}
              contextLoading={contextLoading}
              hasRoleContext={hasRoleContext}
              bedrockLabel={bedrockLabel}
              onOpenAwsSettings={openAwsSettings}
            />

            <CrutchMemoryBar
              memory={crutchMemory}
              onReset={() => {
                setCrutchMemory({ sessionsCompleted: 0, topCrutches: {} });
                localStorage.removeItem(MEMORY_STORAGE_KEY);
              }}
            />

            {errorBanner && <div className="alert alert-error mb-5">{errorBanner}</div>}

            {analyzing && (
              <div className="max-w-2xl mx-auto">
                <div className="card p-6 sm:p-8 space-y-5" role="status" aria-live="polite">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-blue-50 border border-blue-200 text-blue-600 shrink-0">
                        <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" />
                          <path className="opacity-90" d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                      </span>
                      <div>
                        <h2 className="text-base sm:text-lg font-semibold text-zinc-900 tracking-tight">
                          Analyzing your speech on AWS…
                        </h2>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {selectedScenario?.title || selectedScenario?.category || 'Practice Drill'} · Attempt {attemptNumber}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled
                      aria-busy="true"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-900 text-white text-xs font-medium opacity-90 cursor-wait"
                    >
                      <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
                        <path className="opacity-90" d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                      <span>Analyzing Voice…</span>
                    </button>
                  </div>

                  <div className="space-y-2 pt-1 border-t border-zinc-100">
                    {analysisSteps.map((label, idx) => {
                      const done = idx < analysisPhase;
                      const active = idx === analysisPhase;
                      return (
                        <div
                          key={label}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                            active
                              ? 'bg-blue-50/70 border-blue-200 text-zinc-900 font-medium'
                              : done
                                ? 'bg-zinc-50 border-zinc-200 text-zinc-700'
                                : 'bg-white border-zinc-100 text-zinc-400'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            {done ? (
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px]">
                                ✓
                              </span>
                            ) : active ? (
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse mx-[3px]" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-zinc-300 mx-[4px]" />
                            )}
                            <span>{label}</span>
                          </div>
                          <span className="font-mono text-[11px]">
                            {done ? 'Done' : active ? 'Running' : 'Queued'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {!analyzing && step === 'setup' && (
              <ScenarioSetup
                scenarios={scenarios}
                selectedScenario={selectedScenario}
                onSelectScenario={setSelectedScenario}
                activeFilter={activeFilter}
                onChangeFilter={setActiveFilter}
                whisperMode={whisperMode}
                onToggleWhisperMode={setWhisperMode}
                languageCode={languageCode}
                onChangeLanguageCode={setLanguageCode}
                captureModeLabel={captureModeLabel}
                bedrockLabel={bedrockLabel}
                transcribeVocab={transcribeVocab}
                onOpenSettings={openAwsSettings}
                dictionaryContext={dictionaryContext}
                resumeText={resumeText}
                onChangeResumeText={setResumeText}
                jobUrl={jobUrl}
                onChangeJobUrl={setJobUrl}
                jobText={jobText}
                onChangeJobText={setJobText}
                onFetchJobUrl={handleFetchJobUrl}
                jobFetching={jobFetching}
                jobFetchError={jobFetchError}
                jobFetchSuccess={jobFetchSuccess}
                onExtractContext={handleExtractContext}
                onLoadDemoProfile={handleLoadDemoProfile}
                contextLoading={contextLoading}
                contextSummary={contextSummary}
                onClearProfile={handleClearProfile}
                analyzing={analyzing}
                onStartSpeaking={() => beginCapture(1)}
                onRunSampleDemo={handleRunSampleDemo}
                highlightProfile={highlightRoleProfile}
              />
            )}

            {!analyzing && step === 'capture' && (
              <div className="max-w-3xl mx-auto">
                <BlindCapture
                  scenario={selectedScenario}
                  attemptNumber={attemptNumber}
                  captureMode={settings.captureMode}
                  whisperMode={whisperMode}
                  status={voice.status}
                  analyzing={analyzing}
                  elapsedSec={voice.elapsedSec}
                  volumeLevel={voice.volumeLevel}
                  noiseWarning={voice.noiseWarning}
                  liveNudge={voice.liveNudge}
                  silenceFreezes={voice.silenceFreezes}
                  dictatedText={dictatedText}
                  onChangeDictatedText={setDictatedText}
                  rawTranscript={voice.rawTranscript}
                  captureError={voice.captureError}
                  transcribeActive={voice.transcribeActive}
                  onStopAndAnalyze={handleStopAndAnalyze}
                  onCancel={async () => {
                    await voice.stopRecording();
                    setStep('setup');
                  }}
                />
              </div>
            )}

            {!analyzing && step === 'mirror' && currentAnalysis && (
              <div>
                {attemptNumber === 2 && <RespeakComparison attempt1={attempt1Analysis} attempt2={attempt2Analysis} />}
                <FluencyMirror
                  scenario={selectedScenario}
                  attemptNumber={attemptNumber}
                  analysis={currentAnalysis}
                  rawTranscript={voice.rawTranscript}
                  cleanedTranscript={voice.cleanedTranscript}
                  audioUrl={isSampleSession ? '' : voice.audioUrl}
                  hasRoleContext={hasRoleContext}
                  pollyVoice={settings.pollyVoice}
                  onStartRespeak={() => beginCapture(2)}
                  onPracticeFollowUp={handlePracticeFollowUp}
                  onRetrySameAttempt={() => beginCapture(attemptNumber)}
                  onBackToSetup={handleBackToSetup}
                  onOpenAwsSettings={openAwsSettings}
                />
              </div>
            )}
          </>
        )}
      </main>

      {profileRequiredModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setProfileRequiredModal(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="fm-role-error-title"
            aria-describedby="fm-role-error-desc"
            className="w-full max-w-md rounded-2xl bg-white border border-rose-200 shadow-2xl p-5 sm:p-6 space-y-4 fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 shrink-0">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </span>
              <div className="flex-1 min-w-0">
                <h2 id="fm-role-error-title" className="text-base font-semibold text-zinc-950 tracking-tight">
                  Target Role &amp; Resume Profile Required
                </h2>
                <p id="fm-role-error-desc" className="text-xs sm:text-sm text-zinc-600 mt-1 leading-relaxed">
                  Please click <strong>Load Demo</strong> (or paste a job description / upload your resume PDF) in the{' '}
                  <strong>Target Role &amp; Resume Profile</strong> panel before clicking <strong>Try Sample Answer</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={scrollToRoleProfile}
                aria-label="Close error dialog"
                className="text-zinc-400 hover:text-zinc-700 p-1 rounded-md transition-colors"
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={scrollToRoleProfile}
                className="btn btn-ghost btn-sm w-full sm:w-auto justify-center"
              >
                Go to Role Profile
              </button>
              <button
                type="button"
                onClick={handleLoadDemoProfile}
                disabled={contextLoading}
                className="btn btn-accent btn-sm w-full sm:w-auto justify-center"
              >
                {contextLoading ? 'Loading Demo Profile…' : 'Load Demo Profile'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
