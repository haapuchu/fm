import path from 'node:path';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { s3Client } from './lib/awsClients.js';
import { dispatchApiRequest } from './lib/router.js';

const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt']);

async function serveStaticFromS3(rawPath) {
  const bucket = process.env.S3_WEB_BUCKET?.trim();
  if (!bucket) return null;

  let decoded = '';
  try {
    decoded = decodeURIComponent(String(rawPath || '/')).replace(/^\/+/, '');
  } catch {
    return { statusCode: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Bad path' };
  }

  if (decoded.includes('..')) {
    return { statusCode: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Invalid path' };
  }

  const initialKey = decoded || 'index.html';
  const fetchObj = async (key) => {
    const out = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const bytes = await out.Body.transformToByteArray();
    return { key, buf: Buffer.from(bytes) };
  };

  let asset;
  try {
    asset = await fetchObj(initialKey);
  } catch {
    if (!path.posix.extname(initialKey)) {
      try {
        asset = await fetchObj('index.html');
      } catch {
        asset = null;
      }
    }
  }

  if (!asset) {
    return { statusCode: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Not found' };
  }

  const ext = path.posix.extname(asset.key).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const isText = TEXT_EXTS.has(ext);
  const cacheControl =
    asset.key === 'index.html' || asset.key === 'aws-config.json'
      ? 'no-cache, no-store, must-revalidate'
      : 'public, max-age=86400';

  return {
    statusCode: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
    body: isText ? asset.buf.toString('utf8') : asset.buf.toString('base64'),
    isBase64Encoded: !isText,
  };
}

export async function handler(event) {
  const method = event?.requestContext?.http?.method || event?.httpMethod || 'GET';
  const rawPath = event?.rawPath || event?.path || '/';

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: CORS_HEADERS,
      body: '',
    };
  }

  if ((method === 'GET' || method === 'HEAD') && !rawPath.startsWith('/api/')) {
    const staticRes = await serveStaticFromS3(rawPath);
    if (staticRes) {
      if (method === 'HEAD') return { ...staticRes, body: '', isBase64Encoded: false };
      return staticRes;
    }
  }

  let parsedBody = {};
  if (event?.body) {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      parsedBody = raw ? JSON.parse(raw) : {};
    } catch {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }),
      };
    }
  }

  const query = event?.queryStringParameters || {};
  const result = await dispatchApiRequest({
    method,
    path: rawPath,
    body: parsedBody,
    query,
  });

  return {
    statusCode: result.status,
    headers: CORS_HEADERS,
    body: JSON.stringify(result.payload),
  };
}
