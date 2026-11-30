import React, { useState } from 'react';
import {
  confirmCognitoStudent,
  saveStoredCognitoSession,
  signInCognitoStudent,
  signUpCognitoStudent,
} from '../aws/awsSession.js';

export function getCaptureModeLabel(captureMode, hasCognitoIdentity) {
  if (captureMode === 'offline_mic') return 'Offline Mic + RMS';
  if (!hasCognitoIdentity) return 'Local Demo Mode';
  if (captureMode === 'transcribe_multilingual') return 'Transcribe Multi-Lang';
  return 'Transcribe + Custom Vocab';
}

export function ApiKeyPanel({
  isOpen,
  onClose,
  settings,
  onChange,
  awsStatus,
  awsConfig,
  cognitoSession,
  onChangeCognitoSession,
}) {
  const [authMode, setAuthMode] = useState('signin'); // signin | signup | confirm
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');

  if (!isOpen) return null;

  const hasCognito = Boolean(awsConfig?.identityPoolId);
  const hasUserPool = Boolean(awsConfig?.userPoolClientId);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthErr('');
    setAuthMsg('');
    setAuthLoading(true);
    try {
      if (authMode === 'signup') {
        const res = await signUpCognitoStudent({ email, password });
        if (res.userConfirmed) {
          const session = await signInCognitoStudent({ email, password });
          onChangeCognitoSession(session);
          setAuthMsg('Signed in with Amazon Cognito.');
        } else {
          setAuthMode('confirm');
          setAuthMsg('Verification code sent to your email via Amazon Cognito.');
        }
      } else if (authMode === 'confirm') {
        await confirmCognitoStudent({ email, code: confirmCode });
        const session = await signInCognitoStudent({ email, password });
        onChangeCognitoSession(session);
        setAuthMsg('Verified and signed in with Amazon Cognito.');
      } else {
        const session = await signInCognitoStudent({ email, password });
        onChangeCognitoSession(session);
        setAuthMsg('Signed in with Amazon Cognito.');
      }
    } catch (err) {
      setAuthErr(err.message || 'Amazon Cognito authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = () => {
    saveStoredCognitoSession(null);
    onChangeCognitoSession(null);
    setAuthMsg('Switched to Amazon Cognito Guest Identity.');
    setAuthErr('');
  };

  return (
    <div id="fm-capture-settings" className="card p-5 mb-6 fade-in border-zinc-300 scroll-mt-6">
      <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-zinc-100">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-900">AWS Engine &amp; Cohort Settings</h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-blue-50 text-blue-700 border border-blue-200/80">
              100% AWS Core
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Zero third-party API keys required. Powered by Amazon Transcribe Streaming, Amazon Bedrock Nova, Amazon Polly, DynamoDB, S3, and Cognito.
          </p>
        </div>
        <button type="button" onClick={onClose} className="btn btn-ghost btn-sm shrink-0">
          Done
        </button>
      </div>

      {/* Live AWS Service Status Badges */}
      <div className="mb-4 flex flex-wrap gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 border border-zinc-200 text-zinc-700">
          <span className={`w-1.5 h-1.5 rounded-full ${hasCognito ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          Transcribe ({awsConfig?.transcribeRegion || 'ap-southeast-1'})
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 border border-zinc-200 text-zinc-700">
          <span className={`w-1.5 h-1.5 rounded-full ${awsStatus?.services?.bedrock ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          Bedrock Nova ({awsConfig?.region || 'ap-south-1'})
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 border border-zinc-200 text-zinc-700">
          <span className={`w-1.5 h-1.5 rounded-full ${awsStatus?.services?.polly ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          Polly Kajal/Aditi
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 border border-zinc-200 text-zinc-700">
          <span className={`w-1.5 h-1.5 rounded-full ${awsConfig?.ddbConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          DynamoDB {awsConfig?.ddbConfigured ? 'Connected' : 'Local Fallback'}
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-50 border border-zinc-200 text-zinc-700">
          <span className={`w-1.5 h-1.5 rounded-full ${awsConfig?.s3Configured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          S3 Audio {awsConfig?.s3Configured ? 'Connected' : 'Local Blob'}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 text-sm">
        <div>
          <label htmlFor="fm-capture-mode-select" className="block font-medium text-zinc-700 mb-1.5">
            Amazon Transcribe Capture Mode
          </label>
          <select
            id="fm-capture-mode-select"
            value={settings.captureMode}
            onChange={(e) => onChange({ ...settings, captureMode: e.target.value })}
            className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="transcribe_en_in">Amazon Transcribe en-IN + Custom Vocabulary (Recommended)</option>
            <option value="transcribe_multilingual">Amazon Transcribe Multi-Language (en-IN + Regional)</option>
            <option value="offline_mic">Offline Mic + RMS Freeze Tracker (0 Transcribe Minutes)</option>
          </select>
          <p className="text-xs text-zinc-500 mt-1">
            {settings.captureMode === 'transcribe_en_in'
              ? 'Streams 16 kHz PCM via Cognito STS with resume Custom Vocabulary & exact word timestamps.'
              : settings.captureMode === 'transcribe_multilingual'
                ? 'Detects Indian English + your chosen regional language without custom vocabulary.'
                : 'Records 16 kHz WAV & >1.2s freezes locally without consuming Transcribe Free Tier minutes.'}
          </p>
        </div>

        <div>
          <label htmlFor="fm-bedrock-model-select" className="block font-medium text-zinc-700 mb-1.5">
            Amazon Bedrock Coaching Model
          </label>
          <select
            id="fm-bedrock-model-select"
            value={settings.bedrockModel}
            onChange={(e) => onChange({ ...settings, bedrockModel: e.target.value })}
            className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="nova-2-lite">Amazon Nova 2 Lite (Recommended)</option>
            <option value="nova-lite">Amazon Nova Lite 1.0</option>
            <option value="nova-micro">Amazon Nova Micro 1.0 (Ultra-Low Cost)</option>
            <option value="local">Local Deterministic Rules Engine (0 Bedrock Tokens)</option>
          </select>
          <p className="text-xs text-zinc-500 mt-1">
            Automatically cascades to Nova Micro and local deterministic fallback if throttled.
          </p>
        </div>

        <div>
          <label htmlFor="fm-polly-voice-select" className="block font-medium text-zinc-700 mb-1.5">
            Amazon Polly Pacing Voice
          </label>
          <select
            id="fm-polly-voice-select"
            value={settings.pollyVoice}
            onChange={(e) => onChange({ ...settings, pollyVoice: e.target.value })}
            className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="Kajal">Kajal · Neural Indian English (Recommended)</option>
            <option value="Aditi">Aditi · Standard Bilingual (en-IN / hi-IN)</option>
            <option value="Raveena">Raveena · Standard Indian English</option>
          </select>
          <p className="text-xs text-zinc-500 mt-1">
            Powers audio pacing playback for 30s tightened scripts &amp; follow-up probes (cached in browser).
          </p>
        </div>

        <div>
          <label htmlFor="fm-cohort-code-input" className="block font-medium text-zinc-700 mb-1.5">
            Campus Placement Cohort Code
          </label>
          <input
            id="fm-cohort-code-input"
            type="text"
            value={settings.cohortCode}
            onChange={(e) =>
              onChange({
                ...settings,
                cohortCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32),
              })
            }
            placeholder="CAMPUS-DEMO-2026"
            className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2 text-sm font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <p className="text-xs text-zinc-500 mt-1">
            Logs anonymized Attempt 1→2 readiness metrics to DynamoDB for your college placement cell.
          </p>
        </div>
      </div>

      {/* Optional Amazon Cognito Student Account Box */}
      <div className="mt-4 pt-4 border-t border-zinc-100">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-800 uppercase tracking-wide">
              Amazon Cognito Student Sync <span className="font-normal text-zinc-400">(Optional)</span>
            </h3>
            <p className="text-xs text-zinc-500">
              {cognitoSession
                ? `Signed in as ${cognitoSession.email} · Crutch Memory & S3 audio sync across devices.`
                : 'Currently practicing as Guest Identity — sign in only if you want cross-device S3 & DynamoDB sync.'}
            </p>
          </div>
          {cognitoSession && (
            <button type="button" onClick={handleSignOut} className="btn btn-ghost btn-sm text-red-600">
              Sign Out
            </button>
          )}
        </div>

        {!cognitoSession && hasUserPool && (
          <form onSubmit={handleAuthSubmit} className="grid gap-2 sm:grid-cols-4 items-end mt-2">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@college.edu"
              className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900"
            />
            {authMode !== 'confirm' ? (
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (8+ chars)"
                className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900"
              />
            ) : (
              <input
                type="text"
                required
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                placeholder="6-digit email code"
                className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900"
              />
            )}
            <button type="submit" disabled={authLoading} className="btn btn-primary btn-sm justify-center">
              {authLoading ? 'Working…' : authMode === 'signup' ? 'Create Account' : authMode === 'confirm' ? 'Confirm Code' : 'Sign In'}
            </button>
            <div className="flex gap-2 text-[11px] text-blue-600">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                  setAuthErr('');
                }}
                className="underline underline-offset-2"
              >
                {authMode === 'signin' ? 'New student? Sign up' : 'Back to Sign In'}
              </button>
            </div>
          </form>
        )}

        {authMsg && <p className="text-xs text-emerald-700 mt-2">{authMsg}</p>}
        {authErr && <p className="text-xs text-red-600 mt-2">{authErr}</p>}
      </div>
    </div>
  );
}
