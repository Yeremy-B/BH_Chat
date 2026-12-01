import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, formatDayLabel, conversationToText } from '../src/utils.js';
import { sanitizePhrases, loadPhrases, savePhrases, MAX_PHRASES, MAX_PHRASE_LENGTH } from '../src/storage.js';

class LocalStorageMock {
  constructor() { this.store = {}; }
  getItem(k) { return Object.prototype.hasOwnProperty.call(this.store, k) ? this.store[k] : null; }
  setItem(k, v) { this.store[k] = String(v); }
  removeItem(k) { delete this.store[k]; }
  clear() { this.store = {}; }
}
const window = { localStorage: new LocalStorageMock() };
globalThis.window = window;

describe('Separadores de día (src/utils.js)', () => {
  const now = new Date(2026, 11, 1, 15, 0).getTime();

  test('dayKey agrupa por día local', () => {
    assert.equal(dayKey(new Date(2026, 11, 1, 0, 5).getTime()), '2026-12-01');
    assert.equal(dayKey(new Date(2026, 11, 1, 23, 55).getTime()), '2026-12-01');
    assert.notEqual(dayKey(new Date(2026, 10, 30, 23, 59).getTime()), '2026-12-01');
  });

  test('formatDayLabel devuelve Hoy y Ayer', () => {
    assert.equal(formatDayLabel(new Date(2026, 11, 1, 8, 0).getTime(), now), 'Hoy');
    assert.equal(formatDayLabel(new Date(2026, 10, 30, 23, 0).getTime(), now), 'Ayer');
  });

  test('formatDayLabel usa la fecha para días anteriores e incluye el año si es otro', () => {
    const older = formatDayLabel(new Date(2026, 9, 3, 10, 0).getTime(), now);
    assert.match(older, /3/);
    assert.doesNotMatch(older, /2026/);
    assert.match(formatDayLabel(new Date(2025, 4, 3).getTime(), now), /2025/);
    assert.equal(formatDayLabel(0, now), '');
  });
});

describe('Exportación (conversationToText)', () => {
  test('devuelve cadena vacía sin mensajes', () => {
    assert.equal(conversationToText([]), '');
    assert.equal(conversationToText(null), '');
  });

  test('incluye separador de día, hora, etiqueta y texto', () => {
    const now = new Date(2026, 11, 1, 15, 0).getTime();
    const out = conversationToText([
      { id: 'a', kind: 'dict', text: 'hola', ts: new Date(2026, 10, 30, 9, 0).getTime() },
      { id: 'b', kind: 'tts', text: 'qué tal', ts: new Date(2026, 11, 1, 10, 0).getTime() }
    ], now);
    assert.match(out, /— Ayer —/);
    assert.match(out, /— Hoy —/);
    assert.match(out, /Dictado: hola/);
    assert.match(out, /Texto a voz: qué tal/);
    assert.ok(out.indexOf('Ayer') < out.indexOf('Hoy'));
  });
});

describe('Frases rápidas (src/storage.js)', () => {
  beforeEach(() => window.localStorage.clear());

  test('sanitizePhrases filtra, recorta y elimina duplicados', () => {
    const out = sanitizePhrases(['  Hola  ', 'hola', '', 42, null, 'Gracias', 'x'.repeat(MAX_PHRASE_LENGTH + 10)]);
    assert.deepEqual(out.slice(0, 2), ['Hola', 'Gracias']);
    assert.equal(out.length, 3);
    assert.equal(out[2].length, MAX_PHRASE_LENGTH);
    assert.deepEqual(sanitizePhrases('no-array'), []);
  });

  test('sanitizePhrases respeta el máximo', () => {
    const many = Array.from({ length: MAX_PHRASES + 5 }, (_, i) => `frase ${i}`);
    assert.equal(sanitizePhrases(many).length, MAX_PHRASES);
  });

  test('savePhrases y loadPhrases persisten la lista', () => {
    assert.deepEqual(loadPhrases(), []);
    savePhrases(['Necesito ayuda', 'Sí, gracias']);
    assert.deepEqual(loadPhrases(), ['Necesito ayuda', 'Sí, gracias']);
  });

  test('loadPhrases tolera datos corruptos', () => {
    window.localStorage.setItem('bh_chat_phrases', '{no json');
    assert.deepEqual(loadPhrases(), []);
  });
});
