# Fluency Mirror

**Voice-first spoken interview clarity coach built natively on the AWS Free Tier.**

- **Live Prototype (AWS):** https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com
- **Cohort Readiness Dashboard:** https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com/cohort
- **Team / Builder:** Team Lotux (Yumnam Adit Singh) | **AWS Builder Center Alias:** `haapuchu`
- **Competition:** Techfest IIT Bombay 2026-27 — Campus to Cloud Hackathon sponsored by AWS

---

## Overview

Final-year engineering students and early-career developers across India often write clean code and strong English emails, yet struggle in the first 60 seconds of a live technical interview or remote standup call: taking 15-30 seconds to reach their core point, freezing silently (`>1.2s`), or leaning on Hinglish and filler crutches (`"matlab"`, `"toh"`, `"basically"`, `"actually"`).

Text tools conceal pauses through backspacing, and accent trainers judge pronunciation rather than clarity. **Fluency Mirror** hides live text during a 45-second **Blind Capture** session, captures `16 kHz` PCM audio directly from the browser to AWS (with optional `3.2x` **Hostel Whisper Mode** gain for shared hostels), and returns timestamped vocal diagnostics without penalizing Indian accents.

---

## Screenshots

### 1. Landing Page (`https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com`)
![Fluency Mirror Landing Hero](docs/screenshots/landing-hero.png)

### 2. Blind Capture & Resume Sync (`/app`)
![Blind Capture Setup and Resume Vocab Sync](docs/screenshots/blind-capture-setup.png)

### 3. Result Analysis: Time-to-Point, Waveform & Crutch Map
![Result Analysis Diagnostics](docs/screenshots/result-analysis.png)

### 4. Anchor Beats, Polly Re-Speak Script & Interviewer Probes
![Anchor Beats and Tailored Probes](docs/screenshots/anchors-and-probes.png)

### 5. Campus Placement Cohort Dashboard (`/cohort`)
![Placement Cohort Readiness Dashboard](docs/screenshots/cohort-dashboard.png)

---

## Core Loop (End-to-End on AWS)

1. **Resume & Job Description Sync:** Extracts text from uploaded resume PDFs (`pdfjs` with **Amazon Textract** `DetectDocumentText` OCR fallback) and registers stack terms into **Amazon Transcribe Custom Vocabulary** (`en-IN`).
2. **45-Second Blind Capture:** Browser `AudioWorklet` streams `16 kHz` PCM audio directly to **Amazon Transcribe Streaming** (`ap-southeast-1`) using temporary **Amazon Cognito** Guest STS credentials while live transcript text remains hidden. Acoustic pauses exceeding `1.2s` are recorded locally alongside a software `3.2x` gain boost for quiet rooms.
3. **Diagnostic Mirror & Coaching:** **Amazon API Gateway (`HttpApi`)** and **AWS Lambda (`Node.js 22 ARM64`)** compute Time-to-Point (`<5s` target), flag filler/freeze markers on an interactive waveform, and call **Amazon Bedrock Nova** (with a deterministic AWS Lambda Rules Engine fallback) to generate 3 **Anchor Beats** (`Lead`, `Proof`, `Impact`), a tightened 30-second script, and tailored follow-up probes.
4. **Hear & Re-Speak (Attempt 2) + Cohort Tracking:** **Amazon Polly (`Kajal` Neural)** synthesizes pacing audio. Attempt 2 deltas compare hesitation reduction, private WAV recordings save to **Amazon S3** with a 14-day auto-expiry lifecycle policy, and anonymized batch scores persist in **Amazon DynamoDB**.

---

## AWS Services & Free Tier Alignment

All infrastructure is provisioned cleanly in code via [infra/lib/fluency-mirror-stack.ts](infra/lib/fluency-mirror-stack.ts):

| Layer | AWS Service | Region | Purpose |
| :--- | :--- | :--- | :--- |
| **Edge & Routing** | Amazon API Gateway (`HttpApi` v2) | `ap-south-1` | HTTPS SPA routing, `/api/*` Lambda integration, and direct S3 static proxy |
| **Compute** | AWS Lambda (`Node.js 22 ARM64`) | `ap-south-1` | Unified `/api/*` backend (`server/lambda.js`), OCR routing, and fallback engine |
| **Live Speech-to-Text** | Amazon Transcribe Streaming + Custom Vocab | `ap-southeast-1` | Real-time `16 kHz` PCM word timestamps (`en-IN` and 5 Indian languages) |
| **Auth & Direct STS** | Amazon Cognito (User Pool + Identity Pool) | `ap-south-1` | Scoped temporary Guest STS credentials for direct browser-to-AWS audio streaming |
| **AI Coaching** | Amazon Bedrock (`Nova 2 Lite / Lite / Micro`) | `ap-south-1` | Time-to-Point evaluation, Anchor Beats, 30s script tightening, and resume probes |
| **Voice Synthesis** | Amazon Polly (`Kajal` Neural) | `ap-south-1` | Indian-English TTS playback for re-speak coaching and follow-up probes |
| **Document OCR** | Amazon Textract (`DetectDocumentText`) | `ap-south-1` | OCR fallback for scanned image-only resume PDFs |
| **Database** | Amazon DynamoDB (`FluencyMirrorTable`) | `ap-south-1` | Provisioned `5 RCU / 5 WCU` single-table storage for sessions and cohorts |
| **Storage** | Amazon S3 (`WebBucket` + `MediaBucket`) | `ap-south-1` | Static web bundle, runtime `/aws-config.json`, and 14-day expiring encrypted WAVs |

---

## Local Development

Requirements: Node.js 22+.

```bash
npm install
npm run build
npm run test:smoke
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api` to `http://localhost:3000`)
- Local API server: `http://localhost:3000`
- Includes 1-click sample diagnostics and offline fallback rules so workflows can be tested locally before AWS deployment.

---

## Deploying with AWS CDK

```bash
npm --prefix infra install
npx --prefix infra cdk bootstrap aws://<ACCOUNT_ID>/ap-south-1
npm run build
npm --prefix infra run deploy
```

To deploy directly over API Gateway HTTPS + S3 proxy without CloudFront (used on initial Free Plan rollout):

```bash
npx --prefix infra cdk deploy --require-approval never -c skipCloudFront=true
```

---

## Submission Documents

- Idea Brief: [submission/IDEA_BRIEF.pdf](submission/IDEA_BRIEF.pdf)
- AWS Build Summary: [submission/BUILD_SUMMARY.pdf](submission/BUILD_SUMMARY.pdf)
