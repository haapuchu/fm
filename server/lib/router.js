import { AWS_REGION, AWS_TRANSCRIBE_REGION } from './awsClients.js';
import { analyzeFluencyWithBedrock, extractResumeContextWithBedrock } from './bedrock.js';
import { fetchJobPostingFromUrl } from './jobFetcher.js';
import { extractPdfResumeText } from './pdfExtractor.js';
import { synthesizePollySpeech } from './polly.js';
import {
  createAudioUploadUrl,
  getCohortReadinessSummary,
  getMediaBucket,
  getTableName,
  getUserSessionsAndMemory,
  saveSessionRecord,
} from './store.js';
import { ensureTranscribeVocabulary, getTranscribeVocabularyStatus } from './transcribeVocab.js';

export function buildPublicAwsConfig() {
  return {
    region: AWS_REGION,
    transcribeRegion: AWS_TRANSCRIBE_REGION,
    identityPoolId: process.env.COGNITO_IDENTITY_POOL_ID?.trim() || '',
    userPoolId: process.env.COGNITO_USER_POOL_ID?.trim() || '',
    userPoolClientId: process.env.COGNITO_USER_POOL_CLIENT_ID?.trim() || '',
    s3Configured: Boolean(getMediaBucket()),
    ddbConfigured: Boolean(getTableName()),
    defaultBedrockModel: 'nova-2-lite',
    defaultPollyVoice: process.env.POLLY_VOICE_ID || 'Kajal',
  };
}

export async function dispatchApiRequest({ method = 'GET', path = '/', body = {}, query = {} }) {
  const cleanMethod = String(method).toUpperCase();
  const cleanPath = String(path).split('?')[0];

  if (cleanMethod === 'GET' && cleanPath === '/api/health') {
    const cfg = buildPublicAwsConfig();
    return {
      status: 200,
      payload: {
        ok: true,
        cloudProvider: 'AWS',
        region: AWS_REGION,
        transcribeRegion: AWS_TRANSCRIBE_REGION,
        services: {
          bedrock: true,
          transcribe: true,
          polly: true,
          textract: true,
          dynamodb: cfg.ddbConfigured,
          s3: cfg.s3Configured,
          cognito: Boolean(cfg.identityPoolId),
        },
        models: {
          primary: process.env.BEDROCK_MODEL_ID || 'global.amazon.nova-2-lite-v1:0',
          fallback: process.env.BEDROCK_FALLBACK_MODEL_ID || 'apac.amazon.nova-lite-v1:0',
          fast: process.env.BEDROCK_FAST_MODEL_ID || 'apac.amazon.nova-micro-v1:0',
        },
      },
    };
  }

  if (cleanMethod === 'GET' && cleanPath === '/api/config') {
    return {
      status: 200,
      payload: buildPublicAwsConfig(),
    };
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/job-context') {
    try {
      const jobUrl = body?.jobUrl?.trim() || '';
      if (!jobUrl) {
        return { status: 400, payload: { error: 'EMPTY_URL', message: 'Provide a job posting URL.' } };
      }
      const result = await fetchJobPostingFromUrl(jobUrl);
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 400,
        payload: { error: 'JOB_FETCH_ERROR', message: err.message || 'Unable to parse job posting URL.' },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/resume-context') {
    try {
      let resumeText = body?.resumeText?.trim() || '';
      const jobText = body?.jobText?.trim() || '';
      const jobUrl = body?.jobUrl?.trim() || '';
      const bedrockModel = body?.bedrockModel || 'nova-2-lite';
      let extractionEngine = 'text';

      if (body?.pdfBase64) {
        try {
          const pdfOut = await extractPdfResumeText(body.pdfBase64);
          resumeText = pdfOut.text;
          extractionEngine = pdfOut.extractionEngine;
        } catch (pdfErr) {
          return {
            status: 400,
            payload: {
              error: pdfErr.code || 'INVALID_PDF',
              message: pdfErr.message || 'Unable to read this PDF file.',
            },
          };
        }
      }

      if (!resumeText && !jobText) {
        return {
          status: 400,
          payload: {
            error: 'EMPTY_CONTEXT',
            message: 'Provide resume/project text, upload a PDF, or paste a job description.',
          },
        };
      }

      let result;
      try {
        result = await extractResumeContextWithBedrock({
          bedrockModel,
          resumeText,
          jobText,
          jobUrl,
        });
      } catch (bedrockErr) {
        const fallback = await extractResumeContextWithBedrock({
          bedrockModel: 'local',
          resumeText,
          jobText,
          jobUrl,
        });
        result = {
          ...fallback,
          awsWarning:
            'Amazon Bedrock Nova verification is pending on this AWS account — synced Transcribe Custom Vocabulary and role drills via AWS Lambda deterministic extractor.',
        };
      }

      // Optionally register/check Amazon Transcribe Custom Vocabulary in ap-southeast-1 (non-blocking if offline)
      let transcribeVocab = null;
      if (body?.syncVocabulary !== false && Array.isArray(result.dictionaryContext) && result.dictionaryContext.length > 0) {
        try {
          transcribeVocab = await ensureTranscribeVocabulary(result.dictionaryContext);
        } catch (vocabErr) {
          transcribeVocab = {
            vocabularyName: '',
            status: 'LOCAL_ONLY',
            message: String(vocabErr.message || 'Transcribe vocabulary sync skipped').slice(0, 120),
          };
        }
      }

      return {
        status: 200,
        payload: {
          ...result,
          extractionEngine,
          transcribeVocab,
          extractedResumeText: resumeText ? resumeText.slice(0, 6000) : '',
        },
      };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'RESUME_CONTEXT_ERROR', message: err.message || 'Failed to extract resume context.' },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/transcribe/vocabulary') {
    try {
      if (body?.vocabularyName && !Array.isArray(body?.terms)) {
        const status = await getTranscribeVocabularyStatus(body.vocabularyName);
        return { status: 200, payload: status };
      }
      const res = await ensureTranscribeVocabulary(body?.terms || []);
      return { status: 200, payload: res };
    } catch (err) {
      return {
        status: 502,
        payload: { error: 'TRANSCRIBE_VOCAB_ERROR', message: err.message || 'Unable to sync Transcribe vocabulary.' },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/analyze') {
    try {
      const {
        prompt,
        category = 'Campus Placement',
        roleFocus = '',
        rawTranscript = '',
        cleanedTranscript = '',
        durationSec = 30,
        silenceFreezes = [],
        wordTimings = [],
        dictionaryContext = [],
        resumeContextText = '',
        jobContextText = '',
        jobUrl = '',
        bedrockModel = 'nova-2-lite',
      } = body || {};

      if (!rawTranscript.trim() && !cleanedTranscript.trim()) {
        return {
          status: 400,
          payload: {
            error: 'NO_TRANSCRIPT',
            message: 'No speech transcript was captured. Please re-record or run the Sample Demo.',
          },
        };
      }

      let analysis;
      try {
        analysis = await analyzeFluencyWithBedrock({
          bedrockModel,
          prompt: prompt || 'Explain your work clearly',
          category,
          roleFocus,
          rawTranscript,
          cleanedTranscript,
          durationSec,
          silenceFreezes,
          wordTimings,
          dictionaryContext,
          resumeContextText,
          jobContextText,
          jobUrl,
        });
      } catch (bedrockErr) {
        const fallback = await analyzeFluencyWithBedrock({
          bedrockModel: 'local',
          prompt: prompt || 'Explain your work clearly',
          category,
          roleFocus,
          rawTranscript,
          cleanedTranscript,
          durationSec,
          silenceFreezes,
          wordTimings,
          dictionaryContext,
          resumeContextText,
          jobContextText,
          jobUrl,
        });
        analysis = {
          ...fallback,
          awsWarning:
            'Amazon Bedrock Nova account verification is pending — scored on AWS Lambda Rules Engine with live Amazon Transcribe timings & Amazon Polly Kajal.',
        };
      }

      return { status: 200, payload: analysis };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'ANALYZE_ERROR', message: err.message || 'Failed to analyze fluency session.' },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/polly/synthesize') {
    try {
      const result = await synthesizePollySpeech({
        text: body?.text || '',
        voice: body?.voice || 'Kajal',
        ratePct: body?.ratePct || 96,
      });
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 502,
        payload: {
          error: 'POLLY_ERROR',
          message: err.message || 'Amazon Polly synthesis unavailable.',
        },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/sessions/upload-url') {
    try {
      const result = await createAudioUploadUrl({
        userId: body?.userId || 'guest-default',
        contentType: body?.contentType || 'audio/wav',
      });
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'S3_PRESIGN_ERROR', message: err.message || 'Unable to generate S3 upload URL.' },
      };
    }
  }

  if (cleanMethod === 'POST' && cleanPath === '/api/sessions') {
    try {
      const result = await saveSessionRecord(body || {});
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'SESSION_SAVE_ERROR', message: err.message || 'Unable to save session to DynamoDB.' },
      };
    }
  }

  if (cleanMethod === 'GET' && cleanPath === '/api/sessions') {
    try {
      const userId = query?.userId || 'guest-default';
      const result = await getUserSessionsAndMemory(userId);
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'SESSION_FETCH_ERROR', message: err.message || 'Unable to load DynamoDB sessions.' },
      };
    }
  }

  if (cleanMethod === 'GET' && cleanPath.startsWith('/api/cohort/')) {
    try {
      const code = decodeURIComponent(cleanPath.slice('/api/cohort/'.length));
      const result = await getCohortReadinessSummary(code);
      return { status: 200, payload: result };
    } catch (err) {
      return {
        status: 500,
        payload: { error: 'COHORT_FETCH_ERROR', message: err.message || 'Unable to query cohort readiness.' },
      };
    }
  }

  return {
    status: 404,
    payload: { error: 'NOT_FOUND', message: `Unknown API route: ${cleanMethod} ${cleanPath}` },
  };
}
