import crypto from 'node:crypto';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AWS_REGION, dynamoDocClient, s3Client } from './awsClients.js';

export function getTableName() {
  return process.env.DDB_TABLE_NAME?.trim() || '';
}

export function getMediaBucket() {
  return process.env.S3_MEDIA_BUCKET?.trim() || '';
}

export function sanitizeUserId(raw = '') {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._:-]/g, '');
  return clean.slice(0, 80) || 'guest-default';
}

export function sanitizeCohortCode(raw = '') {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  return clean.slice(0, 32);
}

export async function createAudioUploadUrl({ userId = 'guest-default', contentType = 'audio/wav' }) {
  const bucket = getMediaBucket();
  if (!bucket) {
    return { configured: false, uploadUrl: '', audioS3Key: '' };
  }

  const safeUser = sanitizeUserId(userId);
  const sessionId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const audioS3Key = `sessions/${safeUser}/${sessionId}.wav`;

  const uploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: audioS3Key,
      ContentType: contentType,
    }),
    { expiresIn: 300 }
  );

  return {
    configured: true,
    uploadUrl,
    audioS3Key,
    bucket,
    region: AWS_REGION,
  };
}

export async function createAudioPlaybackUrl(audioS3Key = '') {
  const bucket = getMediaBucket();
  if (!bucket || !audioS3Key) return '';
  return getSignedUrl(
    s3Client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: audioS3Key,
    }),
    { expiresIn: 900 }
  );
}

export async function saveSessionRecord({
  userId = 'guest-default',
  cohortCode = '',
  attemptNumber = 1,
  scenario = {},
  analysis = {},
  audioS3Key = '',
  attempt1Baseline = null,
}) {
  const tableName = getTableName();
  const safeUser = sanitizeUserId(userId);
  const safeCohort = sanitizeCohortCode(cohortCode);
  const nowIso = new Date().toISOString();
  const id = crypto.randomBytes(4).toString('hex');

  if (!tableName) {
    return { persisted: false, storage: 'local_only' };
  }

  const pkUser = `USER#${safeUser}`;
  const sessionItem = {
    PK: pkUser,
    SK: `SESSION#${nowIso}#${id}`,
    type: 'SESSION',
    userId: safeUser,
    cohortCode: safeCohort || undefined,
    createdAt: nowIso,
    attemptNumber: Number(attemptNumber) || 1,
    scenarioId: scenario?.id || 'custom',
    scenarioTitle: String(scenario?.title || 'Practice Drill').slice(0, 140),
    category: String(scenario?.category || 'Campus Placement').slice(0, 60),
    timeToPointSec: Number(analysis?.timeToPointSec || 0),
    crutchesPerMin: Number(analysis?.crutchesPerMin || 0),
    crutchCount: Number(analysis?.crutchCount || 0),
    freezeCount: Number(analysis?.freezeCount || 0),
    wordsPerMin: Number(analysis?.wordsPerMin || 0),
    mode: String(analysis?.mode || 'local_deterministic'),
    modelUsed: String(analysis?.modelUsed || ''),
    audioS3Key: audioS3Key || undefined,
  };

  await dynamoDocClient.send(
    new PutCommand({
      TableName: tableName,
      Item: sessionItem,
    })
  );

  // Merge user Crutch Memory item
  const existingMemRes = await dynamoDocClient.send(
    new GetCommand({
      TableName: tableName,
      Key: { PK: pkUser, SK: 'MEMORY' },
    })
  );
  const prevMem = existingMemRes.Item || { sessionsCompleted: 0, topCrutches: {} };
  const nextCounts = { ...(prevMem.topCrutches || {}) };
  for (const ev of analysis?.events || []) {
    if (ev.kind === 'freeze') continue;
    const word = String(ev.word || '').toLowerCase().trim();
    if (!word) continue;
    nextCounts[word] = (Number(nextCounts[word]) || 0) + 1;
  }

  const nextMemory = {
    PK: pkUser,
    SK: 'MEMORY',
    type: 'MEMORY',
    userId: safeUser,
    sessionsCompleted: (Number(prevMem.sessionsCompleted) || 0) + 1,
    topCrutches: nextCounts,
    updatedAt: nowIso,
  };

  await dynamoDocClient.send(
    new PutCommand({
      TableName: tableName,
      Item: nextMemory,
    })
  );

  // Store anonymized cohort readiness telemetry (zero PII or raw transcripts)
  if (safeCohort) {
    const ttpDelta =
      attemptNumber === 2 && attempt1Baseline && Number.isFinite(Number(attempt1Baseline.timeToPointSec))
        ? Number((Number(attempt1Baseline.timeToPointSec) - Number(analysis?.timeToPointSec || 0)).toFixed(1))
        : null;

    const topSessionCrutches = {};
    for (const ev of analysis?.events || []) {
      if (ev.kind === 'freeze') continue;
      const w = String(ev.word || '').toLowerCase().trim();
      if (w) topSessionCrutches[w] = (topSessionCrutches[w] || 0) + 1;
    }

    await dynamoDocClient.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          PK: `COHORT#${safeCohort}`,
          SK: `SUMMARY#${nowIso}#${id}`,
          type: 'COHORT_SUMMARY',
          cohortCode: safeCohort,
          createdAt: nowIso,
          attemptNumber: Number(attemptNumber) || 1,
          category: sessionItem.category,
          timeToPointSec: sessionItem.timeToPointSec,
          crutchesPerMin: sessionItem.crutchesPerMin,
          freezeCount: sessionItem.freezeCount,
          wordsPerMin: sessionItem.wordsPerMin,
          ttpImprovedSec: ttpDelta,
          crutches: topSessionCrutches,
        },
      })
    );
  }

  return {
    persisted: true,
    storage: 'dynamodb',
    sessionKey: sessionItem.SK,
    memory: {
      sessionsCompleted: nextMemory.sessionsCompleted,
      topCrutches: nextMemory.topCrutches,
    },
  };
}

export async function getUserSessionsAndMemory(userId = 'guest-default') {
  const tableName = getTableName();
  const safeUser = sanitizeUserId(userId);
  if (!tableName) {
    return {
      configured: false,
      memory: null,
      sessions: [],
    };
  }

  const pkUser = `USER#${safeUser}`;
  const [memRes, sessRes] = await Promise.all([
    dynamoDocClient.send(new GetCommand({ TableName: tableName, Key: { PK: pkUser, SK: 'MEMORY' } })),
    dynamoDocClient.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': pkUser,
          ':prefix': 'SESSION#',
        },
        ScanIndexForward: false,
        Limit: 12,
      })
    ),
  ]);

  const sessions = await Promise.all(
    (sessRes.Items || []).map(async (item) => ({
      id: item.SK,
      createdAt: item.createdAt,
      attemptNumber: item.attemptNumber,
      scenarioTitle: item.scenarioTitle,
      category: item.category,
      timeToPointSec: item.timeToPointSec,
      crutchesPerMin: item.crutchesPerMin,
      freezeCount: item.freezeCount,
      wordsPerMin: item.wordsPerMin,
      mode: item.mode,
      modelUsed: item.modelUsed,
      playbackUrl: item.audioS3Key ? await createAudioPlaybackUrl(item.audioS3Key) : '',
    }))
  );

  return {
    configured: true,
    memory: memRes.Item
      ? {
          sessionsCompleted: Number(memRes.Item.sessionsCompleted || 0),
          topCrutches: memRes.Item.topCrutches || {},
        }
      : { sessionsCompleted: 0, topCrutches: {} },
    sessions,
  };
}

export async function getCohortReadinessSummary(rawCohortCode = 'CAMPUS-DEMO-2026') {
  const cohortCode = sanitizeCohortCode(rawCohortCode) || 'CAMPUS-DEMO-2026';
  const tableName = getTableName();

  if (!tableName) {
    return buildDemoCohortSummary(cohortCode, false);
  }

  const res = await dynamoDocClient.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: {
        ':pk': `COHORT#${cohortCode}`,
        ':prefix': 'SUMMARY#',
      },
      ScanIndexForward: false,
      Limit: 100,
    })
  );

  const items = res.Items || [];
  if (items.length === 0) {
    if (cohortCode === 'CAMPUS-DEMO-2026') {
      return buildDemoCohortSummary(cohortCode, true, true);
    }
    return {
      configured: true,
      seededSample: false,
      cohortCode,
      totalDrills: 0,
      avgTimeToPointSec: 0,
      under5sRatePct: 0,
      avgCrutchesPerMin: 0,
      avgFreezes: 0,
      attempt2ImprovementSec: 0,
      topCrutches: [],
      categoryBreakdown: [],
      recentDrills: [],
    };
  }

  const totalDrills = items.length;
  const avgTimeToPointSec = Number(
    (items.reduce((acc, x) => acc + Number(x.timeToPointSec || 0), 0) / totalDrills).toFixed(1)
  );
  const under5sCount = items.filter((x) => Number(x.timeToPointSec || 99) <= 5).length;
  const avgCrutchesPerMin = Number(
    (items.reduce((acc, x) => acc + Number(x.crutchesPerMin || 0), 0) / totalDrills).toFixed(1)
  );
  const avgFreezes = Number(
    (items.reduce((acc, x) => acc + Number(x.freezeCount || 0), 0) / totalDrills).toFixed(1)
  );

  const deltas = items.map((x) => x.ttpImprovedSec).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const attempt2ImprovementSec = deltas.length
    ? Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1))
    : 0;

  const crutchCounts = {};
  const catMap = {};
  for (const item of items) {
    for (const [w, count] of Object.entries(item.crutches || {})) {
      crutchCounts[w] = (crutchCounts[w] || 0) + Number(count || 1);
    }
    const cat = item.category || 'Campus Placement';
    if (!catMap[cat]) catMap[cat] = { category: cat, count: 0, ttpSum: 0 };
    catMap[cat].count += 1;
    catMap[cat].ttpSum += Number(item.timeToPointSec || 0);
  }

  const topCrutches = Object.entries(crutchCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word, count]) => ({ word, count }));

  const categoryBreakdown = Object.values(catMap).map((c) => ({
    category: c.category,
    drills: c.count,
    avgTimeToPointSec: Number((c.ttpSum / c.count).toFixed(1)),
  }));

  return {
    configured: true,
    seededSample: false,
    cohortCode,
    totalDrills,
    avgTimeToPointSec,
    under5sRatePct: Math.round((under5sCount / totalDrills) * 100),
    avgCrutchesPerMin,
    avgFreezes,
    attempt2ImprovementSec,
    topCrutches,
    categoryBreakdown,
    recentDrills: items.slice(0, 8).map((item) => ({
      createdAt: item.createdAt,
      category: item.category,
      attemptNumber: item.attemptNumber,
      timeToPointSec: item.timeToPointSec,
      crutchesPerMin: item.crutchesPerMin,
      freezeCount: item.freezeCount,
    })),
  };
}

function buildDemoCohortSummary(cohortCode, configured, emptyDynamoFallback = false) {
  return {
    configured,
    seededSample: true,
    emptyDynamoFallback,
    cohortCode,
    totalDrills: 42,
    avgTimeToPointSec: 4.8,
    under5sRatePct: 67,
    avgCrutchesPerMin: 5.4,
    avgFreezes: 0.9,
    attempt2ImprovementSec: 3.6,
    topCrutches: [
      { word: 'basically', count: 31 },
      { word: 'matlab', count: 24 },
      { word: 'actually', count: 19 },
      { word: 'toh', count: 15 },
    ],
    categoryBreakdown: [
      { category: 'Campus Placement', drills: 21, avgTimeToPointSec: 4.6 },
      { category: 'US Client Standup', drills: 12, avgTimeToPointSec: 4.4 },
      { category: 'HR Behavioral', drills: 9, avgTimeToPointSec: 5.7 },
    ],
    recentDrills: [
      {
        createdAt: new Date(Date.now() - 12 * 60000).toISOString(),
        category: 'Campus Placement',
        attemptNumber: 2,
        timeToPointSec: 3.8,
        crutchesPerMin: 2.7,
        freezeCount: 0,
      },
      {
        createdAt: new Date(Date.now() - 28 * 60000).toISOString(),
        category: 'US Client Standup',
        attemptNumber: 2,
        timeToPointSec: 4.1,
        crutchesPerMin: 3.1,
        freezeCount: 1,
      },
      {
        createdAt: new Date(Date.now() - 45 * 60000).toISOString(),
        category: 'Campus Placement',
        attemptNumber: 1,
        timeToPointSec: 8.4,
        crutchesPerMin: 11.2,
        freezeCount: 2,
      },
    ],
  };
}
