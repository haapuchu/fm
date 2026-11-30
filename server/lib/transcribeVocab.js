import crypto from 'node:crypto';
import { CreateVocabularyCommand, GetVocabularyCommand } from '@aws-sdk/client-transcribe';
import { AWS_TRANSCRIBE_REGION, transcribeClient } from './awsClients.js';

function sanitizeTranscribePhrases(terms = []) {
  const cleaned = [];
  const seen = new Set();

  for (const raw of terms || []) {
    // Transcribe simple vocabulary phrases allow letters, numbers, spaces, hyphens, periods (for acronyms like Node.js -> Node-dot-js or Node js).
    let phrase = String(raw || '')
      .trim()
      .replace(/\.js\b/gi, ' js')
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (phrase.length < 2 || phrase.length > 60) continue;
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(phrase);
    if (cleaned.length >= 25) break;
  }

  return cleaned;
}

export async function ensureTranscribeVocabulary(terms = []) {
  const phrases = sanitizeTranscribePhrases(terms);
  if (phrases.length === 0) {
    return {
      vocabularyName: '',
      status: 'SKIPPED',
      region: AWS_TRANSCRIBE_REGION,
      phrasesCount: 0,
    };
  }

  const prefix = (process.env.TRANSCRIBE_VOCAB_PREFIX || 'fluency-mirror').replace(/[^a-zA-Z0-9._-]/g, '-');
  const hash = crypto.createHash('sha1').update(phrases.slice().sort().join('|')).digest('hex').slice(0, 10);
  const vocabularyName = `${prefix}-${hash}`;

  try {
    const existing = await transcribeClient.send(
      new GetVocabularyCommand({
        VocabularyName: vocabularyName,
      })
    );
    return {
      vocabularyName,
      status: existing.VocabularyState || 'PENDING',
      region: AWS_TRANSCRIBE_REGION,
      phrasesCount: phrases.length,
    };
  } catch (err) {
    const isNotFound = err?.name === 'BadRequestException' || err?.name === 'NotFoundException' || /not be found|not exist/i.test(String(err?.message || ''));
    if (!isNotFound) {
      throw err;
    }
  }

  const created = await transcribeClient.send(
    new CreateVocabularyCommand({
      VocabularyName: vocabularyName,
      LanguageCode: 'en-IN',
      Phrases: phrases,
    })
  );

  return {
    vocabularyName,
    status: created.VocabularyState || 'PENDING',
    region: AWS_TRANSCRIBE_REGION,
    phrasesCount: phrases.length,
  };
}

export async function getTranscribeVocabularyStatus(vocabularyName) {
  if (!vocabularyName) return { vocabularyName: '', status: 'NONE' };
  const res = await transcribeClient.send(new GetVocabularyCommand({ VocabularyName: vocabularyName }));
  return {
    vocabularyName,
    status: res.VocabularyState || 'PENDING',
    failureReason: res.FailureReason || '',
    region: AWS_TRANSCRIBE_REGION,
  };
}
