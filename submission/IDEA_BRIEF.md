# Idea Brief — Fluency Mirror (Built on AWS)

- **Competition:** Techfest IIT Bombay 2026–27 · *Campus to Cloud Hackathon sponsored by AWS*
- **Team / Builder:** Team Lotux (Yumnam Adit Singh) · **AWS Builder Center Alias:** `haapuchu`
- **Live Working Prototype (AWS):** https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com
- **Cohort Dashboard:** https://wvbe72nzal.execute-api.ap-south-1.amazonaws.com/cohort

---

## 1. The Problem

Millions of final-year engineering students and early-career developers across Tier-2 and Tier-3 Indian campuses write clean code and strong written English. Yet under live campus placement interviews, technical round probing, or US/global client standups, two delivery failures show up in the first 60 seconds:

1. **Slow Time-to-Point & Mid-Sentence Freezes:** Nervous speakers spend 15–30 seconds on conversational preambles or stall silently for >1.2 seconds when asked a sharp follow-up.
2. **Hinglish & Filler Crutches:** Speakers unconsciously lean on verbal crutches such as *"matlab"*, *"toh"*, *"yaar"*, *"basically"*, *"actually"*, and *"you know"*.

Existing spoken-English tools focus on memorizing Western accents or typing chat prompts. **Keyboards hide the real problem** because backspacing masks hesitation, while accent drills penalize natural Indian English instead of training concise structure.

---

## 2. Who It Is For

- **Primary Users:** Final-year B.Tech / M.Tech / BCA / MCA students across Indian colleges preparing for campus placement technical and HR interviews (especially from Tier-2/3 cities and shared college hostels).
- **Secondary Users:** Early-career engineers joining remote client standups, plus **college Placement Cells / Training & Placement Coordinators** tracking batch-level spoken readiness via anonymized cohort analytics.

---

## 3. How Fluency Mirror Works (The 60-Second Voice Loop)

1. **Resume & JD Custom Vocabulary Sync:** Upload a resume PDF or paste a Job Description. AWS parses the document (`pdf-parse` + **Amazon Textract** OCR fallback) and registers stack terms (such as `DynamoDB`, `Lambda`, `Kubernetes`, `FastAPI`) into **Amazon Transcribe Custom Vocabulary** (`en-IN`) so technical Indian English isn't misheard.
2. **45-Second Blind Capture (`No Live Text`):** Users speak out loud to an interview prompt while live transcript stays **masked** — preventing self-editing and training real vocal recall. Audio (`16 kHz` PCM) streams via temporary **Amazon Cognito** Guest STS credentials directly to **Amazon Transcribe Streaming** while a browser `AudioWorklet` logs `>1.2s` RMS silence freezes and offers **Hostel Whisper Mode (`3.2x` gain)** for shared rooms.
3. **Diagnostic Mirror (`Lead · Proof · Impact`):** Immediately after stopping, Fluency Mirror reveals:
   - **Time-to-Point** (seconds before stating the direct answer),
   - **Exact Crutch & Freeze Waveform Timeline** synced to Transcribe word timestamps,
   - **3 Anchor Beats** + a **Tightened 30-Second Re-Speak Script** + a tailored **Follow-Up Probe** (powered by **Amazon Bedrock Nova** with an **AWS Lambda** deterministic coaching engine fallback).
4. **Hear & Re-Speak (Attempt 2):** Listen to clear Indian English pacing via **Amazon Polly (`Kajal` Neural)** and immediately record **Attempt 2** to measure Time-to-Point and filler deltas — persisting audio in **Amazon S3** and rollups in **Amazon DynamoDB** to the **Campus Placement Cohort Dashboard** (`/cohort`).

---

## 4. Measurable Bharat Impact

- **Accent-Neutral Confidence:** Evaluates delivery speed, pauses, and structure rather than penalizing regional Indian accents.
- **Built for Shared Indian Hostels:** Software `3.2x` microphone gain enables whisper-quiet late-night interview practice without disturbing roommates.
- **Zero-Key & Campus-Ready Scale:** Runs serverlessly inside the **AWS Free Tier** with anonymous guest access via Cognito Identity Pools and anonymized cohort rollups (`COHORT#<code>`) so any Indian college T&P cell can track batch improvement (`Attempt 1 → Attempt 2 Time-to-Point delta`).
