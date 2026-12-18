import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createSpeaker, createDictation, pickVoice, dictationErrorMessage } from '../src/speech.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function fakeSynth(voices = []) {
  const s = {
    spoken: [],
    cancels: 0,
    current: null,
    getVoices: () => voices,
    speak(u) { s.spoken.push(u); s.current = u; },
    cancel() { s.cancels++; s.current = null; },
    end() { const u = s.current; s.current = null; if (u && u.onend) u.onend({}); },
    fail(error) { const u = s.current; s.current = null; if (u && u.onerror) u.onerror({ error }); }
  };
  return s;
}

class FakeUtterance {
  constructor(text) { this.text = text; }
}

const settings = { voice: 'auto', rate: 1.1, pitch: 0.9, dictationLang: 'es-CL' };

function makeSpeaker(synth) {
  const changes = [];
  const errors = [];
  const sp = createSpeaker({
    synth,
    Utterance: FakeUtterance,
    getSettings: () => settings,
    onChange: (c) => changes.push(c),
    onError: (e) => errors.push(e)
  });
  return { sp, changes, errors };
}

const longText = 'Primera frase bastante larga para la prueba de lectura. '.repeat(3)
  + 'Segunda frase también larga para que el texto se divida en partes. '.repeat(3);

describe('Lectura en voz alta (createSpeaker)', () => {
  test('lee por fragmentos con velocidad, tono y voz del país del dictado', () => {
    const synth = fakeSynth([{ name: 'Jorge', lang: 'es-ES' }, { name: 'Camila', lang: 'es-CL' }]);
    const { sp, changes } = makeSpeaker(synth);
    sp.speak('m1', longText);
    assert.equal(sp.status, 'speaking');
    assert.equal(synth.spoken[0].voice.name, 'Camila');
    assert.equal(synth.spoken[0].rate, 1.1);
    assert.equal(synth.spoken[0].pitch, 0.9);
    let guard = 20;
    while (sp.status === 'speaking' && guard--) synth.end();
    assert.ok(synth.spoken.length > 1, 'debe hablar en varios fragmentos');
    assert.equal(synth.spoken.map((u) => u.text).join(' '), longText.trim());
    assert.equal(sp.status, 'idle');
    assert.deepEqual(changes.at(-1), { status: 'idle', id: null });
  });

  test('pausar corta y continuar retoma desde el fragmento en curso', () => {
    const synth = fakeSynth();
    const { sp } = makeSpeaker(synth);
    sp.speak('m1', longText);
    synth.end();
    const second = synth.current.text;
    sp.toggle('m1', longText);
    assert.equal(sp.status, 'paused');
    assert.equal(synth.current, null);
    sp.toggle('m1', longText);
    assert.equal(sp.status, 'speaking');
    assert.equal(synth.current.text, second);
  });

  test('un fin tardío de una lectura cancelada no avanza la nueva', () => {
    const synth = fakeSynth();
    const { sp } = makeSpeaker(synth);
    sp.speak('a', longText);
    const old = synth.current;
    sp.speak('b', 'Hola');
    old.onend({});
    assert.equal(sp.currentId, 'b');
    assert.equal(synth.current.text, 'Hola');
  });

  test('tocar otro mensaje cambia la lectura; detener deja todo en reposo', () => {
    const synth = fakeSynth();
    const { sp } = makeSpeaker(synth);
    sp.toggle('a', 'Uno');
    sp.toggle('b', 'Dos');
    assert.equal(sp.currentId, 'b');
    sp.stop();
    assert.equal(sp.status, 'idle');
    assert.ok(synth.cancels >= 2);
  });

  test('errores reales se informan; "interrupted" no', () => {
    const synth = fakeSynth();
    const { sp, errors } = makeSpeaker(synth);
    sp.speak('a', 'Uno');
    synth.fail('interrupted');
    sp.speak('b', 'Dos');
    synth.fail('synthesis-failed');
    assert.deepEqual(errors, ['synthesis-failed']);
    assert.equal(sp.status, 'idle');
  });

  test('sin motor de voz avisa y no se cae', () => {
    const errors = [];
    const sp = createSpeaker({ synth: null, Utterance: null, getSettings: () => settings, onError: (e) => errors.push(e) });
    assert.equal(sp.supported, false);
    assert.equal(sp.speak('a', 'Hola'), false);
    assert.deepEqual(errors, ['no-support']);
  });
});

describe('Elección de voz (pickVoice)', () => {
  const voices = [
    { name: 'Monica', voiceURI: 'mon', lang: 'es-ES' },
    { name: 'Paulina', voiceURI: 'pau', lang: 'es_MX', localService: true },
    { name: 'Samantha', voiceURI: 'sam', lang: 'en-US' }
  ];
  test('respeta la voz guardada', () => assert.equal(pickVoice(voices, 'mon', 'es-CL').name, 'Monica'));
  test('prefiere el mismo país', () => assert.equal(pickVoice(voices, 'auto', 'es-MX').name, 'Paulina'));
  test('si no hay del país, una en español', () => assert.equal(pickVoice(voices, 'auto', 'es-CL').name, 'Paulina'));
  test('inglés si el dictado es en inglés', () => assert.equal(pickVoice(voices, 'auto', 'en-US').name, 'Samantha'));
  test('sin voces devuelve null', () => assert.equal(pickVoice([], 'auto', 'es-CL'), null));
});

class FakeRecognition {
  static last = null;
  constructor() { FakeRecognition.last = this; this.started = false; this.stopped = false; this.aborted = false; }
  start() { this.started = true; }
  stop() { this.stopped = true; }
  abort() { this.aborted = true; }
  emit(chunks) {
    const results = chunks.map(([t, isFinal]) => { const r = [{ transcript: t }]; r.isFinal = isFinal; return r; });
    this.onresult({ results });
  }
}

function makeDictation(extra = {}) {
  const log = { partial: [], done: [], errors: [], started: 0 };
  const d = createDictation({
    Recognition: FakeRecognition,
    getLang: () => 'es-CL',
    onStart: () => log.started++,
    onPartial: (t) => log.partial.push(t),
    onDone: (t) => log.done.push(t),
    onError: (e) => log.errors.push(e),
    stopTimeoutMs: 30,
    ...extra
  });
  return { d, log };
}

describe('Dictado (createDictation)', () => {
  test('muestra el texto en vivo y lo entrega al terminar, sin repeticiones del móvil', () => {
    const { d, log } = makeDictation();
    d.start();
    const rec = FakeRecognition.last;
    assert.equal(rec.lang, 'es-CL');
    assert.equal(rec.continuous, true);
    rec.onstart();
    assert.equal(log.started, 1);
    assert.equal(d.active, true);
    rec.emit([['hola', false]]);
    rec.emit([['hola cómo', true], ['hola cómo estás', false]]);
    assert.equal(log.partial.at(-1), 'hola cómo estás');
    d.stop();
    assert.equal(rec.stopped, true);
    rec.onend();
    assert.deepEqual(log.done, ['hola cómo estás']);
    assert.equal(d.busy, false);
  });

  test('si el motor no avisa que terminó, guarda igual lo dictado', async () => {
    const { d, log } = makeDictation();
    d.start();
    const rec = FakeRecognition.last;
    rec.onstart();
    rec.emit([['necesito ayuda', false]]);
    d.stop();
    await tick(60);
    assert.deepEqual(log.done, ['necesito ayuda']);
    assert.equal(rec.aborted, true);
  });

  test('un resultado vacío al detener no borra lo ya dicho', () => {
    const { d, log } = makeDictation();
    d.start();
    const rec = FakeRecognition.last;
    rec.onstart();
    rec.emit([['buenos días', false]]);
    d.stop();
    rec.emit([]);
    rec.onend();
    assert.deepEqual(log.done, ['buenos días']);
  });

  test('errores: avisa y termina; "aborted" se ignora', () => {
    const { d, log } = makeDictation();
    d.start();
    const rec = FakeRecognition.last;
    rec.onstart();
    rec.onerror({ error: 'not-allowed' });
    rec.onend();
    assert.deepEqual(log.errors, ['not-allowed']);
    assert.deepEqual(log.done, ['']);
    d.start();
    const rec2 = FakeRecognition.last;
    rec2.onstart();
    rec2.onerror({ error: 'aborted' });
    assert.deepEqual(log.errors, ['not-allowed']);
  });

  test('tocar dos veces seguidas no abre dos micrófonos', () => {
    const { d } = makeDictation();
    assert.equal(d.start(), true);
    const first = FakeRecognition.last;
    assert.equal(d.start(), false);
    assert.equal(FakeRecognition.last, first);
    d.toggle();
    assert.equal(first.stopped, true);
  });

  test('eventos tardíos de una sesión anterior se ignoran', () => {
    const { d, log } = makeDictation();
    d.start();
    const old = FakeRecognition.last;
    old.onstart();
    d.stop();
    old.onend();
    d.start();
    const fresh = FakeRecognition.last;
    fresh.onstart();
    old.emit([['viejo', true]]);
    old.onend();
    fresh.emit([['nuevo', false]]);
    assert.equal(log.partial.at(-1), 'nuevo');
    assert.equal(d.active, true);
  });

  test('sin reconocimiento de voz no hay dictado', () => {
    const d = createDictation({ Recognition: null, getLang: () => 'es-CL' });
    assert.equal(d.supported, false);
    assert.equal(d.start(), false);
  });

  test('mensajes de error en español claro', () => {
    assert.match(dictationErrorMessage('not-allowed'), /permiso/);
    assert.match(dictationErrorMessage('raro'), /raro/);
  });
});
