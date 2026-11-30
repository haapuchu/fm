import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dispatchApiRequest } from './lib/router.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.all('/api/*', async (req, res) => {
    const result = await dispatchApiRequest({
      method: req.method,
      path: req.path,
      body: req.body || {},
      query: req.query || {},
    });
    res.status(result.status).json(result.payload);
  });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.send('Fluency Mirror AWS API server running. Run "npm run build" to serve the frontend bundle.');
    });
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`Fluency Mirror (AWS local dev) listening on http://localhost:${port}`);
  });
}
