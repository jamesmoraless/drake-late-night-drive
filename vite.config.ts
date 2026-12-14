import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { handleAnswers, handleEvent } from './server/extras.ts';
import { handleSubmit } from './server/handler.ts';
import { createExampleJudge, createMemoryStore } from './server/memoryStore.ts';
import type { PromptRecord, PublicPrompt } from './shared/types.ts';

const promptsFile = fileURLToPath(new URL('./data/prompts.json', import.meta.url));

function loadPrompts(): PromptRecord[] {
  return JSON.parse(readFileSync(promptsFile, 'utf8')) as PromptRecord[];
}

/**
 * `virtual:prompts` is the browser's view of data/prompts.json: only id,
 * category and prompt text, and only prompts in rotation. Example answers and
 * judge notes never reach the client bundle.
 */
function publicPrompts(): Plugin {
  const id = 'virtual:prompts';
  const resolved = '\0' + id;
  return {
    name: 'late-night-drive:public-prompts',
    resolveId(source) {
      return source === id ? resolved : null;
    },
    load(loadId) {
      if (loadId !== resolved) return null;
      this.addWatchFile(promptsFile);
      const prompts: PublicPrompt[] = loadPrompts()
        .filter((p) => !p.needs_review)
        .map(({ id: promptId, category, prompt }) => ({ id: promptId, category, prompt }));
      return `export default ${JSON.stringify(prompts)};`;
    },
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk: Buffer) => (data += chunk.toString()));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

/**
 * Local stand-in for the functions in api/ so `npm run dev` is playable with no keys.
 * It runs the real handler against an in-memory store and judges answers by
 * matching the prompt's example answers. Use `vercel dev` for the real thing.
 */
function devApi(): Plugin {
  const store = createMemoryStore({ rateLimit: 10_000 });
  const judge = createExampleJudge();
  return {
    name: 'late-night-drive:dev-api',
    apply: 'serve',
    configureServer(server) {
      const routes: Record<string, (body: unknown) => Promise<{ status: number; body: unknown }>> = {
        '/api/submit': (body) => handleSubmit(body, 'dev', { prompts: loadPrompts(), store, judge }),
        '/api/event': (body) => handleEvent(body, 'dev', { prompts: loadPrompts(), store }),
        '/api/answers': (body) => handleAnswers(body, 'dev', { prompts: loadPrompts(), store }),
      };
      for (const [path, run] of Object.entries(routes)) {
        server.middlewares.use(path, (req, res) => {
          void (async () => {
            res.setHeader('Content-Type', 'application/json');
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end(JSON.stringify({ code: 'method', error: 'Use POST.' }));
              return;
            }
            let body: unknown = null;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              body = null;
            }
            if (path === '/api/submit') await new Promise((r) => setTimeout(r, 450)); // feel like a real round trip
            const result = await run(body);
            res.statusCode = result.status;
            res.end(JSON.stringify(result.body));
          })();
        });
      }
    },
  };
}

/**
 * Link previews need absolute URLs. SITE_URL wins if set; otherwise Vercel's
 * production domain is used; locally the tags fall back to root-relative paths.
 */
function siteUrl(): Plugin {
  const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return {
    name: 'late-night-drive:site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', host.replace(/\/+$/, '')),
  };
}

/** Locally, /drizzy-crib (no trailing slash) should open the walkaround, as it does on Vercel. */
function cribRoute(): Plugin {
  const redirect = (req: IncomingMessage, res: { statusCode: number; setHeader(name: string, value: string): void; end(): void }, next: () => void) => {
    if (req.url === '/drizzy-crib' || req.url?.startsWith('/drizzy-crib?')) {
      res.statusCode = 302;
      res.setHeader('Location', req.url.replace('/drizzy-crib', '/drizzy-crib/'));
      res.end();
      return;
    }
    next();
  };
  return {
    name: 'late-night-drive:crib-route',
    configureServer: (server) => void server.middlewares.use(redirect),
    configurePreviewServer: (server) => void server.middlewares.use(redirect),
  };
}

export default defineConfig({
  plugins: [publicPrompts(), devApi(), siteUrl(), cribRoute()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      // Two pages: the game, and the walkaround easter egg at /drizzy-crib.
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        crib: fileURLToPath(new URL('./drizzy-crib/index.html', import.meta.url)),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
