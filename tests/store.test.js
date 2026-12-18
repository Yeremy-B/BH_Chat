import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadAll, saveMessages, saveSettings, savePhrases, KEYS, LEGACY_KEYS,
  DEFAULT_PHRASES, DEFAULT_SETTINGS, MAX_MESSAGES, MAX_PHRASES,
  sanitizeSettings, sanitizeMessages, sanitizePhrases,
  buildBackup, backupFilename, parseBackup, mergeMessages
} from '../src/store.js';

class MemoryStorage {
  constructor(init = {}) { this.data = { ...init }; }
  getItem(k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; }
  setItem(k, v) { this.data[k] = String(v); }
  removeItem(k) { delete this.data[k]; }
}

const msg = (id, ts, kind = 'tts', text = `texto ${id}`) => ({ id, kind, text, ts });

describe('Carga inicial (store.js)', () => {
  test('sin datos: conversación vacía, ajustes por defecto y frases de inicio', () => {
    const r = loadAll(new MemoryStorage());
    assert.deepEqual(r.messages, []);
    assert.deepEqual(r.settings, DEFAULT_SETTINGS);
    assert.deepEqual(r.phrases, DEFAULT_PHRASES);
    assert.equal(r.migrated, false);
  });

  test('trae mensajes, ajustes y frases de la BH Chat original la primera vez', () => {
    const storage = new MemoryStorage({
      [LEGACY_KEYS.messages]: JSON.stringify([msg('a', 1, 'dict'), msg('b', 2)]),
      [LEGACY_KEYS.settings]: JSON.stringify({ voice: 'auto', rate: 1.2, dictationLang: 'es-MX' }),
      [LEGACY_KEYS.phrases]: JSON.stringify(['Gracias, profe'])
    });
    const r = loadAll(storage);
    assert.equal(r.migrated, true);
    assert.deepEqual(r.messages.map((m) => m.id), ['a', 'b']);
    assert.equal(r.settings.rate, 1.2);
    assert.equal(r.settings.dictationLang, 'es-MX');
    assert.equal(r.settings.theme, 'auto');
    assert.deepEqual(r.phrases, ['Gracias, profe']);
  });

  test('si ya hay datos propios no vuelve a mirar los de la app original', () => {
    const storage = new MemoryStorage({
      [KEYS.messages]: JSON.stringify([msg('nuevo', 5)]),
      [LEGACY_KEYS.messages]: JSON.stringify([msg('viejo', 1)])
    });
    const r = loadAll(storage);
    assert.equal(r.migrated, false);
    assert.deepEqual(r.messages.map((m) => m.id), ['nuevo']);
  });

  test('una lista de frases vacía guardada se respeta (no vuelven las de inicio)', () => {
    const storage = new MemoryStorage({ [KEYS.phrases]: '[]' });
    assert.deepEqual(loadAll(storage).phrases, []);
  });

  test('JSON dañado no rompe la carga', () => {
    const storage = new MemoryStorage({ [KEYS.messages]: '{roto', [KEYS.settings]: 'x' });
    const r = loadAll(storage);
    assert.deepEqual(r.messages, []);
    assert.deepEqual(r.settings, DEFAULT_SETTINGS);
  });

  test('guardar y volver a cargar conserva todo', () => {
    const storage = new MemoryStorage();
    saveMessages([msg('x', 10, 'dict')], storage);
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark', textSize: 'xl', pitch: 1.3 }, storage);
    savePhrases(['Hola', 'hola', 'Chao'], storage);
    const r = loadAll(storage);
    assert.equal(r.messages[0].kind, 'dict');
    assert.equal(r.settings.theme, 'dark');
    assert.equal(r.settings.textSize, 'xl');
    assert.equal(r.settings.pitch, 1.3);
    assert.deepEqual(r.phrases, ['Hola', 'Chao']);
  });

  test('guardar falla sin lanzar error cuando el almacenamiento está lleno', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
    assert.equal(saveMessages([msg('a', 1)], full), false);
  });
});

describe('Validación de datos', () => {
  test('mensajes: descarta inválidos y repetidos, recorta y limita a MAX_MESSAGES', () => {
    const list = [
      msg('a', 1), msg('a', 2), { id: 'b', kind: 'otro', text: 'x', ts: 1 },
      { id: 'c', kind: 'tts', text: '   ', ts: 1 }, null, msg('d', 3)
    ];
    assert.deepEqual(sanitizeMessages(list).map((m) => m.id), ['a', 'd']);
    const many = Array.from({ length: MAX_MESSAGES + 25 }, (_, i) => msg(`m${i}`, i));
    const out = sanitizeMessages(many);
    assert.equal(out.length, MAX_MESSAGES);
    assert.equal(out[0].id, 'm25');
  });

  test('ajustes: valores fuera de rango o desconocidos vuelven a los por defecto', () => {
    const s = sanitizeSettings({ rate: 9, pitch: 'x', theme: 'neón', textSize: 'xxl', dictationLang: 'fr-FR', vibrate: 'sí' });
    assert.equal(s.rate, 2);
    assert.equal(s.pitch, DEFAULT_SETTINGS.pitch);
    assert.equal(s.theme, 'auto');
    assert.equal(s.textSize, 'm');
    assert.equal(s.dictationLang, 'es-CL');
    assert.equal(s.vibrate, true);
  });

  test('frases: sin repetidas y con tope', () => {
    const many = Array.from({ length: MAX_PHRASES + 5 }, (_, i) => `Frase ${i}`);
    assert.equal(sanitizePhrases(many).length, MAX_PHRASES);
    assert.deepEqual(sanitizePhrases(['  Sí ', 'sí', 5, '']), ['Sí']);
  });
});

describe('Respaldo', () => {
  test('el respaldo se puede leer de vuelta', () => {
    const data = buildBackup({ messages: [msg('a', 1)], settings: DEFAULT_SETTINGS, phrases: ['Hola'] }, new Date(2026, 11, 18));
    const parsed = parseBackup(JSON.stringify(data));
    assert.equal(parsed.messages.length, 1);
    assert.deepEqual(parsed.phrases, ['Hola']);
    assert.equal(backupFilename(new Date(2026, 11, 18)), 'bh-chat-2-respaldo-2026-12-18.json');
  });

  test('acepta respaldos de la BH Chat original (version 1)', () => {
    const old = { app: 'bh-chat', version: 1, messages: [msg('o1', 5, 'dict')], settings: { voice: 'auto', rate: 0.8, dictationLang: 'es-CL' }, phrases: ['Necesito ayuda'] };
    const parsed = parseBackup(JSON.stringify(old));
    assert.equal(parsed.messages[0].kind, 'dict');
    assert.equal(parsed.settings.rate, 0.8);
  });

  test('rechaza archivos que no son respaldos', () => {
    assert.throws(() => parseBackup('no es json'), /no es un respaldo/);
    assert.throws(() => parseBackup('{"app":"otra","messages":[]}'), /no es un respaldo/);
  });

  test('unir respaldos no duplica y ordena por hora', () => {
    const r = mergeMessages([msg('a', 10), msg('c', 30)], [msg('b', 20), msg('a', 10)]);
    assert.deepEqual(r.messages.map((m) => m.id), ['a', 'b', 'c']);
    assert.equal(r.added, 1);
  });
});
