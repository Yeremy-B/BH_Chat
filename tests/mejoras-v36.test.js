import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { foldText, findMatches } from '../src/utils.js';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../src/storage.js';
import { computeMainMode, MAIN_LABELS } from '../src/composer.js';

describe('Botón principal (src/composer.js)', () => {
  test('sin texto muestra el micrófono', () => {
    assert.equal(computeMainMode({ isDictating: false, text: '' }), 'mic');
    assert.equal(computeMainMode({ isDictating: false, text: '   \n ' }), 'mic');
  });

  test('con texto escrito muestra el parlante', () => {
    assert.equal(computeMainMode({ isDictating: false, text: 'Hola' }), 'speak');
  });

  test('mientras se dicta muestra detener, aunque haya texto', () => {
    assert.equal(computeMainMode({ isDictating: true, text: '' }), 'stop');
    assert.equal(computeMainMode({ isDictating: true, text: 'Hola' }), 'stop');
  });

  test('cada modo tiene su etiqueta para lectores de pantalla', () => {
    assert.equal(MAIN_LABELS.mic, 'Dictar');
    assert.equal(MAIN_LABELS.speak, 'Decir en voz alta');
    assert.equal(MAIN_LABELS.stop, 'Terminar dictado');
  });
});

describe('Búsqueda (src/utils.js)', () => {
  test('foldText ignora mayúsculas y tildes', () => {
    assert.equal(foldText('Canción ÁRBOL'), 'cancion arbol');
  });

  test('findMatches encuentra todas las coincidencias sin importar tildes', () => {
    assert.deepEqual(findMatches('Mamá dijo mama', 'mama'), [[0, 4], [10, 14]]);
    assert.deepEqual(findMatches('Hola', 'chao'), []);
    assert.deepEqual(findMatches('Hola', '  '), []);
  });
});

describe('Ajustes nuevos (src/storage.js)', () => {
  test('por defecto: tono 1, letra normal y vibración activa', () => {
    assert.equal(DEFAULT_SETTINGS.pitch, 1);
    assert.equal(DEFAULT_SETTINGS.textSize, 'm');
    assert.equal(DEFAULT_SETTINGS.vibrate, true);
  });

  test('sanitizeSettings limita velocidad y tono y descarta valores inválidos', () => {
    const s = sanitizeSettings({ rate: 9, pitch: 0.1, textSize: 'gigante', vibrate: 'sí', voice: '' });
    assert.equal(s.rate, 2);
    assert.equal(s.pitch, 0.5);
    assert.equal(s.textSize, 'm');
    assert.equal(s.vibrate, true);
    assert.equal(s.voice, 'auto');
  });

  test('sanitizeSettings conserva valores válidos y los ajustes de respaldos antiguos', () => {
    const s = sanitizeSettings({ voice: 'Paulina', rate: 1.2, pitch: 1.3, textSize: 'xl', vibrate: false, dictationLang: 'es-AR' });
    assert.deepEqual(s, { voice: 'Paulina', rate: 1.2, pitch: 1.3, dictationLang: 'es-AR', textSize: 'xl', vibrate: false });
    const old = sanitizeSettings({ voice: 'auto', rate: 1.0, dictationLang: 'es-CL' });
    assert.equal(old.pitch, 1);
    assert.equal(old.textSize, 'm');
  });
});
