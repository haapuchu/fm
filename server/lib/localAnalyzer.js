const HINGLISH_MAP = {
  matlab: 'that means',
  toh: 'so',
  yaar: '(drop)',
  achha: 'okay / well',
  accha: 'okay / well',
  samjhe: '(drop)',
  dekho: 'look / notice',
  bhai: '(drop)',
  bas: 'just',
  waise: 'by the way',
  matlab_ki: 'meaning that',
  haan: 'yes',
  na: '(drop)',
  ki: 'that',
  theek: 'okay',
  chalo: 'alright',
};

const ENGLISH_FILLERS = [
  'basically',
  'actually',
  'literally',
  'honestly',
  'like',
  'you know',
  'i mean',
  'sort of',
  'kind of',
  'so yeah',
  'umm',
  'um',
  'uh',
  'uhh',
  'erm',
];

const PREAMBLE_PATTERNS = [
  /^(so\s+)?(basically|actually|hi|hello|good\s+\w+|yeah|um+|uh+|toh|matlab|thank\s+you|first\s+of\s+all|let\s+me\s+tell|today\s+i\s+will|i\s+would\s+like\s+to|my\s+name\s+is)/i,
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeToken(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9']/g, '');
}

function findAcousticTimestamp(phrase, matchIndex, cleanText, totalWords, effectiveDuration, wordTimings = []) {
  const prefixWords = cleanText.slice(0, matchIndex).trim().split(/\s+/).filter(Boolean).length;
  const fallbackSec = Number(((prefixWords / totalWords) * effectiveDuration).toFixed(1));

  if (!Array.isArray(wordTimings) || wordTimings.length === 0) {
    return { timestampSec: fallbackSec, timingSource: 'estimated' };
  }

  const phraseTokens = phrase
    .split(/\s+/)
    .map((t) => normalizeToken(t))
    .filter(Boolean);

  if (phraseTokens.length === 0) {
    return { timestampSec: fallbackSec, timingSource: 'estimated' };
  }

  let bestIdx = -1;
  let bestDist = Infinity;

  for (let i = 0; i <= wordTimings.length - phraseTokens.length; i++) {
    let matchesAll = true;
    for (let j = 0; j < phraseTokens.length; j++) {
      if (normalizeToken(wordTimings[i + j]?.word) !== phraseTokens[j]) {
        matchesAll = false;
        break;
      }
    }
    if (matchesAll) {
      const dist = Math.abs(i - prefixWords);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }

  if (bestIdx !== -1 && Number.isFinite(Number(wordTimings[bestIdx]?.startSec))) {
    return {
      timestampSec: Number(Number(wordTimings[bestIdx].startSec).toFixed(1)),
      timingSource: 'transcribe_word_ts',
    };
  }

  return { timestampSec: fallbackSec, timingSource: 'estimated' };
}

export function detectCrutchesAndTimestamps(
  rawTranscript = '',
  durationSec = 30,
  silenceFreezes = [],
  wordTimings = []
) {
  const cleanText = rawTranscript.trim();
  const words = cleanText ? cleanText.split(/\s+/) : [];
  const totalWords = Math.max(words.length, 1);
  const effectiveDuration = Math.max(Number(durationSec) || 15, 5);

  const events = [];

  // Detect Hinglish fallbacks
  for (const [term, suggestion] of Object.entries(HINGLISH_MAP)) {
    const phrase = term.replace('_', ' ');
    const regex = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'gi');
    let match;
    while ((match = regex.exec(cleanText)) !== null) {
      const { timestampSec, timingSource } = findAcousticTimestamp(
        phrase,
        match.index,
        cleanText,
        totalWords,
        effectiveDuration,
        wordTimings
      );
      events.push({
        id: `hinglish-${term}-${events.length}`,
        word: match[0],
        kind: 'hinglish',
        suggestion,
        timestampSec,
        timingSource,
      });
    }
  }

  // Detect English filler crutches
  for (const filler of ENGLISH_FILLERS) {
    const regex = new RegExp(`\\b${escapeRegExp(filler)}\\b`, 'gi');
    let match;
    while ((match = regex.exec(cleanText)) !== null) {
      const { timestampSec, timingSource } = findAcousticTimestamp(
        filler,
        match.index,
        cleanText,
        totalWords,
        effectiveDuration,
        wordTimings
      );
      events.push({
        id: `filler-${filler}-${events.length}`,
        word: match[0],
        kind: 'filler',
        suggestion: 'cut filler',
        timestampSec,
        timingSource,
      });
    }
  }

  // Merge acoustic RMS >1.2s silence freezes
  for (const freeze of silenceFreezes || []) {
    const startSec = Number(freeze.startSec || 0);
    const durSec = Number(freeze.durationSec || 1.3);
    events.push({
      id: `freeze-${events.length}`,
      word: `Freeze (${durSec.toFixed(1)}s)`,
      kind: 'freeze',
      suggestion: 'breathe 0.5s & start next beat',
      timestampSec: Number(startSec.toFixed(1)),
      durationSec: Number(durSec.toFixed(1)),
      timingSource: 'audioworklet_rms',
    });
  }

  events.sort((a, b) => a.timestampSec - b.timestampSec);

  // Estimate Time-to-Point deterministically (using acoustic word timestamps when present)
  let timeToPointSec = 2.0;
  if (words.length > 0) {
    const sentences = cleanText.split(/(?<=[.!?])\s+|,\s+/).filter(Boolean);
    let skippedWords = 0;
    for (const seg of sentences) {
      const trimmed = seg.trim();
      const segWords = trimmed.split(/\s+/).filter(Boolean);
      const isPreamble =
        PREAMBLE_PATTERNS.some((rx) => rx.test(trimmed)) ||
        segWords.filter((w) => HINGLISH_MAP[w.toLowerCase()] || ENGLISH_FILLERS.includes(w.toLowerCase())).length >= 2;
      if (isPreamble && skippedWords < words.length * 0.6) {
        skippedWords += segWords.length;
      } else {
        break;
      }
    }

    if (Array.isArray(wordTimings) && wordTimings.length > skippedWords && skippedWords > 0) {
      timeToPointSec = Number(Math.max(1.5, Number(wordTimings[skippedWords].startSec || 2.0)).toFixed(1));
    } else {
      timeToPointSec = Number(
        Math.max(1.5, Math.min(effectiveDuration * 0.75, (skippedWords / totalWords) * effectiveDuration)).toFixed(1)
      );
    }

    const earlyFreeze = (silenceFreezes || []).find((f) => f.startSec < 2.5);
    if (earlyFreeze) {
      timeToPointSec = Number(Math.max(timeToPointSec, earlyFreeze.startSec + earlyFreeze.durationSec).toFixed(1));
    }
  }

  const crutchCount = events.filter((e) => e.kind !== 'freeze').length;
  const freezeCount = events.filter((e) => e.kind === 'freeze').length;
  const crutchesPerMin = Number((((crutchCount + freezeCount) / effectiveDuration) * 60).toFixed(1));

  return {
    events,
    crutchCount,
    freezeCount,
    crutchesPerMin,
    timeToPointSec,
    wordCount: words.length,
    wordsPerMin: Math.round((words.length / effectiveDuration) * 60),
    usedAcousticWordTimings: Array.isArray(wordTimings) && wordTimings.length > 0,
  };
}

export function analyzeTranscriptSubstance(rawTranscript = '', cleanedTranscript = '') {
  const baseText = (cleanedTranscript || rawTranscript || '').trim();
  let stripped = baseText;
  for (const term of Object.keys(HINGLISH_MAP)) {
    const replacement = HINGLISH_MAP[term];
    const cleanSwap =
      term === 'matlab' || term === 'toh' || term === 'matlab_ki' || replacement.startsWith('(')
        ? ''
        : replacement.split('/')[0].trim();
    const rx = new RegExp(`\\b${escapeRegExp(term.replace('_', ' '))}\\b`, 'gi');
    stripped = stripped.replace(rx, cleanSwap);
  }
  for (const filler of ENGLISH_FILLERS) {
    const rx = new RegExp(`\\b${escapeRegExp(filler)}\\b`, 'gi');
    stripped = stripped.replace(rx, '');
  }
  stripped = stripped.replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();

  const words = stripped.split(/\s+/).filter(Boolean);
  const lowSubstance =
    words.length < 6 ||
    /^(hi|hello|hey|test|testing|mic check|good morning|good afternoon|um+|uh+)(\s+(hi|hello|hey|test|testing|mic|check|there|sir|everyone))*[.!?]*$/i.test(
      stripped
    );

  return { lowSubstance, stripped, words };
}

export function buildLowSubstanceGuidance(prompt = '') {
  return {
    tightenedScript:
      'No substantive answer was spoken yet — only fillers or a brief check were captured. Re-record by stating your direct answer in the very first sentence.',
    anchorBeats: [
      'Observation: No core answer or technical details were spoken in this recording.',
      `Opening Cue: Start your first sentence by directly answering "${prompt.slice(0, 65)}${prompt.length > 65 ? '…' : ''}".`,
      'Evidence Cue: Follow with 1 real action you took and 1 factual outcome you observed.',
    ],
  };
}

function truncateAtWord(text = '', maxChars = 90) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const out = lastSpace > maxChars * 0.5 ? sliced.slice(0, lastSpace) : sliced;
  return `${out.replace(/[,:;—-]+$/, '')}…`;
}

function buildTightenedCoachingScript({ stripped = '', prompt = '' }) {
  // Trim leading conversational preambles so the tightened script opens directly on the point
  let cleaned = String(stripped || '')
    .replace(
      /^(so\s+|well\s+|basically\s+|actually\s+|toh\s+|matlab\s+|good\s+(morning|afternoon|evening)(\s+everyone|\s+sir|\s+ma'am)?[,.\s]*|hi\s+everyone[,.\s]*|hello\s+everyone[,.\s]*|let\s+me\s+(explain|tell\s+you)[,.\s]*|today\s+i('ll|\s+will)\s+(talk|explain)[^.,]*[.,\s]*|i\s+would\s+like\s+to\s+(talk\s+about|explain)[,.\s]*)+/i,
      ''
    )
    .trim();

  if (!cleaned) cleaned = stripped.trim();
  if (cleaned) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 4);

  if (rawSentences.length <= 1) {
    const words = cleaned.split(/\s+/).filter(Boolean);
    return words.slice(0, 62).join(' ') + (words.length > 62 ? '…' : '');
  }

  // Keep concise sentences under ~62 words for crisp 25-30s pacing
  const picked = [];
  let totalWords = 0;
  for (const s of rawSentences) {
    const wc = s.split(/\s+/).filter(Boolean).length;
    if (totalWords + wc <= 62 || picked.length === 0) {
      picked.push(s);
      totalWords += wc;
    } else {
      break;
    }
  }

  const out = picked.join(' ').trim();
  if (!out && prompt) {
    return `Here is the direct answer: state your primary solution first, back it with one concrete action, and end with a single measurable metric.`;
  }
  return out;
}

export function buildLocalFluencyAnalysis({
  prompt,
  category,
  rawTranscript,
  cleanedTranscript,
  durationSec,
  silenceFreezes,
  wordTimings = [],
  resumeContextText = '',
  jobContextText = '',
}) {
  const sourceText = (rawTranscript || cleanedTranscript || '').trim();
  const stats = detectCrutchesAndTimestamps(sourceText, durationSec, silenceFreezes, wordTimings);

  const { lowSubstance, stripped } = analyzeTranscriptSubstance(rawTranscript, cleanedTranscript);
  const lowGuidance = lowSubstance ? buildLowSubstanceGuidance(prompt) : null;

  const tightenedScript = lowGuidance
    ? lowGuidance.tightenedScript
    : buildTightenedCoachingScript({ stripped, prompt });

  const sentences = tightenedScript
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const answerSkills = extractTechTerms(sourceText);
  const specificSkill = answerSkills.find((s) => !/^aws$/i.test(s)) || answerSkills[0];
  const metricMatch = sourceText.match(/\b\d+(?:\.\d+)?\s*(?:%|ms|s|sec|secs|seconds|min|mins|x|k|users|students|requests|queries)\b/i);

  let anchorBeats;
  if (lowGuidance) {
    anchorBeats = lowGuidance.anchorBeats;
  } else {
    const leadSentence = sentences[0] || '';
    const remaining = sentences.slice(1);
    const impactSentence =
      remaining.find((s) =>
        /\b\d+(?:\.\d+)?\s*(?:%|ms|x|users|students|requests|queries)|cut|reduced|improved|saved|faster\b/i.test(s)
      ) ||
      (remaining.length > 1 ? remaining[remaining.length - 1] : '');
    const proofSentence =
      remaining.find((s) => s !== impactSentence && extractTechTerms(s).length > 0) ||
      remaining.find((s) => s !== impactSentence) ||
      '';

    anchorBeats = [
      leadSentence
        ? `Lead: ${truncateAtWord(leadSentence, 92)}`
        : 'Lead: State your core result or technical decision in the first sentence.',
      proofSentence
        ? `Proof: ${truncateAtWord(proofSentence, 92)}`
        : specificSkill
          ? `Proof: Detail how you applied ${specificSkill} to resolve the issue.`
          : 'Proof: Back your opening point with one concrete engineering action you owned.',
      impactSentence
        ? `Impact: ${truncateAtWord(impactSentence, 92)}`
        : metricMatch
          ? `Impact: Anchor your close around the ${metricMatch[0]} gain you delivered.`
          : 'Impact: Close cleanly in 1 short sentence quantifying latency, cost, or user impact.',
    ];
  }

  const crutchFreq = {};
  for (const ev of stats.events) {
    if (ev.kind !== 'freeze') {
      const k = ev.word.toLowerCase();
      crutchFreq[k] = (crutchFreq[k] || 0) + 1;
    }
  }
  const topCrutchWord = Object.entries(crutchFreq).sort((a, b) => b[1] - a[1])[0]?.[0];
  const fillerLabel = `${stats.crutchCount} ${stats.crutchCount === 1 ? 'filler' : 'fillers'}`;
  const freezeLabel = `${stats.freezeCount} long ${stats.freezeCount === 1 ? 'pause' : 'pauses'}`;
  const deliveryNote =
    stats.crutchCount > 0 && stats.freezeCount > 0
      ? `Trim "${topCrutchWord}" (${fillerLabel}) and turn ${freezeLabel} into crisp 0.5s breaths.`
      : stats.crutchCount > 0
        ? `Drop "${topCrutchWord}" (${fillerLabel} total) to raise clarity without losing pace (${stats.wordsPerMin} WPM).`
        : stats.freezeCount > 0
          ? `Zero filler crutches detected; convert ${freezeLabel} (>1.2s) into deliberate 0.5s pauses between beats.`
          : `Zero fillers and zero long freezes at ${stats.wordsPerMin} WPM — strong spoken control.`;

  const roleFeedback =
    category === 'US Client Standup'
      ? `US Client Standup: Lead with status + blocker/ETA in the first 5s. ${deliveryNote}`
      : category === 'HR Behavioral'
        ? `HR Behavioral: Keep Situation under 20% of time and spotlight your Action + Result. ${deliveryNote}`
        : `Campus Placement: Name ${answerSkills.length ? answerSkills.slice(0, 2).join(' + ') : 'your stack'} upfront and anchor on a metric. ${deliveryNote}`;

  const jobSkills = extractTechTerms(jobContextText);
  const resumeSkills = extractTechTerms(resumeContextText);
  const sharedSkill =
    jobSkills.find((s) => resumeSkills.some((r) => r.toLowerCase() === s.toLowerCase())) ||
    specificSkill ||
    jobSkills[0] ||
    resumeSkills[0];
  const gapSkill = jobSkills.find((s) => !resumeSkills.some((r) => r.toLowerCase() === s.toLowerCase()));

  const tailoredQuestions = [];
  if (jobContextText.trim() || resumeContextText.trim()) {
    tailoredQuestions.push({
      question: sharedSkill
        ? `You highlighted ${sharedSkill} — walk through one failure edge case or scaling limit you hit with it in 20 seconds.`
        : 'Which project from your resume best proves you are ready for the core responsibilities in this job posting?',
      focus: 'Role-to-Resume Alignment',
      whyAsked: jobContextText.trim()
        ? 'Connects your spoken answer directly to the target job requirements.'
        : 'Checks how directly your implementation backs up your spoken answer.',
    });
    tailoredQuestions.push({
      question: gapSkill
        ? `The job posting emphasizes ${gapSkill}. How have you worked with it—or how would you ship with it in week one?`
        : metricMatch
          ? `You cited ${metricMatch[0]} — what baseline did you measure against before vs. after your fix?`
          : 'What concrete metric (latency, cost, reliability, or adoption) moved because of your work?',
      focus: gapSkill ? 'Job Requirement Probe' : 'Impact & Metrics',
      whyAsked: gapSkill
        ? `Probes "${gapSkill}" from the job description relative to your resume.`
        : 'Presses for verifiable before/after numbers instead of high-level claims.',
    });
    tailoredQuestions.push({
      question: 'If an interviewer interrupts mid-answer and asks what broke in production or testing, how do you summarize the root cause in 15 seconds?',
      focus: 'Debugging & Ownership',
      whyAsked: 'Tests clarity and composure under adversarial follow-up pressure.',
    });
  } else {
    tailoredQuestions.push({
      question: specificSkill
        ? `Quick follow-up on ${specificSkill}: what was the single hardest bottleneck you fixed yourself, in 15 seconds?`
        : `Follow-up on "${truncateAtWord(prompt, 48)}": What was the single hardest bottleneck you fixed yourself, in 15 seconds?`,
      focus: 'Ownership & Depth',
      whyAsked: 'Checks whether you can isolate your individual contribution quickly.',
    });
    tailoredQuestions.push({
      question: metricMatch
        ? `How did you verify that ${metricMatch[0]} improvement held under real traffic or edge cases?`
        : 'What measurable metric improved because of this work, and how did you verify it?',
      focus: 'Quantified Impact',
      whyAsked: 'Encourages concrete numbers instead of vague adjectives.',
    });
  }

  return {
    mode: 'local_deterministic',
    modelUsed: 'AWS Lambda Rules Engine',
    durationSec: Math.max(Number(durationSec) || 15, 5),
    timeToPointSec: stats.timeToPointSec,
    timeToPointVerdict:
      stats.timeToPointSec <= 5
        ? `Strong opening (${stats.timeToPointSec}s to core point).`
        : `${stats.timeToPointSec}s elapsed before stating the direct answer — trim the opening preamble.`,
    crutchCount: stats.crutchCount,
    freezeCount: stats.freezeCount,
    crutchesPerMin: stats.crutchesPerMin,
    wordCount: stats.wordCount,
    wordsPerMin: stats.wordsPerMin,
    usedAcousticWordTimings: stats.usedAcousticWordTimings,
    events: stats.events,
    anchorBeats,
    tightenedScript,
    roleFeedback,
    followUpQuestion:
      tailoredQuestions[0]?.question ||
      `Follow-up check on "${truncateAtWord(prompt, 55)}": What was the single hardest bottleneck you fixed yourself, in 15 seconds?`,
    tailoredQuestions,
  };
}

function extractTechTerms(text = '') {
  const techMatches =
    text.match(
      /\b(React|Next\.js|Node\.js|Express|TypeScript|JavaScript|Python|FastAPI|Django|Java|Spring Boot|Docker|Kubernetes|PostgreSQL|Postgres|MongoDB|Redis|AWS|Lambda|DynamoDB|Bedrock|S3|CloudFront|Cognito|API Gateway|Polly|Textract|Transcribe|EC2|ECS|EKS|IAM|RDS|CloudWatch|Tailwind|GraphQL|REST|gRPC|WebSocket|JWT|TensorFlow|PyTorch|SQL|Git|Microservices|CI\/CD|Kafka|Go|Rust|LLM|RAG)\b/gi
    ) || [];
  return [...new Set(techMatches)];
}

export function extractLocalResumeContext(resumeText = '', jobText = '') {
  const combined = `${resumeText}\n${jobText}`.trim();
  const techMatches = extractTechTerms(combined);

  const capitalizedTokens =
    combined
      .match(/\b[A-Z][a-zA-Z0-9.+-]{2,}\b/g)
      ?.filter(
        (w) =>
          ![
            'The',
            'And',
            'For',
            'With',
            'Built',
            'Using',
            'Project',
            'Intern',
            'India',
            'Role',
            'Job',
            'Company',
            'Requirements',
            'Responsibilities',
            'Experience',
            'Skills',
            'About',
          ].includes(w)
      ) || [];

  const dictionaryContext = [...new Set([...techMatches, ...capitalizedTokens])].slice(0, 25);
  const jobTerms = extractTechTerms(jobText);
  const resumeTerms = extractTechTerms(resumeText);

  const customQuestions = [
    {
      id: 'role-resume-pitch',
      category: 'Campus Placement',
      title: jobText ? 'Pitch Yourself for This Target Role' : 'Explain Your Top Resume Project',
      prompt: jobText
        ? `Why are your projects${resumeTerms.length ? ` (${resumeTerms.slice(0, 3).join(', ')})` : ''} a strong fit for this role${jobTerms.length ? ` (${jobTerms.slice(0, 3).join(', ')})` : ''}? Answer in 45 seconds.`
        : `Explain your main project${dictionaryContext.length ? ` (${dictionaryContext.slice(0, 3).join(', ')})` : ''} and its real-world impact in 45 seconds without jargon.`,
      targetSec: 45,
      roleFocus: 'Lead with problem + outcome first; connect your experience directly to the role.',
    },
    {
      id: 'resume-deep-dive',
      category: 'US Client Standup',
      title: jobText ? 'Defend a Technical Tradeoff for This Role' : 'Defend One Technical Tradeoff From Your Resume',
      prompt: `Why did you choose ${resumeTerms[0] || jobTerms[0] || 'your primary stack'} and how did you handle failures or latency under load?`,
      targetSec: 45,
      roleFocus: 'Metric-first explanation: state tradeoff, decision, and measurable result.',
    },
  ];

  const parts = [];
  if (resumeText.trim()) parts.push(`resume/projects (${resumeTerms.length} stack terms)`);
  if (jobText.trim()) parts.push(`job posting (${jobTerms.length} required terms)`);

  return {
    mode: 'local_deterministic',
    modelUsed: 'AWS Lambda Extractor',
    dictionaryContext,
    customQuestions,
    summary: dictionaryContext.length
      ? `Synced ${dictionaryContext.length} terms from ${parts.join(' + ') || 'context'} for Amazon Transcribe Custom Vocabulary.`
      : 'Context saved; add more stack or role details for sharper custom drills.',
  };
}
