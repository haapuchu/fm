import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createApp } from './index.js';
import { handler as lambdaHandler } from './lambda.js';

const app = createApp();
const server = http.createServer(app);

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // 1. Health & config checks (must work with zero third-party keys)
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.cloudProvider, 'AWS');
  assert.equal(health.services.bedrock, true);
  assert.equal(health.services.polly, true);

  const cfgRes = await fetch(`${baseUrl}/api/config`);
  assert.equal(cfgRes.status, 200);
  const cfg = await cfgRes.json();
  assert.ok(cfg.region);
  assert.ok(cfg.transcribeRegion);

  // 2. Analyze works with Transcribe wordTimings + resume/JD context (local deterministic mode)
  const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Explain your final-year project in 45 seconds',
      category: 'Campus Placement',
      rawTranscript: 'So basically matlab I built an attendance system using React and Lambda and actually it reduced manual work.',
      cleanedTranscript: 'I built an attendance system using React and AWS Lambda that reduced manual work.',
      durationSec: 22,
      silenceFreezes: [{ startSec: 8.4, durationSec: 1.6 }],
      wordTimings: [
        { word: 'So', startSec: 0.4, endSec: 0.6 },
        { word: 'basically', startSec: 1.1, endSec: 1.6 },
        { word: 'matlab', startSec: 2.0, endSec: 2.5 },
        { word: 'I', startSec: 3.0, endSec: 3.1 },
        { word: 'built', startSec: 3.2, endSec: 3.5 },
      ],
      resumeContextText: 'Built SmartQueue with React, AWS Lambda, DynamoDB, and S3.',
      jobContextText: 'Cloud Engineer requiring React, AWS Lambda, DynamoDB, and Bedrock experience.',
      bedrockModel: 'local',
    }),
  });
  assert.equal(analyzeRes.status, 200);
  const analysis = await analyzeRes.json();
  assert.ok(typeof analysis.timeToPointSec === 'number');
  assert.equal(analysis.usedAcousticWordTimings, true);
  assert.ok(Array.isArray(analysis.events) && analysis.events.length >= 3);
  const basicallyEvent = analysis.events.find((e) => e.word.toLowerCase() === 'basically');
  assert.equal(basicallyEvent?.timestampSec, 1.1);
  assert.equal(basicallyEvent?.timingSource, 'transcribe_word_ts');

  // 3. Resume + job context extraction works
  const resumeRes = await fetch(`${baseUrl}/api/resume-context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      resumeText: 'Built SmartQueue using React, AWS Lambda, DynamoDB, and CloudFront.',
      jobText: 'Seeking Cloud Intern skilled in DynamoDB, Bedrock, and Lambda.',
      bedrockModel: 'local',
      syncVocabulary: false,
    }),
  });
  assert.equal(resumeRes.status, 200);
  const resumeData = await resumeRes.json();
  assert.ok(Array.isArray(resumeData.dictionaryContext));
  assert.ok(resumeData.dictionaryContext.some((t) => /dynamodb|lambda/i.test(t)));

  // 4. Job URL SSRF protection rejects localhost URLs
  const jobGuardRes = await fetch(`${baseUrl}/api/job-context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobUrl: 'http://127.0.0.1:3000/' }),
  });
  assert.equal(jobGuardRes.status, 400);

  // 5. PDF upload overrides existing resumeText and invalid PDFs return 400
  const demoPdfBase64 = fs
    .readFileSync(new URL('../demo/Aarav_Kulkarni_Resume.pdf', import.meta.url))
    .toString('base64');

  const pdfOverrideRes = await fetch(`${baseUrl}/api/resume-context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      resumeText: 'Old demo resume text that must be replaced',
      pdfBase64: demoPdfBase64,
      jobText: 'Cloud Engineer requiring DynamoDB and Lambda.',
      bedrockModel: 'local',
      syncVocabulary: false,
    }),
  });
  assert.equal(pdfOverrideRes.status, 200);
  const pdfOverrideData = await pdfOverrideRes.json();
  assert.match(pdfOverrideData.extractedResumeText, /Aarav Kulkarni|MediQueue|Keka/i);

  const badPdfRes = await fetch(`${baseUrl}/api/resume-context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pdfBase64: Buffer.from('not-a-valid-pdf').toString('base64'),
    }),
  });
  assert.equal(badPdfRes.status, 400);

  // 6. Cohort dashboard endpoint works
  const cohortRes = await fetch(`${baseUrl}/api/cohort/CAMPUS-DEMO-2026`);
  assert.equal(cohortRes.status, 200);
  const cohortData = await cohortRes.json();
  assert.equal(cohortData.cohortCode, 'CAMPUS-DEMO-2026');
  assert.ok(cohortData.totalDrills > 0);

  // 7. Lambda handler works directly
  const lambdaOut = await lambdaHandler({
    requestContext: { http: { method: 'GET' } },
    rawPath: '/api/health',
  });
  assert.equal(lambdaOut.statusCode, 200);

  console.log('ALL AWS-NATIVE SMOKE TESTS PASSED', {
    eventsDetected: analysis.events.length,
    usedAcousticWordTimings: analysis.usedAcousticWordTimings,
    dictionaryCount: resumeData.dictionaryContext.length,
    cohortTotalDrills: cohortData.totalDrills,
  });
} finally {
  server.close();
}
