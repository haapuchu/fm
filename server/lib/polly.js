import { SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { AWS_REGION, pollyClient } from './awsClients.js';

const VOICE_CONFIG = {
  Kajal: { voiceId: 'Kajal', engine: 'neural', languageCode: 'en-IN', label: 'Kajal (Neural en-IN)' },
  Aditi: { voiceId: 'Aditi', engine: 'standard', languageCode: 'en-IN', label: 'Aditi (Bilingual en-IN/hi-IN)' },
  Raveena: { voiceId: 'Raveena', engine: 'standard', languageCode: 'en-IN', label: 'Raveena (Standard en-IN)' },
};

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function synthesizePollySpeech({ text = '', voice = 'Kajal', ratePct = 96 }) {
  const cleanText = String(text || '').trim().slice(0, 2500);
  if (!cleanText) {
    throw new Error('Text is required for Amazon Polly speech synthesis.');
  }

  const chosen = VOICE_CONFIG[voice] || VOICE_CONFIG.Kajal;
  const clampedRate = Math.max(70, Math.min(130, Math.round(Number(ratePct) || 96)));
  const ssml = `<speak><prosody rate="${clampedRate}%">${escapeXml(cleanText)}</prosody></speak>`;

  const response = await pollyClient.send(
    new SynthesizeSpeechCommand({
      OutputFormat: 'mp3',
      TextType: 'ssml',
      Text: ssml,
      VoiceId: chosen.voiceId,
      Engine: chosen.engine,
      LanguageCode: chosen.languageCode,
    })
  );

  if (!response.AudioStream) {
    throw new Error('Amazon Polly returned an empty audio stream.');
  }

  const bytes = await response.AudioStream.transformToByteArray();
  const audioBase64 = Buffer.from(bytes).toString('base64');

  return {
    audioBase64,
    contentType: response.ContentType || 'audio/mpeg',
    voiceId: chosen.voiceId,
    engine: chosen.engine,
    voiceLabel: chosen.label,
    region: AWS_REGION,
    charCount: response.RequestCharacters || cleanText.length,
  };
}
