import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../src/state.js';
import {
  speakText,
  stopSpeaking,
  pauseSpeaking,
  resumeSpeaking,
  getActiveSession,
  updatePlaybackUI
} from '../src/tts.js';

class MockElement {
  constructor(tag, id = '') {
    this.tagName = tag;
    this.id = id;
    this.dataset = {};
    this.className = '';
    this.textContent = '';
    this.attributes = {};
    this.children = [];
    this.parentNode = null;
    this.classList = {
      add: (cls) => {
        if (!this.classList.contains(cls)) {
          this.className = (this.className + ' ' + cls).trim();
        }
      },
      remove: (cls) => {
        this.className = this.className
          .split(/\s+/)
          .filter(c => c !== cls)
          .join(' ')
          .trim();
      },
      contains: (cls) => this.className.split(/\s+/).includes(cls)
    };
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return this.attributes[k] || null;
  }
  querySelector(selector) {
    if (selector === '.btn-listen') {
      return this.children.find(c => c.className.includes('btn-listen')) || null;
    }
    if (selector === '.bubble-text') {
      return this.children.find(c => c.className.includes('bubble-text')) || null;
    }
    return null;
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
}

class MockSpeechSynthesis {
  constructor() {
    this.speaking = false;
    this.paused = false;
    this.lastSpokenUtterance = null;
    this.calls = {
      speak: [],
      pause: 0,
      resume: 0,
      cancel: 0
    };
  }
  getVoices() {
    return [{ name: 'Voz Prueba', lang: 'es-ES' }];
  }
  speak(utter) {
    this.speaking = true;
    this.paused = false;
    this.lastSpokenUtterance = utter;
    this.calls.speak.push(utter);
    if (utter.onstart) {
      utter.onstart();
    }
  }
  pause() {
    this.paused = true;
    this.calls.pause++;
  }
  resume() {
    this.paused = false;
    this.calls.resume++;
  }
  cancel() {
    this.speaking = false;
    this.paused = false;
    this.calls.cancel++;
    if (this.lastSpokenUtterance) {
      const u = this.lastSpokenUtterance;
      if (u.onerror) {
        try { u.onerror({ error: 'canceled' }); } catch (_) {}
      }
      if (u.onend) {
        try { u.onend(); } catch (_) {}
      }
    }
  }
}

class MockSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text;
    this.voice = null;
    this.lang = 'es-ES';
    this.rate = 1.0;
    this.onstart = null;
    this.onend = null;
    this.onerror = null;
  }
}

globalThis.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;

let domBubbles = [];
globalThis.document = {
  querySelectorAll: (selector) => {
    if (selector === '.chat-bubble') {
      return domBubbles;
    }
    return [];
  },
  createElement: (tag) => new MockElement(tag)
};

describe('Pausa y Reanudación de Texto a Voz (src/tts.js)', () => {
  let mockSynth;

  beforeEach(() => {
    mockSynth = new MockSpeechSynthesis();
    globalThis.window = {
      speechSynthesis: mockSynth
    };
    try {
      Object.defineProperty(globalThis.navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        configurable: true,
        writable: true
      });
    } catch (_) {}

    state.speakingMessageId = null;
    state.ttsStatus = 'idle';

    // Crear dos burbujas simuladas en el DOM
    const b1 = new MockElement('div', 'b1');
    b1.className = 'chat-bubble chat-bubble-tts';
    b1.dataset.id = 'msg-1';
    const text1 = new MockElement('div');
    text1.className = 'bubble-text';
    text1.textContent = 'Mensaje de prueba número uno';
    const btn1 = new MockElement('button');
    btn1.className = 'bubble-action-btn btn-listen';
    btn1.textContent = '🔊 Escuchar';
    b1.appendChild(text1);
    b1.appendChild(btn1);

    const b2 = new MockElement('div', 'b2');
    b2.className = 'chat-bubble chat-bubble-tts';
    b2.dataset.id = 'msg-2';
    const text2 = new MockElement('div');
    text2.className = 'bubble-text';
    text2.textContent = 'Segundo mensaje de prueba';
    const btn2 = new MockElement('button');
    btn2.className = 'bubble-action-btn btn-listen';
    btn2.textContent = '🔊 Escuchar';
    b2.appendChild(text2);
    b2.appendChild(btn2);

    domBubbles = [b1, b2];
  });

  test('Estado inicial es idle y los botones dicen "🔊 Escuchar"', () => {
    assert.equal(state.ttsStatus, 'idle');
    assert.equal(state.speakingMessageId, null);
    updatePlaybackUI();
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '🔊 Escuchar');
    assert.equal(domBubbles[1].querySelector('.btn-listen').textContent, '🔊 Escuchar');
  });

  test('En escritorio: speakText -> pauseSpeaking -> resumeSpeaking', () => {
    // 1. Iniciar lectura de mensaje 1
    speakText('Mensaje de prueba número uno', 'msg-1');
    assert.equal(state.speakingMessageId, 'msg-1');
    assert.equal(state.ttsStatus, 'speaking');
    assert.equal(mockSynth.calls.speak.length, 1);
    assert.equal(domBubbles[0].classList.contains('speaking-active'), true);
    assert.equal(domBubbles[0].classList.contains('paused'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '⏸ Pausar');

    // 2. Pausar lectura
    pauseSpeaking();
    assert.equal(state.speakingMessageId, 'msg-1');
    assert.equal(state.ttsStatus, 'paused');
    assert.equal(mockSynth.calls.pause, 1);
    assert.equal(domBubbles[0].classList.contains('speaking-active'), true);
    assert.equal(domBubbles[0].classList.contains('paused'), true);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '▶ Continuar');

    // 3. Reanudar lectura
    resumeSpeaking();
    assert.equal(state.speakingMessageId, 'msg-1');
    assert.equal(state.ttsStatus, 'speaking');
    assert.equal(mockSynth.calls.resume, 1);
    assert.equal(domBubbles[0].classList.contains('speaking-active'), true);
    assert.equal(domBubbles[0].classList.contains('paused'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '⏸ Pausar');
  });

  test('Finalización natural de la lectura restaura ttsStatus = "idle"', () => {
    speakText('Mensaje de prueba número uno', 'msg-1');
    assert.equal(state.ttsStatus, 'speaking');

    // Simular que el sintetizador emite onend
    const currentUtter = mockSynth.lastSpokenUtterance;
    assert.ok(currentUtter);
    currentUtter.onend();

    assert.equal(state.speakingMessageId, null);
    assert.equal(state.ttsStatus, 'idle');
    assert.equal(domBubbles[0].classList.contains('speaking-active'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '🔊 Escuchar');
  });

  test('Cambiar de burbuja detiene la anterior e inicia la nueva directamente', () => {
    // 1. Leer burbuja 1 y pausarla
    speakText('Mensaje de prueba número uno', 'msg-1');
    pauseSpeaking();
    assert.equal(state.speakingMessageId, 'msg-1');
    assert.equal(state.ttsStatus, 'paused');

    // 2. Tocar Escuchar en burbuja 2
    speakText('Segundo mensaje de prueba', 'msg-2');
    assert.equal(state.speakingMessageId, 'msg-2');
    assert.equal(state.ttsStatus, 'speaking');

    // La burbuja 1 vuelve a estado normal ("🔊 Escuchar")
    assert.equal(domBubbles[0].classList.contains('speaking-active'), false);
    assert.equal(domBubbles[0].classList.contains('paused'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '🔊 Escuchar');

    // La burbuja 2 queda activa ("⏸ Pausar")
    assert.equal(domBubbles[1].classList.contains('speaking-active'), true);
    assert.equal(domBubbles[1].classList.contains('paused'), false);
    assert.equal(domBubbles[1].querySelector('.btn-listen').textContent, '⏸ Pausar');
  });

  test('stopSpeaking detiene lectura y pausa por completo (Escape y Vaciar conversación)', () => {
    speakText('Mensaje de prueba número uno', 'msg-1');
    pauseSpeaking();
    assert.equal(state.ttsStatus, 'paused');

    stopSpeaking();
    assert.equal(state.speakingMessageId, null);
    assert.equal(state.ttsStatus, 'idle');
    assert.equal(domBubbles[0].classList.contains('speaking-active'), false);
    assert.equal(domBubbles[0].classList.contains('paused'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '🔊 Escuchar');
  });

  test('En móvil: pauseSpeaking cancela y guarda chunk, resumeSpeaking retoma desde el chunk pendiente', () => {
    // Simular navegador móvil
    Object.defineProperty(globalThis.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)',
      configurable: true,
      writable: true
    });

    const longText = 'Primera oración completa para fragmentar en móvil. Segunda oración para continuar leyendo después de la pausa.';
    speakText(longText, 'msg-1');

    const session = getActiveSession();
    assert.ok(session);
    assert.equal(session.isMobile, true);
    assert.equal(state.ttsStatus, 'speaking');

    // Pausar en móvil: debe guardar pausedChunkIndex y llamar a cancel() sin perder la sesión
    pauseSpeaking();
    assert.equal(state.ttsStatus, 'paused');
    assert.equal(session.isPausingMobile, true);
    assert.equal(domBubbles[0].classList.contains('paused'), true);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '▶ Continuar');

    // Reanudar en móvil: debe restaurar speaking y continuar
    resumeSpeaking();
    assert.equal(state.ttsStatus, 'speaking');
    assert.equal(session.isPausingMobile, false);
    assert.equal(domBubbles[0].classList.contains('paused'), false);
    assert.equal(domBubbles[0].querySelector('.btn-listen').textContent, '⏸ Pausar');
  });
});
