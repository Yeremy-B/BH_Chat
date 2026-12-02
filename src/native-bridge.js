/**
 * Puente nativo para la app Android (Capacitor).
 *
 * El WebView de Android no implementa la Web Speech API (ni reconocimiento ni síntesis),
 * así que cuando la app corre como APK se instalan sustitutos con la misma interfaz que
 * usan `dictation.js` y `tts.js`, respaldados por los motores nativos del teléfono:
 *   - window.SpeechRecognition  → @capacitor-community/speech-recognition
 *   - window.speechSynthesis    → @capacitor-community/text-to-speech
 *
 * En el navegador (web/PWA) este módulo no hace nada.
 * Debe importarse ANTES que dictation.js y tts.js.
 */
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSR } from '@capacitor-community/speech-recognition';
import { TextToSpeech as NativeTTS } from '@capacitor-community/text-to-speech';

export function isNativeApp() {
  try {
    return Boolean(Capacitor && Capacitor.isNativePlatform());
  } catch (_) {
    return false;
  }
}

/** Construye un resultado con la forma de SpeechRecognitionResult. */
function makeResult(transcript, isFinal) {
  const res = [{ transcript, confidence: 1 }];
  res.isFinal = isFinal;
  return res;
}

/**
 * Sustituto de SpeechRecognition. El reconocedor de Android se detiene solo tras una pausa
 * al hablar; para imitar `continuous = true` se reinicia automáticamente y se van
 * acumulando los segmentos ya reconocidos como resultados finales.
 */
export function createNativeSpeechRecognitionClass(plugin = NativeSR, { pollMs = 600, settleMs = 700 } = {}) {
  return class NativeSpeechRecognition {
    constructor() {
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.lang = 'es-ES';
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;

      this._active = false;
      this._userStopped = false;
      this._committed = [];
      this._partial = '';
      this._handles = [];
      this._poll = null;
      this._notListeningSince = 0;
      this._emptySegments = 0;
      this._restarting = false;
    }

    async start() {
      if (this._active) throw new Error('InvalidStateError: ya iniciado');
      this._active = true;
      this._userStopped = false;
      this._committed = [];
      this._partial = '';
      this._emptySegments = 0;

      try {
        let perm = await plugin.checkPermissions();
        if (!perm || perm.speechRecognition !== 'granted') {
          perm = await plugin.requestPermissions();
        }
        if (!perm || perm.speechRecognition !== 'granted') {
          this._fail('not-allowed');
          return;
        }

        const { available } = await plugin.available();
        if (!available) {
          this._fail('service-not-allowed');
          return;
        }

        this._handles.push(await plugin.addListener('partialResults', (data) => this._onPartial(data)));
        if (!this._active) return;
        if (this._userStopped) {
          this._finish();
          return;
        }

        if (typeof this.onstart === 'function') this.onstart({});
        await this._listen();
        this._poll = setInterval(() => this._checkListening(), pollMs);
      } catch (err) {
        console.warn('[NativeSR] Error al iniciar:', err);
        this._fail('audio-capture');
      }
    }

    stop() {
      if (!this._active || this._userStopped) return;
      this._userStopped = true;
      plugin.stop().catch(() => {});
      // Dar margen a que llegue el resultado final del segmento en curso
      setTimeout(() => this._segmentEnded(), settleMs);
    }

    abort() {
      if (!this._active) return;
      this._userStopped = true;
      this._partial = '';
      plugin.stop().catch(() => {});
      this._finish();
    }

    async _listen() {
      this._notListeningSince = 0;
      await plugin.start({
        language: this.lang,
        maxResults: 1,
        partialResults: true,
        popup: false
      });
    }

    _onPartial(data) {
      if (!this._active) return;
      const text = data && Array.isArray(data.matches) ? (data.matches[0] || '').trim() : '';
      if (!text) return;
      this._partial = text;
      this._emit();
    }

    _emit() {
      if (typeof this.onresult !== 'function') return;
      const results = this._committed.map((t) => makeResult(t, true));
      if (this._partial) results.push(makeResult(this._partial, false));
      this.onresult({ resultIndex: 0, results });
    }

    async _checkListening() {
      if (!this._active || this._userStopped || this._restarting) return;
      let listening;
      try {
        ({ listening } = await plugin.isListening());
      } catch (_) {
        listening = false;
      }
      if (!this._active || this._userStopped) return;

      if (listening) {
        this._notListeningSince = 0;
        return;
      }
      if (!this._notListeningSince) {
        this._notListeningSince = Date.now();
        return;
      }
      if (Date.now() - this._notListeningSince >= settleMs) {
        this._segmentEnded();
      }
    }

    async _segmentEnded() {
      if (!this._active) return;
      this._notListeningSince = 0;

      if (this._partial) {
        this._committed.push(this._partial);
        this._partial = '';
        this._emptySegments = 0;
        this._emit();
      } else {
        this._emptySegments++;
      }

      if (this._userStopped || !this.continuous) {
        this._finish();
        return;
      }

      // Silencio prolongado sin nada dictado: terminar como haría el navegador
      if (this._emptySegments >= 3) {
        if (this._committed.length === 0 && typeof this.onerror === 'function') {
          this.onerror({ error: 'no-speech' });
        }
        this._finish();
        return;
      }

      this._restarting = true;
      try {
        await this._listen();
      } catch (err) {
        console.warn('[NativeSR] Error al reiniciar:', err);
        this._finish();
      } finally {
        this._restarting = false;
      }
    }

    _fail(code) {
      if (typeof this.onerror === 'function') this.onerror({ error: code });
      this._finish();
    }

    _finish() {
      if (!this._active) return;
      this._active = false;
      if (this._poll) {
        clearInterval(this._poll);
        this._poll = null;
      }
      const handles = this._handles;
      this._handles = [];
      handles.forEach((h) => {
        try { h.remove(); } catch (_) {}
      });
      if (typeof this.onend === 'function') this.onend({});
    }
  };
}

/** Sustituto de SpeechSynthesisUtterance. */
export class NativeUtterance {
  constructor(text = '') {
    this.text = text;
    this.lang = '';
    this.rate = 1;
    this.pitch = 1;
    this.volume = 1;
    this.voice = null;
    this.onstart = null;
    this.onend = null;
    this.onerror = null;
  }
}

/**
 * Sustituto de window.speechSynthesis. El motor nativo no tiene pausa real, pero tts.js
 * en móviles ya pausa cancelando y retomando por fragmentos, así que basta con cancel().
 */
export function createNativeSpeechSynthesis(plugin = NativeTTS) {
  let token = 0;
  const synth = {
    speaking: false,
    paused: false,
    pending: false,
    onvoiceschanged: null,
    _voices: [],

    getVoices() {
      return synth._voices.slice();
    },

    speak(utter) {
      const myToken = ++token;
      synth.speaking = true;
      synth.paused = false;
      const voiceIndex = utter.voice ? synth._voices.indexOf(utter.voice) : -1;
      const options = {
        text: utter.text || '',
        lang: utter.lang || (utter.voice && utter.voice.lang) || 'es-ES',
        rate: Number(utter.rate) || 1,
        pitch: Number(utter.pitch) || 1,
        volume: utter.volume === undefined ? 1 : Number(utter.volume),
        queueStrategy: 0
      };
      if (voiceIndex >= 0) options.voice = voiceIndex;

      Promise.resolve().then(() => {
        if (myToken === token && typeof utter.onstart === 'function') utter.onstart({});
      });

      plugin.speak(options).then(
        () => {
          if (myToken !== token) return;
          synth.speaking = false;
          if (typeof utter.onend === 'function') utter.onend({});
        },
        (err) => {
          if (myToken !== token) return;
          synth.speaking = false;
          if (typeof utter.onerror === 'function') utter.onerror({ error: String(err && err.message ? err.message : err) });
        }
      );
    },

    cancel() {
      token++;
      synth.speaking = false;
      synth.paused = false;
      plugin.stop().catch(() => {});
    },

    pause() {
      synth.cancel();
    },

    resume() {},

    async loadVoices() {
      try {
        const { voices } = await plugin.getSupportedVoices();
        synth._voices = Array.isArray(voices) ? voices : [];
      } catch (err) {
        console.warn('[NativeTTS] No se pudieron obtener las voces:', err);
        synth._voices = [];
      }
      if (typeof synth.onvoiceschanged === 'function') synth.onvoiceschanged({});
      return synth._voices;
    }
  };
  return synth;
}

function defineGlobal(name, value) {
  try {
    Object.defineProperty(window, name, { value, configurable: true, writable: true });
  } catch (_) {
    window[name] = value;
  }
}

export function installNativeBridge() {
  if (typeof window === 'undefined' || !isNativeApp()) return false;

  const RecognitionClass = createNativeSpeechRecognitionClass();
  defineGlobal('SpeechRecognition', RecognitionClass);
  defineGlobal('webkitSpeechRecognition', RecognitionClass);

  const synth = createNativeSpeechSynthesis();
  defineGlobal('speechSynthesis', synth);
  defineGlobal('SpeechSynthesisUtterance', NativeUtterance);
  synth.loadVoices();

  document.documentElement.classList.add('native-app');
  return true;
}

installNativeBridge();
