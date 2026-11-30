# AWS Build Summary — Fluency Mirror

- **Live Prototype URL:** https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com
- **CloudFormation Stack:** `FluencyMirrorAwsStack` (`ap-south-1`, deployed via AWS CDK v2)
- **AWS Builder Center Alias:** `haapuchu`

---

## 1. AWS Architecture & Services Used (100% AWS-Native, Free Tier Architecture)

Every layer of Fluency Mirror was architected natively on AWS services and provisioned as Infrastructure-as-Code (`infra/lib/fluency-mirror-stack.ts`) with **zero third-party APIs or external hosts**:

| Layer | AWS Service | Region | Why Chosen & How It Fits Free Tier |
|---|---|---|---|
| **Edge & API Routing** | **Amazon API Gateway (`HttpApi` v2)** | `ap-south-1` | Serves HTTPS SPA routes + `/api/*` API routes + high-concurrency `HttpUrlIntegration` static proxy to S3 (1M Free Tier calls/mo). |
| **Compute** | **AWS Lambda (`Node.js 22 ARM64`)** | `ap-south-1` | Runs unified `/api/*` router (`server/lambda.js`) + `AWS Lambda Rules Engine` deterministic coaching & SSRF-guarded job URL fetching (1M reqs / 400k GB-sec Free Tier). |
| **Live Speech-to-Text** | **Amazon Transcribe Streaming + Custom Vocabulary** | `ap-southeast-1` | Real-time `16 kHz` PCM WebSocket streaming (`en-IN` + multi-language `hi-IN`, `ta-IN`, `te-IN`, `bn-IN`, `mr-IN`) with exact word-level timestamps (`StartTime` / `EndTime`) and pre-synced resume tech vocabulary. |
| **Auth & Direct-to-AWS STS** | **Amazon Cognito (User Pool + Identity Pool)** | `ap-south-1` | Mints scoped temporary Guest STS credentials (`transcribe:StartStreamTranscriptionWebSocket`) directly in the browser so audio never proxies through a backend server. |
| **LLM Coaching** | **Amazon Bedrock (`Converse` API — Nova 2 Lite / Lite / Micro)** | `ap-south-1` | Structured coaching (Time-to-Point scoring, 3 Anchor Beats, 30s tightened script, resume-to-JD probes) with deterministic `AWS Lambda Rules Engine` fallback when account verification holds apply. |
| **Indian English TTS** | **Amazon Polly (`Kajal` Neural / `Aditi` / `Raveena`)** | `ap-south-1` | Synthesizes crisp SSML Indian English MP3 playback (`Hear` buttons) for the tightened re-speak script and interviewer follow-ups. |
| **Scanned Resume OCR** | **Amazon Textract (`DetectDocumentText`)** | `ap-south-1` | Fallback OCR extractor when an uploaded student resume PDF contains scanned images instead of embedded text. |
| **Database & Analytics** | **Amazon DynamoDB (`FluencyMirrorTable`)** | `ap-south-1` | Single-table schema storing student sessions (`USER#<id>`), Crutch Memory aggregates, and anonymized cohort readiness (`COHORT#<code>`) at 5 RCU / 5 WCU provisioned inside Always Free 25 RCU/WCU. |
| **Media & Web Storage** | **Amazon S3 (`WebBucket` + `MediaBucket`)** | `ap-south-1` | Hosts built Vite assets + `/aws-config.json` and stores private SSE-S3 encrypted `16 kHz` WAV recordings via presigned URLs with 14-day auto-expiry lifecycle rules. |

*(Infrastructure also includes an optional **Amazon CloudFront OAC** distribution in `fluency-mirror-stack.ts`; deployed cleanly with `-c skipCloudFront=true` over API Gateway HTTPS + S3 proxy so static assets bypass Lambda concurrency limits while account verification is finalized.)*

---

## 2. Key Engineering Decisions & Problem-Solving

1. **Handling Amazon Transcribe Streaming Regional Availability:**
   `Amazon Transcribe Streaming` WebSocket is not supported in `ap-south-1` (Mumbai). We split regional routing cleanly in `awsClients.js`: low-latency compute, Polly, Bedrock, DynamoDB, S3, Cognito, and Textract stay in **`ap-south-1` (Mumbai)** while Transcribe Streaming + Custom Vocabulary route cleanly to **`ap-southeast-1` (Singapore)**.
2. **AudioWorklet + Cognito Guest STS Streaming Without Static Keys:**
   Instead of embedding AWS credentials in the frontend or proxying raw audio through Lambda, Cognito Identity Pool issues short-lived IAM credentials scoped strictly to `transcribe:StartStreamTranscriptionWebSocket`. The browser captures `16 kHz` PCM frames with a custom `AudioWorklet` (`public/pcm-worklet.js`), detects `>1.2s` acoustic silence freezes locally, and merges them with Transcribe word timestamps.
3. **Eliminating Static Asset `503` Bursts & Dynamic ESM Bundling Issues in Lambda:**
   - Replaced `pdf-parse`'s dynamic `require()` with static `pdfjs` bundling (`server/lib/pdfExtractor.js`) so the ARM64 Lambda ESM bundle runs standalone with zero missing module errors.
   - Configured API Gateway `HttpUrlIntegration` to proxy `/assets/*`, `/aws-config.json`, and `/pcm-worklet.js` directly to S3 so concurrent browser requests never hit unreserved Lambda burst limits.
4. **Resilient Fallback Architecture:**
   Because brand-new AWS Free Plan accounts can encounter temporary Bedrock account verification locks (`ValidationException: Operation not allowed`), `/api/analyze` and `/api/resume-context` cascade seamlessly from Amazon Bedrock Nova to an evidence-grounded **AWS Lambda Rules Engine** — keeping the live prototype 100% functional while automatically activating Bedrock Nova once verification clears (with zero code changes or redeployment).

---

## 3. Verification Summary (Observed Live on Deployed AWS Stack)

- `GET /`, `/app`, `/cohort`, `/aws-config.json`, `/api/health`, `/api/config` → `200 OK`
- **Amazon Polly (`Kajal` Neural)** `POST /api/polly/synthesize` → `200 OK` (`audio/mpeg` base64 synthesized live in `ap-south-1`)
- **Amazon Transcribe Custom Vocabulary** (`ap-southeast-1`) → `READY` & registered from PDF resume (`pdf-parse`)
- **Amazon Cognito Guest STS** → Verified live `GetId` + `GetCredentialsForIdentity`
- **Amazon S3 Presigned WAV Upload** → `200 PUT` to private `MediaBucket`
- **Amazon DynamoDB** → Live session persistence + `CAMPUS-DEMO-2026` cohort query (`200 OK`)
- **Automated Smoke Suite (`npm run test:smoke`) & Headless Chrome UI Check** → `0` console errors, `0` failed requests, custom fonts (`Space Grotesk`, `Geist`, `Geist Mono`) verified active.
