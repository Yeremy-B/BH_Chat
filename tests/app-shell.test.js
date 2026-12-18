import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../index.html');
const appSource = read('../src/app.js');
const pkg = JSON.parse(read('../package.json'));
const cap = JSON.parse(read('../capacitor.config.json'));
const gradle = read('../android/app/build.gradle');

describe('Estructura de la app (index.html + app.js)', () => {
  test('todos los elementos que usa app.js existen en index.html', () => {
    const block = appSource.match(/const ids = \[([\s\S]*?)\];/);
    assert.ok(block, 'no se encontró la lista de ids en app.js');
    const ids = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.ok(ids.length > 30);
    for (const id of [...ids, 'msgSheetTitle']) {
      assert.ok(html.includes(`id="${id}"`), `falta id="${id}" en index.html`);
    }
  });

  test('los íconos usados existen en el sprite', () => {
    const used = new Set([
      ...[...html.matchAll(/href="#i-([a-z]+)"/g)].map((m) => m[1]),
      ...[...appSource.matchAll(/svgIcon\('([a-z]+)'\)/g)].map((m) => m[1])
    ]);
    for (const name of used) assert.ok(html.includes(`<symbol id="i-${name}"`), `falta el ícono i-${name}`);
  });

  test('sin estilos ni scripts en línea (la política de seguridad del servidor los bloquea)', () => {
    assert.ok(!/<style[\s>]/i.test(html));
    assert.ok(!/\sstyle="/i.test(html));
    assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html));
  });

  test('versión igual en package.json, app.js y Android', () => {
    assert.ok(appSource.includes(`APP_VERSION = '${pkg.version}'`));
    assert.ok(gradle.includes(`versionName "${pkg.version}"`));
  });

  test('la app Android tiene un ID propio para instalarse junto a la BH Chat original', () => {
    assert.equal(cap.appId, 'com.bhchat.claude');
    assert.ok(gradle.includes('applicationId "com.bhchat.claude"'));
    assert.notEqual(cap.appId, 'com.bhchat.app');
  });
});
