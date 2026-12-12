import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, formatDayLabel, conversationToText } from '../src/utils.js';
import {
  sanitizePhrases, loadPhrases, savePhrases, MAX_PHRASES, MAX_PHRASE_LENGTH,
  buildBackup, backupFilename, parseBackup, mergeMessages, MAX_MESSAGES
} from '../src/storage.js';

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

describe('Respaldo e importación (src/storage.js)', () => {
  const msg = (id, ts, text = `texto ${id}`, kind = 'tts') => ({ id, kind, text, ts });

  test('buildBackup arma el archivo con mensajes, ajustes y frases válidos', () => {
    const date = new Date(2026, 11, 12, 10, 0);
    const data = buildBackup({
      messages: [msg('a', 1), { id: 5, kind: 'tts', text: 'malo' }],
      settings: { voice: 'auto', rate: 1.2, dictationLang: 'es-CL' },
      phrases: ['Gracias', 'gracias', '']
    }, date);
    assert.equal(data.app, 'bh-chat');
    assert.equal(data.version, 1);
    assert.equal(data.exportedAt, date.toISOString());
    assert.deepEqual(data.messages.map((m) => m.id), ['a']);
    assert.equal(data.settings.rate, 1.2);
    assert.deepEqual(data.phrases, ['Gracias']);
  });

  test('backupFilename usa el formato bh-chat-respaldo-AAAA-MM-DD.json', () => {
    assert.equal(backupFilename(new Date(2026, 0, 5)), 'bh-chat-respaldo-2026-01-05.json');
  });

  test('parseBackup lee un respaldo propio y descarta entradas inválidas', () => {
    const text = JSON.stringify({
      app: 'bh-chat',
      version: 1,
      messages: [msg('a', 1), { id: 'b', kind: 'otro', text: 'x' }, null],
      settings: { voice: 'Paulina', rate: 'rápido' },
      phrases: ['Necesito ayuda', 42]
    });
    const parsed = parseBackup(text);
    assert.deepEqual(parsed.messages.map((m) => m.id), ['a']);
    assert.equal(parsed.settings.voice, 'Paulina');
    assert.equal(parsed.settings.rate, 1.0);
    assert.equal(parsed.settings.dictationLang, 'es-CL');
    assert.deepEqual(parsed.phrases, ['Necesito ayuda']);
  });

  test('parseBackup rechaza archivos que no son respaldos de BH Chat', () => {
    assert.throws(() => parseBackup('no es json'), /no es un respaldo válido/);
    assert.throws(() => parseBackup(JSON.stringify({ messages: [] })), /no es un respaldo válido/);
    assert.throws(() => parseBackup(JSON.stringify({ app: 'bh-chat' })), /no es un respaldo válido/);
    assert.throws(() => parseBackup('null'), /no es un respaldo válido/);
  });

  test('parseBackup sin ajustes devuelve settings null', () => {
    const parsed = parseBackup(JSON.stringify({ app: 'bh-chat', messages: [] }));
    assert.equal(parsed.settings, null);
    assert.deepEqual(parsed.phrases, []);
  });

  test('mergeMessages no duplica ids y ordena por hora', () => {
    const current = [msg('a', 10), msg('c', 30)];
    const incoming = [msg('a', 10, 'otra versión'), msg('b', 20), msg('d', 40)];
    const { messages, added } = mergeMessages(current, incoming);
    assert.deepEqual(messages.map((m) => m.id), ['a', 'b', 'c', 'd']);
    assert.equal(messages[0].text, 'texto a', 'se conserva el mensaje existente');
    assert.equal(added, 2);
  });

  test('mergeMessages respeta el máximo de 200 y cuenta solo lo que queda', () => {
    const current = Array.from({ length: 200 }, (_, i) => msg(`n${i}`, 1000 + i));
    const incoming = [msg('viejo', 1), msg('nuevo', 5000)];
    const { messages, added } = mergeMessages(current, incoming);
    assert.equal(messages.length, MAX_MESSAGES);
    assert.equal(messages[messages.length - 1].id, 'nuevo');
    assert.ok(!messages.some((m) => m.id === 'viejo'));
    assert.equal(added, 1);
  });

  test('el respaldo exportado se puede volver a importar', () => {
    const original = [msg('a', 1, 'Hola', 'dict'), msg('b', 2, 'Chao')];
    const text = JSON.stringify(buildBackup({ messages: original, settings: {}, phrases: ['Gracias'] }));
    const parsed = parseBackup(text);
    const { messages, added } = mergeMessages([], parsed.messages);
    assert.deepEqual(messages, original);
    assert.equal(added, 2);
    assert.deepEqual(parsed.phrases, ['Gracias']);
  });
});
