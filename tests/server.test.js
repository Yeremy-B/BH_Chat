import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { precachePlugin } from '../vite.config.js';
import { app } from '../server.js';

describe('Vite Precache Manifest Plugin', () => {
  test('precachePlugin genera precache-manifest.json con los archivos de assets/', () => {
    const plugin = precachePlugin();
    let emitted = null;

    const mockContext = {
      emitFile(fileObj) {
        emitted = fileObj;
      }
    };

    const bundle = {
      'assets/index-D8Yk91.js': { type: 'chunk' },
      'assets/style-Bo4o12.css': { type: 'asset' },
      'index.html': { type: 'asset' },
      'favicon.ico': { type: 'asset' }
    };

    plugin.generateBundle.call(mockContext, {}, bundle);

    assert.ok(emitted, 'emitFile debe haber sido llamado');
    assert.equal(emitted.fileName, 'precache-manifest.json');
    const parsed = JSON.parse(emitted.source);
    assert.deepEqual(parsed, ['assets/index-D8Yk91.js', 'assets/style-Bo4o12.css']);
  });
});

describe('Servidor Express (server.js)', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  function assertSecurityHeaders(res) {
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('permissions-policy'), 'microphone=(self)');
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /(?:^|;\s*)script-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|;\s*)style-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|;\s*)font-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|;\s*)img-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|;\s*)manifest-src 'self'(?:;|$)/);
  }

  test('Ruta con extensión inexistente devuelve 404 Not Found con cabeceras de seguridad', async () => {
    const res = await fetch(`${baseUrl}/assets/archivo-que-no-existe.js`);
    assert.equal(res.status, 404);
    assertSecurityHeaders(res);
  });

  test('Ruta SPA sin extensión devuelve fallback 200 (index.html) con cabeceras de seguridad', async () => {
    const res = await fetch(`${baseUrl}/conversacion/activa`);
    assert.equal(res.status, 200);
    assertSecurityHeaders(res);
    const body = await res.text();
    // Debe devolver el contenido de index.html
    assert.ok(body.includes('BH Chat'));
  });

  test('Raíz y manifest responden con cabeceras de seguridad', async () => {
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assertSecurityHeaders(rootRes);

    // manifest.json solo existe después de "npm run build" (dist/); en CI las pruebas corren antes
    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    const hasBuild = existsSync(new URL('../dist/manifest.json', import.meta.url));
    assert.equal(manifestRes.status, hasBuild ? 200 : 404);
    assertSecurityHeaders(manifestRes);
  });

  test('index.html usa ruta relativa ./favicon.ico', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.ok(html.includes('href="./favicon.ico"'));
    assert.ok(!html.includes('href="/favicon.ico"'));
  });
});
