import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createNativeSpeechRecognitionClass,
  createNativeSpeechSynthesis,
  NativeUtterance,
  isNativeApp
} from '../src/native-bridge.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function mockTTS() {
  const calls = { speak: [], stop: 0 };
  let resolveSpeak = null;
  return {
    calls,
    finish: () => resolveSpeak && resolveSpeak(),
    speak(opts) {
      calls.speak.push(opts);
      return new Promise((r) => { resolveSpeak = r; });
    },
    stop() { calls.stop++; return Promise.resolve(); },
    getSupportedVoices() {
      return Promise.resolve({ voices: [{ name: 'en-us-x', lang: 'en-US' }, { name: 'es-es-x', lang: 'es-ES' }] });
    }
  };
}

function mockSR({ granted = true } = {}) {
  const listeners = {};
  const calls = { start: [], stop: 0 };
  return {
    calls,
    listening: false,
    emitPartial(text) { (listeners.partialResults || []).forEach((fn) => fn({ matches: [text] })); },
    checkPermissions: () => Promise.resolve({ speechRecognition: 'prompt' }),
    requestPermissions: () => Promise.resolve({ speechRecognition: granted ? 'granted' : 'denied' }),
    available: () => Promise.resolve({ available: true }),
    addListener(name, fn) {
      (listeners[name] ||= []).push(fn);
      return Promise.resolve({ remove: () => { listeners[name] = listeners[name].filter((f) => f !== fn); } });
    },
    start(opts) { calls.start.push(opts); this.listening = true; return Promise.resolve(); },
    stop() { calls.stop++; this.listening = false; return Promise.resolve(); },
    isListening() { return Promise.resolve({ listening: this.listening }); }
  };
}

describe('Puente nativo: síntesis de voz', () => {
  test('fuera de la app Android no se activa', () => {
    assert.equal(isNativeApp(), false);
  });

  test('carga voces, avisa del cambio y usa el índice de la voz elegida', async () => {
    const plugin = mockTTS();
    const synth = createNativeSpeechSynthesis(plugin);
    let changed = 0;
    synth.onvoiceschanged = () => changed++;
    await synth.loadVoices();
    assert.equal(changed, 1);
    const voices = synth.getVoices();
    assert.equal(voices.length, 2);

    const u = new NativeUtterance('Hola');
    u.voice = voices[1];
    u.rate = 1.2;
    let started = 0;
    let ended = 0;
    u.onstart = () => started++;
    u.onend = () => ended++;
    synth.speak(u);
    await tick();
    assert.equal(started, 1);
    assert.equal(plugin.calls.speak[0].voice, 1);
    assert.equal(plugin.calls.speak[0].lang, 'es-ES');
    assert.equal(plugin.calls.speak[0].rate, 1.2);
    plugin.finish();
    await tick();
    assert.equal(ended, 1);
    assert.equal(synth.speaking, false);
  });

  test('cancel detiene el motor y descarta el onend pendiente', async () => {
    const plugin = mockTTS();
    const synth = createNativeSpeechSynthesis(plugin);
    const u = new NativeUtterance('Texto largo');
    let ended = 0;
    u.onend = () => ended++;
    synth.speak(u);
    synth.cancel();
    plugin.finish();
    await tick();
    assert.equal(ended, 0);
    assert.equal(plugin.calls.stop, 1);
    assert.equal(plugin.calls.speak[0].voice, undefined);
  });
});

describe('Puente nativo: reconocimiento de voz', () => {
  test('emite resultados parciales y al detener los consolida como finales', async () => {
    const plugin = mockSR();
    const Rec = createNativeSpeechRecognitionClass(plugin, { pollMs: 5, settleMs: 10 });
    const rec = new Rec();
    rec.continuous = true;
    rec.lang = 'es-CL';
    const events = [];
    rec.onstart = () => events.push('start');
    rec.onresult = (e) => events.push(e.results.map((r) => `${r[0].transcript}${r.isFinal ? '!' : '?'}`).join('|'));
    rec.onend = () => events.push('end');

    await rec.start();
    assert.equal(plugin.calls.start[0].language, 'es-CL');
    assert.equal(plugin.calls.start[0].partialResults, true);
    plugin.emitPartial('hola');
    plugin.emitPartial('hola mundo');
    rec.stop();
    await tick(40);
    assert.deepEqual(events, ['start', 'hola?', 'hola mundo?', 'hola mundo!', 'end']);
  });

  test('en modo continuo reinicia el reconocedor tras una pausa y acumula segmentos', async () => {
    const plugin = mockSR();
    const Rec = createNativeSpeechRecognitionClass(plugin, { pollMs: 5, settleMs: 10 });
    const rec = new Rec();
    rec.continuous = true;
    let last = null;
    rec.onresult = (e) => { last = e.results; };
    let ended = 0;
    rec.onend = () => ended++;

    await rec.start();
    plugin.emitPartial('primera frase');
    plugin.listening = false; // Android se detiene solo tras el silencio
    await tick(60);
    assert.ok(plugin.calls.start.length >= 2, 'debía reiniciar el reconocedor');
    assert.equal(ended, 0);
    plugin.emitPartial('segunda');
    assert.deepEqual(last.map((r) => [r[0].transcript, r.isFinal]), [['primera frase', true], ['segunda', false]]);
    rec.stop();
    await tick(30);
    assert.equal(ended, 1);
  });

  test('sin permiso de micrófono informa not-allowed y termina', async () => {
    const plugin = mockSR({ granted: false });
    const Rec = createNativeSpeechRecognitionClass(plugin, { pollMs: 5, settleMs: 10 });
    const rec = new Rec();
    const events = [];
    rec.onerror = (e) => events.push(e.error);
    rec.onend = () => events.push('end');
    await rec.start();
    assert.deepEqual(events, ['not-allowed', 'end']);
    assert.equal(plugin.calls.start.length, 0);
  });
});
