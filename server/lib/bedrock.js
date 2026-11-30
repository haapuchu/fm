import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { bedrockRuntimeClient } from './awsClients.js';
import {
  analyzeTranscriptSubstance,
  buildLocalFluencyAnalysis,
  buildLowSubstanceGuidance,
  detectCrutchesAndTimestamps,
  extractLocalResumeContext,
} from './localAnalyzer.js';

const MODEL_ALIASES = {
  'nova-2-lite': process.env.BEDROCK_MODEL_ID || 'global.amazon.nova-2-lite-v1:0',
  'nova-lite': process.env.BEDROCK_FALLBACK_MODEL_ID || 'apac.amazon.nova-lite-v1:0',
  'nova-micro': process.env.BEDROCK_FAST_MODEL_ID || 'apac.amazon.nova-micro-v1:0',
};

function formatModelDisplayName(modelId = '') {
  if (modelId.includes('nova-2-lite')) return 'Amazon Nova 2 Lite';
  if (modelId.includes('nova-lite')) return 'Amazon Nova Lite';
  if (modelId.includes('nova-micro')) return 'Amazon Nova Micro';
  return modelId || 'Amazon Bedrock Nova';
}

function extractJsonObject(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1) return null;
  return JSON.parse(raw.slice(firstBrace, lastBrace + 1));
}

function resolveCandidateModels(preferred = 'nova-2-lite') {
  const primary = MODEL_ALIASES[preferred] || (preferred && preferred.includes('nova') ? preferred : MODEL_ALIASES['nova-2-lite']);
  return [
    ...new Set([
      primary,
      MODEL_ALIASES['nova-2-lite'],
      MODEL_ALIASES['nova-lite'],
      MODEL_ALIASES['nova-micro'],
    ]),
  ].filter(Boolean);
}

async function converseJson({ systemText, userText, preferredModel = 'nova-2-lite', maxTokens = 1200 }) {
  const candidates = resolveCandidateModels(preferredModel);
  let lastError = null;

  for (const modelId of candidates) {
    try {
      const response = await bedrockRuntimeClient.send(
        new ConverseCommand({
          modelId,
          system: [{ text: systemText }],
          messages: [{ role: 'user', content: [{ text: userText }] }],
          inferenceConfig: {
            maxTokens,
            temperature: 0.3,
          },
        }),
        { abortSignal: AbortSignal.timeout(15000) }
      );

      const text =
        response.output?.message?.content
          ?.map((block) => block.text || '')
          .join('\n')
          .trim() || '';

      return {
        text,
        modelId,
        modelUsed: formatModelDisplayName(modelId),
        usage: response.usage || null,
      };
    } catch (err) {
      lastError = err;
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '');
      // Retry across inference profiles only for transient capacity/profile routing issues;
      // fail fast on explicit account verification or validation blocks so fallback triggers cleanly.
      const nonRetryable = /AccessDeniedException|ValidationException/i.test(`${errName} ${errMsg}`);
      if (nonRetryable && !/inference profile|not supported/i.test(errMsg)) {
        throw err;
      }
    }
  }

  throw lastError || new Error('Amazon Bedrock request failed across Nova models.');
}

export async function analyzeFluencyWithBedrock({
  bedrockModel = 'nova-2-lite',
  prompt,
  category,
  roleFocus,
  rawTranscript,
  cleanedTranscript,
  durationSec,
  silenceFreezes,
  wordTimings = [],
  dictionaryContext = [],
  resumeContextText = '',
  jobContextText = '',
  jobUrl = '',
}) {
  const sourceRaw = (rawTranscript || cleanedTranscript || '').trim();
  const sourceClean = (cleanedTranscript || rawTranscript || '').trim();
  const deterministic = detectCrutchesAndTimestamps(sourceRaw, durationSec, silenceFreezes, wordTimings);

  if (bedrockModel === 'local') {
    return buildLocalFluencyAnalysis({
      prompt,
      category,
      rawTranscript: sourceRaw,
      cleanedTranscript: sourceClean,
      durationSec,
      silenceFreezes,
      wordTimings,
      resumeContextText,
      jobContextText,
    });
  }

  const hasRoleContext = Boolean(resumeContextText.trim() || jobContextText.trim());

  const systemText = `You are Fluency Mirror on Amazon Bedrock, a spoken-clarity coach and realistic technical interviewer for Tier 2/3 Indian college graduates and early-career engineers.
Never critique accent. Return strictly valid JSON with no extra prose.
STRICT EVIDENCE-GROUNDING RULE:
- NEVER invent technical claims, metrics, numbers, project details, tools, or ideas that the speaker did NOT actually say.
- Every anchorBeat and every sentence in tightenedScript MUST reflect ONLY what the speaker actually said.
- If the transcript is empty, off-topic, filler-only, or has no substantive answer, state clearly in anchorBeats and tightenedScript that no core answer was spoken yet and give a concrete opening cue.`;

  const userText = `Analyze this spoken response and return strictly a JSON object.

Focus areas:
1) Time-to-Point: seconds elapsed before stating the direct core answer.
2) Hinglish/regional crutches ("matlab", "toh", "yaar", "achha", etc.) and English filler crutches ("basically", "actually", "like", "you know", "um", "uh").
3) Tighten the user's OWN explanation into a crisp 30-second script (60-80 words) in their natural vocabulary plus 3 short Anchor Beats (<=12 words each).
4) Role Calibration for "${category}" (${roleFocus || 'Clear, direct delivery'}).
5) 3 sharp follow-up interviewer questions grounded in what they spoke alongside their Resume/Projects and Target Job Posting.

Session Context:
- Prompt asked: "${prompt}"
- Duration: ${durationSec}s
- Raw spoken transcript (with fillers): "${sourceRaw}"
- Cleaned transcript: "${sourceClean}"
- Acoustic silence freezes (>1.2s): ${JSON.stringify(silenceFreezes || [])}
- Custom Vocabulary terms: ${JSON.stringify(dictionaryContext)}
- Pre-detected crutch timestamps: ${JSON.stringify(deterministic.events.slice(0, 20))}
- Candidate Resume / Projects: ${resumeContextText.trim() ? `"""\n${resumeContextText.trim().slice(0, 3500)}\n"""` : 'Not provided'}
- Target Job Posting${jobUrl ? ` (${jobUrl})` : ''}: ${jobContextText.trim() ? `"""\n${jobContextText.trim().slice(0, 3500)}\n"""` : 'Not provided'}

Return strictly this JSON shape:
{
  "timeToPointSec": number,
  "timeToPointVerdict": "1-sentence diagnosis of how long the preamble lasted",
  "extraCrutches": [
    { "word": "phrase", "kind": "filler" | "hinglish", "suggestion": "short English replacement or 'cut filler'", "timestampSec": number }
  ],
  "anchorBeats": ["Beat 1 (<=12 words)", "Beat 2 (<=12 words)", "Beat 3 (<=12 words)"],
  "tightenedScript": "60-80 word tightened 30-second version in the user's natural vocabulary",
  "roleFeedback": "1-2 sentences calibrated specifically for ${category}${hasRoleContext ? ' and how well their answer fits the target job + resume' : ''}",
  "followUpQuestion": "1 short primary unexpected follow-up question based on their speech, resume, and job posting",
  "tailoredQuestions": [
    {
      "question": "Specific follow-up interview question grounded in what they spoke + their resume/projects + the job posting",
      "focus": "2-4 word tag",
      "whyAsked": "1 short sentence explaining why the interviewer is asking this"
    }
  ]
}`;

  const { text, modelId, modelUsed } = await converseJson({
    systemText,
    userText,
    preferredModel: bedrockModel,
    maxTokens: 1200,
  });

  const parsed = extractJsonObject(text);
  if (!parsed) {
    throw new Error('Amazon Bedrock returned non-JSON output');
  }

  const mergedEvents = [...deterministic.events];
  if (Array.isArray(parsed.extraCrutches)) {
    for (const item of parsed.extraCrutches) {
      if (!item?.word) continue;
      const wordLower = String(item.word).toLowerCase();
      const ts = Number(item.timestampSec || 0);
      const alreadyExists = mergedEvents.some(
        (ev) => ev.word.toLowerCase() === wordLower && Math.abs(ev.timestampSec - ts) < 1.5
      );
      if (!alreadyExists) {
        mergedEvents.push({
          id: `bedrock-${mergedEvents.length}`,
          word: String(item.word),
          kind: item.kind === 'hinglish' ? 'hinglish' : 'filler',
          suggestion: String(item.suggestion || 'simplify'),
          timestampSec: Number(Math.max(0, Math.min(durationSec || 45, ts)).toFixed(1)),
          timingSource: 'bedrock_semantic',
        });
      }
    }
  }
  mergedEvents.sort((a, b) => a.timestampSec - b.timestampSec);

  const crutchCount = mergedEvents.filter((e) => e.kind !== 'freeze').length;
  const freezeCount = mergedEvents.filter((e) => e.kind === 'freeze').length;
  const effDur = Math.max(Number(durationSec) || 15, 5);

  const tailoredQuestions = Array.isArray(parsed.tailoredQuestions)
    ? parsed.tailoredQuestions
        .filter((q) => q && (q.question || typeof q === 'string'))
        .slice(0, 3)
        .map((q) =>
          typeof q === 'string'
            ? { question: q, focus: 'Follow-Up Probe', whyAsked: 'Generated from your answer context.' }
            : {
                question: String(q.question || ''),
                focus: String(q.focus || 'Follow-Up Probe'),
                whyAsked: String(q.whyAsked || 'Grounded in your speech, resume, and target role.'),
              }
        )
    : [];

  const primaryFollowUp =
    String(parsed.followUpQuestion || '').trim() ||
    tailoredQuestions[0]?.question ||
    'What trade-off did you make and why?';

  if (tailoredQuestions.length === 0) {
    tailoredQuestions.push({
      question: primaryFollowUp,
      focus: 'Follow-Up Probe',
      whyAsked: 'Direct follow-up based on your answer.',
    });
  }

  const { lowSubstance } = analyzeTranscriptSubstance(sourceRaw, sourceClean);
  const lowGuidance = lowSubstance ? buildLowSubstanceGuidance(prompt) : null;

  return {
    mode: 'bedrock_nova',
    modelId,
    modelUsed,
    durationSec: effDur,
    timeToPointSec: Number(parsed.timeToPointSec ?? deterministic.timeToPointSec),
    timeToPointVerdict: String(parsed.timeToPointVerdict || 'Review opening preamble vs. direct answer.'),
    crutchCount,
    freezeCount,
    crutchesPerMin: Number((((crutchCount + freezeCount) / effDur) * 60).toFixed(1)),
    wordCount: deterministic.wordCount,
    wordsPerMin: deterministic.wordsPerMin,
    usedAcousticWordTimings: deterministic.usedAcousticWordTimings,
    events: mergedEvents,
    anchorBeats: lowGuidance
      ? lowGuidance.anchorBeats
      : Array.isArray(parsed.anchorBeats) && parsed.anchorBeats.length >= 3
        ? parsed.anchorBeats.slice(0, 3)
        : ['Lead: State the core answer first.', 'Proof: Name 1 real build/metric.', 'Impact: End with the outcome.'],
    tightenedScript: lowGuidance ? lowGuidance.tightenedScript : String(parsed.tightenedScript || sourceClean),
    roleFeedback: String(parsed.roleFeedback || ''),
    followUpQuestion: primaryFollowUp,
    tailoredQuestions,
  };
}

export async function extractResumeContextWithBedrock({
  bedrockModel = 'nova-2-lite',
  resumeText = '',
  jobText = '',
  jobUrl = '',
}) {
  if (bedrockModel === 'local') {
    return extractLocalResumeContext(resumeText, jobText);
  }

  const systemText =
    'You extract technical vocabulary for Amazon Transcribe Custom Vocabulary and craft concise 45-second Indian engineering interview drills. Return strictly valid JSON.';

  const userText = `Extract key technical terms, domain keywords, project names, and company/role acronyms from this candidate's resume/projects and target job posting for Amazon Transcribe Custom Vocabulary, and generate 3 custom 45-second interview drills aligned to both.

Candidate Resume / Projects:
"""
${resumeText.trim() ? resumeText.slice(0, 4000) : 'Not provided'}
"""

Target Job Posting${jobUrl ? ` (${jobUrl})` : ''}:
"""
${jobText.trim() ? jobText.slice(0, 4000) : 'Not provided'}
"""

Return strictly JSON:
{
  "dictionaryContext": ["Term1", "Term2", "... up to 25 terms"],
  "summary": "1-sentence summary of detected candidate stack & target job alignment",
  "customQuestions": [
    {
      "id": "role-fit-1",
      "category": "Campus Placement",
      "title": "Short title (4-6 words)",
      "prompt": "45-second spoken prompt connecting their actual resume/project experience to a requirement in the job posting",
      "targetSec": 45,
      "roleFocus": "Specific coaching cue"
    },
    {
      "id": "role-tradeoff-2",
      "category": "US Client Standup",
      "title": "Short title (4-6 words)",
      "prompt": "45-second spoken prompt probing a technical stack choice or project metric relevant to the role",
      "targetSec": 45,
      "roleFocus": "Metric-first delivery cue"
    },
    {
      "id": "role-behavioral-3",
      "category": "HR Behavioral",
      "title": "Short title (4-6 words)",
      "prompt": "45-second behavioral prompt tailored to ownership or collaboration expectations in the job posting",
      "targetSec": 45,
      "roleFocus": "STAR compression: Situation <10s, Action + Result first"
    }
  ]
}`;

  const { text, modelId, modelUsed } = await converseJson({
    systemText,
    userText,
    preferredModel: bedrockModel,
    maxTokens: 1000,
  });

  const parsed = extractJsonObject(text);
  if (!parsed) {
    return extractLocalResumeContext(resumeText, jobText);
  }

  return {
    mode: 'bedrock_nova',
    modelId,
    modelUsed,
    dictionaryContext: Array.isArray(parsed.dictionaryContext) ? parsed.dictionaryContext.slice(0, 25) : [],
    summary: String(parsed.summary || 'Custom context extracted from resume and job posting via Amazon Bedrock.'),
    customQuestions: Array.isArray(parsed.customQuestions) ? parsed.customQuestions.slice(0, 3) : [],
  };
}
