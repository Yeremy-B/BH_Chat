/**
 * Motores de voz, sin interfaz: lectura en voz alta (texto a voz) y dictado (voz a texto).
 *
 * Funcionan igual en el navegador y en la app Android, porque native-bridge.js
 * instala en Android sustitutos con la misma forma que la Web Speech API.
 * Reciben sus dependencias por parámetro para poder probarlos sin navegador.
 */
import {
  splitTextForSpeech,
  cleanSpeechChunk,
  stitchSpeechTranscripts,
  deduplicateAdjacentWords
} from './utils.js';

// ---------- Texto a voz ----------

export function isSpanishVoice(v) {
  if (!v) return false;
  const lang = (v.lang || '').toLowerCase().replace(/_/g, '-');
  const name = (v.name || '').toLowerCase();
  return lang.startsWith('es') || lang.startsWith('spa') || name.includes('spanish') || name.includes('español');
}

export function voiceKey(v) {
  return (v && (v.voiceURI || v.name)) || '';
}

/**
 * Elige la voz: la guardada si existe; si no, una del mismo país del dictado
 * (por ejemplo es-CL), luego cualquiera en español. null = voz del sistema.
 */
export function pickVoice(voices, setting, lang) {
  const list = Array.isArray(voices) ? voices : [];
  if (setting && setting !== 'auto') {
    const chosen = list.find((v) => voiceKey(v) === setting);
    if (chosen) return chosen;
  }
  const norm = (l) => (l || '').toLowerCase().replace(/_/g, '-');
  const wanted = norm(lang);
  const sameRegion = list.filter((v) => norm(v.lang) === wanted);
  if (sameRegion.length) return sameRegion.find((v) => v.localService) || sameRegion[0];
  if (wanted.startsWith('en')) return list.find((v) => norm(v.lang).startsWith('en')) || null;
  const spanish = list.filter(isSpanishVoice);
  return spanish.find((v) => v.localService) || spanish[0] || null;
}

/**
 * Lector en voz alta por fragmentos. Pausar corta la lectura y continuar retoma
 * desde la frase en curso: funciona igual en todos los motores, incluso donde
 * speechSynthesis.pause() no existe o falla (móviles y Android).
 *
 * onChange recibe { status: 'idle'|'speaking'|'paused', id } en cada cambio.
 */
export function createSpeaker({ synth, Utterance, getSettings, onChange = () => {}, onError = () => {} }) {
  let status = 'idle';
  let currentId = null;
  let chunks = [];
  let index = 0;
  let token = 0;

  const supported = Boolean(synth && Utterance);

  function emit() {
    onChange({ status, id: currentId });
  }

  function finish() {
    status = 'idle';
    currentId = null;
    chunks = [];
    index = 0;
    emit();
  }

  function playChunk() {
    const myToken = ++token;
    const settings = getSettings();
    const u = new Utterance(chunks[index]);
    const voice = pickVoice(synth.getVoices ? synth.getVoices() : [], settings.voice, settings.dictationLang);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else {
      u.lang = settings.dictationLang || 'es-CL';
    }
    u.rate = settings.rate;
    u.pitch = settings.pitch;
    u.onend = () => {
      if (myToken !== token || status !== 'speaking') return;
      index++;
      if (index < chunks.length) playChunk();
      else finish();
    };
    u.onerror = (e) => {
      if (myToken !== token || status !== 'speaking') return;
      const code = e && e.error;
      if (code !== 'interrupted' && code !== 'canceled') onError(code || 'desconocido');
      finish();
    };
    synth.speak(u);
  }

  function speak(id, text) {
    if (!supported) {
      onError('no-support');
      return false;
    }
    const parts = splitTextForSpeech(text, 160);
    if (!parts.length) return false;
    token++;
    try { synth.cancel(); } catch {}
    currentId = id;
    chunks = parts;
    index = 0;
    status = 'speaking';
    emit();
    playChunk();
    return true;
  }

  function pause() {
    if (status !== 'speaking') return;
    status = 'paused';
    token++;
    try { synth.cancel(); } catch {}
    emit();
  }

  function resume() {
    if (status !== 'paused') return;
    status = 'speaking';
    emit();
    playChunk();
  }

  function stop() {
    if (status === 'idle') return;
    token++;
    try { synth.cancel(); } catch {}
    finish();
  }

  /** Un toque en el botón de un mensaje: leer, pausar o continuar. */
  function toggle(id, text) {
    if (currentId === id && status === 'speaking') pause();
    else if (currentId === id && status === 'paused') resume();
    else speak(id, text);
  }

  return {
    supported,
    speak,
    pause,
    resume,
    stop,
    toggle,
    get status() { return status; },
    get currentId() { return currentId; }
  };
}

// ---------- Dictado ----------

export function dictationErrorMessage(code) {
  switch (code) {
    case 'no-speech': return 'No escuché nada. Toca el micrófono cuando quieras hablar.';
    case 'not-allowed': return 'La app no tiene permiso para usar el micrófono.';
    case 'service-not-allowed': return 'El reconocimiento de voz no está disponible en este teléfono.';
    case 'audio-capture': return 'No encontré un micrófono que funcione.';
    case 'network': return 'El dictado necesita internet en este navegador y no hay conexión.';
    default: return `El dictado falló (${code || 'desconocido'}).`;
  }
}

/**
 * Dictado continuo con texto en vivo. Resuelve los fragmentos repetidos de los
 * navegadores móviles con las funciones de ensamblado de utils.js.
 *
 * Eventos: onStart(), onPartial(texto), onDone(textoFinal), onError(código).
 */
export function createDictation({
  Recognition,
  getLang,
  onStart = () => {},
  onPartial = () => {},
  onDone = () => {},
  onError = () => {},
  stopTimeoutMs = 900
}) {
  let rec = null;
  let session = 0;
  let active = false;
  let stopping = false;
  let saved = true;
  let finals = [];
  let live = '';
  let fallback = null;

  const supported = typeof Recognition === 'function';

  function clearFallback() {
    if (fallback) {
      clearTimeout(fallback);
      fallback = null;
    }
  }

  function finalize(sid) {
    if (sid !== session || saved) return;
    saved = true;
    clearFallback();
    const text = stitchSpeechTranscripts([(live || stitchSpeechTranscripts(finals) || '').trim()]);
    const wasActive = active;
    active = false;
    stopping = false;
    finals = [];
    live = '';
    onDone(wasActive ? text : '');
  }

  function start() {
    if (!supported || (rec && !saved)) return false;
    clearFallback();
    if (rec) {
      try { rec.abort(); } catch {}
    }
    const sid = ++session;
    saved = false;
    stopping = false;
    finals = [];
    live = '';

    try {
      const r = new Recognition();
      rec = r;
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.lang = getLang();

      r.onstart = () => {
        if (sid !== session || saved) return;
        active = true;
        onStart();
      };

      r.onresult = (event) => {
        if (sid !== session || saved || !active || !event || !event.results) return;
        const finalChunks = [];
        const interimChunks = [];
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (!res || !res[0]) continue;
          const t = cleanSpeechChunk(res[0].transcript);
          if (!t) continue;
          (res.isFinal ? finalChunks : interimChunks).push(t);
        }
        finals = finalChunks;
        const f = stitchSpeechTranscripts(finalChunks);
        const p = stitchSpeechTranscripts(interimChunks);
        const combined = deduplicateAdjacentWords(f && p ? stitchSpeechTranscripts([f, p]) : (f || p));
        // Al detener, algunos navegadores mandan un resultado vacío: no borrar lo ya dicho
        if (!combined && stopping && live) return;
        live = combined;
        onPartial(live);
      };

      r.onerror = (e) => {
        if (sid !== session || saved) return;
        const code = e && e.error;
        if (code && code !== 'aborted') onError(code);
        finalize(sid);
      };

      r.onend = () => finalize(sid);

      r.start();
      return true;
    } catch (err) {
      console.warn('[BH Chat] No se pudo iniciar el dictado:', err);
      onError('audio-capture');
      finalize(sid);
      return false;
    }
  }

  function stop() {
    if (!rec || stopping || saved) return;
    stopping = true;
    const r = rec;
    const sid = session;
    try { r.stop(); } catch {
      try { r.abort(); } catch {}
    }
    // Si el motor no avisa que terminó, guardar igual lo dictado
    clearFallback();
    fallback = setTimeout(() => {
      fallback = null;
      if (sid === session && !saved) {
        finalize(sid);
        try { r.abort(); } catch {}
      }
    }, stopTimeoutMs);
  }

  function toggle() {
    if (stopping) return;
    if (rec && !saved) stop();
    else start();
  }

  return {
    supported,
    start,
    stop,
    toggle,
    get active() { return active; },
    get busy() { return Boolean(rec) && !saved; },
    get stopping() { return stopping; },
    get liveText() { return live; }
  };
}
