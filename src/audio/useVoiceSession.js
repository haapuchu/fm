import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
} from '@aws-sdk/client-transcribe-streaming';
import { getTranscribeCredentialsProvider, loadAwsRuntimeConfig } from '../aws/awsSession.js';
import { encodeWavBytes, mergeInt16Chunks } from './wavUtils.js';

const REGIONAL_LOCALE_MAP = {
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
};

function createAsyncAudioQueue() {
  const queue = [];
  const waiters = [];
  let closed = false;

  return {
    push(pcmBytes) {
      if (closed) return;
      if (waiters.length > 0) {
        const resolve = waiters.shift();
        resolve({ value: { AudioEvent: { AudioChunk: pcmBytes } }, done: false });
      } else {
        queue.push(pcmBytes);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      while (waiters.length > 0) {
        const resolve = waiters.shift();
        resolve({ value: undefined, done: true });
      }
    },
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (queue.length > 0) {
          const nextBytes = queue.shift();
          yield { AudioEvent: { AudioChunk: nextBytes } };
          continue;
        }
        if (closed) return;
        const item = await new Promise((resolve) => waiters.push(resolve));
        if (item.done) return;
        yield item.value;
      }
    },
  };
}

function buildTranscriptFromSegments(committedSegments, partialSegment) {
  const committedText = committedSegments.map((s) => s.text).join(' ').trim();
  const partialText = partialSegment?.text?.trim() || '';
  return [committedText, partialText].filter(Boolean).join(' ').trim();
}

export function useVoiceSession() {
  const [status, setStatus] = useState('idle'); // idle | connecting | recording | finalizing | error
  const [elapsedSec, setElapsedSec] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0);
  const [noiseWarning, setNoiseWarning] = useState('');
  const [liveNudge, setLiveNudge] = useState('');
  const [silenceFreezes, setSilenceFreezes] = useState([]);
  const [rawTranscript, setRawTranscript] = useState('');
  const [cleanedTranscript, setCleanedTranscript] = useState('');
  const [wordTimings, setWordTimings] = useState([]);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioBlob, setAudioBlob] = useState(null);
  const [captureError, setCaptureError] = useState('');
  const [transcribeActive, setTranscribeActive] = useState(false);

  const audioCtxRef = useRef(null);
  const streamRef = useRef(null);
  const workletRef = useRef(null);
  const timerRef = useRef(null);

  const pcmChunksRef = useRef([]);
  const audioQueueRef = useRef(null);
  const transcribePromiseRef = useRef(null);
  const transcribeAbortRef = useRef(null);

  const committedSegmentsRef = useRef([]);
  const partialSegmentRef = useRef(null);
  const committedWordTimingsRef = useRef([]);

  const freezesRef = useRef([]);
  const silenceStartRef = useRef(null);
  const speechStartedRef = useRef(false);
  const startTsRef = useRef(0);
  const ambientSamplesRef = useRef([]);
  const nudge15FiredRef = useRef(false);
  const targetSecRef = useRef(45);
  const modeRef = useRef('transcribe_en_in');

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioQueueRef.current) {
      audioQueueRef.current.close();
    }
    if (workletRef.current) {
      try {
        workletRef.current.disconnect();
      } catch {
        // ignore
      }
      workletRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
      if (transcribeAbortRef.current) {
        try {
          transcribeAbortRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, [cleanupMedia]);

  const stopRecording = useCallback(
    async ({ manualDictatedText = '' } = {}) => {
      setStatus('finalizing');
      const totalDuration = Math.max(1, Number(((Date.now() - startTsRef.current) / 1000).toFixed(1)));

      if (silenceStartRef.current !== null) {
        const freezeDur = (Date.now() - silenceStartRef.current) / 1000;
        if (freezeDur >= 1.2) {
          freezesRef.current = [
            ...freezesRef.current,
            {
              startSec: Number(((silenceStartRef.current - startTsRef.current) / 1000).toFixed(1)),
              durationSec: Number(freezeDur.toFixed(1)),
            },
          ];
        }
        silenceStartRef.current = null;
      }
      setSilenceFreezes(freezesRef.current);

      cleanupMedia();

      // Wait briefly for Amazon Transcribe Streaming final result flush
      if (transcribePromiseRef.current) {
        await Promise.race([
          transcribePromiseRef.current,
          new Promise((resolve) => setTimeout(resolve, 3500)),
        ]);
        transcribePromiseRef.current = null;
      }
      if (transcribeAbortRef.current) {
        try {
          transcribeAbortRef.current.abort();
        } catch {
          // ignore
        }
        transcribeAbortRef.current = null;
      }

      // Build playable 16 kHz WAV Blob for instant scrubbing + S3 upload
      const merged = mergeInt16Chunks(pcmChunksRef.current);
      let nextBlob = null;
      if (merged.length > 0) {
        const wavBytes = encodeWavBytes(merged, 16000);
        nextBlob = new Blob([wavBytes], { type: 'audio/wav' });
        setAudioBlob(nextBlob);
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(nextBlob);
        });
      } else {
        setAudioBlob(null);
      }

      const finalTranscribed = buildTranscriptFromSegments(
        committedSegmentsRef.current,
        partialSegmentRef.current
      );
      const finalManual = manualDictatedText.trim();
      const resolvedRaw = finalManual || finalTranscribed;
      const resolvedClean = finalTranscribed || finalManual;

      const timings = committedWordTimingsRef.current;
      setWordTimings(timings);
      setRawTranscript(resolvedRaw);
      setCleanedTranscript(resolvedClean);
      setTranscribeActive(false);
      setStatus('idle');

      return {
        rawTranscript: resolvedRaw,
        cleanedTranscript: resolvedClean,
        durationSec: totalDuration,
        silenceFreezes: freezesRef.current,
        wordTimings: timings,
        audioBlob: nextBlob,
      };
    },
    [cleanupMedia]
  );

  const startRecording = useCallback(
    async ({
      captureMode = 'transcribe_en_in',
      whisperMode = false,
      targetSec = 45,
      languageCode = 'hi',
      vocabularyName = '',
      vocabularyReady = false,
      cognitoSession = null,
      onAutoTimerEnd,
    }) => {
      setCaptureError('');
      setNoiseWarning('');
      setLiveNudge('');
      setSilenceFreezes([]);
      setRawTranscript('');
      setCleanedTranscript('');
      setWordTimings([]);
      setElapsedSec(0);
      setTranscribeActive(false);

      modeRef.current = captureMode;
      targetSecRef.current = targetSec;
      pcmChunksRef.current = [];
      committedSegmentsRef.current = [];
      partialSegmentRef.current = null;
      committedWordTimingsRef.current = [];
      freezesRef.current = [];
      silenceStartRef.current = null;
      speechStartedRef.current = false;
      ambientSamplesRef.current = [];
      nudge15FiredRef.current = false;

      setStatus('connecting');

      try {
        // Request microphone with browser noiseSuppression + echoCancellation
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: !whisperMode,
          },
        });
        streamRef.current = stream;

        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        audioCtxRef.current = audioCtx;
        await audioCtx.audioWorklet.addModule('/pcm-worklet.js');

        const source = audioCtx.createMediaStreamSource(stream);
        const gainNode = audioCtx.createGain();
        // Hostel Whisper Mode boosts quiet speech 3.2x
        gainNode.gain.value = whisperMode ? 3.2 : 1.0;

        const workletNode = new AudioWorkletNode(audioCtx, 'pcm-16k-worklet');
        workletRef.current = workletNode;

        const silentSink = audioCtx.createGain();
        silentSink.gain.value = 0;

        source.connect(gainNode);
        gainNode.connect(workletNode);
        workletNode.connect(silentSink);
        silentSink.connect(audioCtx.destination);

        // Start Amazon Transcribe Streaming WebSocket if Cognito Identity Pool is configured
        const awsCfg = await loadAwsRuntimeConfig();
        const creds = captureMode !== 'offline_mic' ? getTranscribeCredentialsProvider(awsCfg, cognitoSession) : null;

        let queue = null;
        if (creds) {
          queue = createAsyncAudioQueue();
          audioQueueRef.current = queue;
          const abortController = new AbortController();
          transcribeAbortRef.current = abortController;

          const transcribeClient = new TranscribeStreamingClient({
            region: awsCfg.transcribeRegion || 'ap-southeast-1',
            credentials: creds,
          });

          const isMultilingual = captureMode === 'transcribe_multilingual';
          const regionalLocale = REGIONAL_LOCALE_MAP[languageCode] || 'hi-IN';

          const commandParams = {
            MediaEncoding: 'pcm',
            MediaSampleRateHertz: 16000,
            AudioStream: queue,
            ...(isMultilingual
              ? {
                  IdentifyMultipleLanguages: true,
                  LanguageOptions: `en-IN,${regionalLocale}`,
                }
              : {
                  LanguageCode: 'en-IN',
                  ...(vocabularyName && vocabularyReady ? { VocabularyName: vocabularyName } : {}),
                }),
          };

          setTranscribeActive(true);
          transcribePromiseRef.current = (async () => {
            try {
              const response = await transcribeClient.send(
                new StartStreamTranscriptionCommand(commandParams),
                { abortSignal: abortController.signal }
              );

              if (response.TranscriptResultStream) {
                for await (const event of response.TranscriptResultStream) {
                  const results = event?.TranscriptEvent?.Transcript?.Results || [];
                  for (const result of results) {
                    const alt = result?.Alternatives?.[0];
                    if (!alt) continue;
                    const text = alt.Transcript || '';

                    if (result.IsPartial) {
                      partialSegmentRef.current = { text };
                    } else {
                      partialSegmentRef.current = null;
                      if (text.trim()) {
                        committedSegmentsRef.current.push({ text: text.trim() });
                      }
                      const items = alt.Items || [];
                      for (const item of items) {
                        if (item.Type === 'pronunciation' && item.Content) {
                          committedWordTimingsRef.current.push({
                            word: item.Content,
                            startSec: Number(item.StartTime || 0),
                            endSec: Number(item.EndTime || 0),
                          });
                        }
                      }
                    }

                    const combined = buildTranscriptFromSegments(
                      committedSegmentsRef.current,
                      partialSegmentRef.current
                    );
                    setRawTranscript(combined);
                    setCleanedTranscript(combined);
                  }
                }
              }
            } catch (streamErr) {
              if (streamErr?.name !== 'AbortError') {
                setTranscribeActive(false);
                setCaptureError(
                  `Amazon Transcribe stream warning: ${streamErr.message || 'Check Cognito permissions or switch to Offline Mic mode.'}`
                );
              }
            }
          })();
        }

        const rmsSpeechThreshold = whisperMode ? 0.01 : 0.015;
        startTsRef.current = Date.now();
        // Keep ~100-200ms audio slices streaming smoothly by also flushing chunk buffers
        workletNode.port.onmessage = (event) => {
          const { type, rms, pcm } = event.data;
          const now = Date.now();
          const secElapsed = (now - startTsRef.current) / 1000;

          if (type === 'rms') {
            setVolumeLevel(Math.min(100, Math.round(rms * 600)));

            if (secElapsed <= 2.0) {
              ambientSamplesRef.current.push(rms);
              if (ambientSamplesRef.current.length >= 10 && !whisperMode) {
                const avg =
                  ambientSamplesRef.current.reduce((a, b) => a + b, 0) / ambientSamplesRef.current.length;
                if (avg > 0.085) {
                  setNoiseWarning('High background noise detected: move closer or enable Whisper Mode.');
                }
              }
            }

            if (rms >= rmsSpeechThreshold) {
              speechStartedRef.current = true;
              if (silenceStartRef.current !== null) {
                const freezeDur = (now - silenceStartRef.current) / 1000;
                if (freezeDur >= 1.2) {
                  const newFreeze = {
                    startSec: Number(((silenceStartRef.current - startTsRef.current) / 1000).toFixed(1)),
                    durationSec: Number(freezeDur.toFixed(1)),
                  };
                  freezesRef.current = [...freezesRef.current, newFreeze];
                  setSilenceFreezes(freezesRef.current);
                }
                silenceStartRef.current = null;
                setLiveNudge('');
              }
            } else if (speechStartedRef.current) {
              if (silenceStartRef.current === null) {
                silenceStartRef.current = now;
              } else {
                const gap = (now - silenceStartRef.current) / 1000;
                if (gap >= 2.4) {
                  setLiveNudge('Nudge: Take a quick breath and state your next concrete point.');
                }
              }
            }
          }

          if (type === 'chunk' && pcm) {
            const int16 = new Int16Array(pcm);
            pcmChunksRef.current.push(int16);
            if (queue) {
              // Slice 1-second 32KB PCM buffer into 8KB (~250ms) frames for low-latency Transcribe streaming
              const rawBytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
              const frameSize = 8000;
              for (let offset = 0; offset < rawBytes.length; offset += frameSize) {
                queue.push(rawBytes.slice(offset, offset + frameSize));
              }
            }
          }
        };

        setStatus('recording');

        timerRef.current = setInterval(() => {
          const sec = Math.floor((Date.now() - startTsRef.current) / 1000);
          setElapsedSec(sec);
          if (sec >= 15 && !nudge15FiredRef.current) {
            nudge15FiredRef.current = true;
            setLiveNudge('15s mark: Make sure you have stated your direct core answer!');
          }
          if (sec >= targetSecRef.current && onAutoTimerEnd) {
            onAutoTimerEnd();
          }
        }, 250);
      } catch (err) {
        cleanupMedia();
        setTranscribeActive(false);
        setStatus('error');
        setCaptureError(err.message || 'Microphone or Amazon Transcribe connection error.');
      }
    },
    [cleanupMedia]
  );

  return {
    status,
    elapsedSec,
    volumeLevel,
    noiseWarning,
    liveNudge,
    silenceFreezes,
    rawTranscript,
    cleanedTranscript,
    wordTimings,
    audioUrl,
    audioBlob,
    captureError,
    transcribeActive,
    startRecording,
    stopRecording,
    setRawTranscript,
    setCleanedTranscript,
  };
}
