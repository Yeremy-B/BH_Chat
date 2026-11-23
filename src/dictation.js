import { state, el } from './state.js';
import { cleanSpeechChunk, stitchSpeechTranscripts, deduplicateAdjacentWords } from './utils.js';
import { renderLiveBubble, removeLiveBubble, addMessage, renderChatThread, setStatus } from './chat.js';
import { stopSpeaking } from './tts.js';

let recognition = null;
let sessionFinalChunks = [];
let currentSessionId = 0;
let sessionSaved = false;
let isStopping = false;
let stopFallbackTimer = null;

let SpeechRecognitionClass = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
  : null;

function clearStopFallbackTimer() {
  if (stopFallbackTimer) {
    clearTimeout(stopFallbackTimer);
    stopFallbackTimer = null;
  }
}

export function setSpeechRecognitionClass(cls) {
  SpeechRecognitionClass = cls;
}

export function getCurrentSessionId() {
  return currentSessionId;
}

export function isSpeechRecognitionSupported() {
  return SpeechRecognitionClass !== null;
}

export function updateMicButtonUI() {
  if (!el.micBtn) return;

  if (!isSpeechRecognitionSupported()) {
    el.micBtn.disabled = true;
    el.micBtn.classList.remove('recording');
    el.micBtn.classList.add('disabled');
    el.micBtn.setAttribute('aria-label', 'Dictado no disponible');
    el.micBtn.setAttribute('title', 'Dictado no disponible en este navegador');
    return;
  }

  if (state.isDictating && !isStopping) {
    el.micBtn.classList.add('recording');
    el.micBtn.setAttribute('aria-label', 'Detener dictado');
    el.micBtn.setAttribute('title', 'Detener dictado');
  } else {
    el.micBtn.classList.remove('recording');
    el.micBtn.setAttribute('aria-label', 'Iniciar dictado');
    el.micBtn.setAttribute('title', 'Iniciar dictado');
  }
}

export function setupDictation() {
  if (!isSpeechRecognitionSupported()) {
    updateMicButtonUI();
    setStatus('Dictado no disponible en este navegador. El texto a voz sí funciona.');
    return;
  }
  updateMicButtonUI();
}

export function finalizeSession(sessionId) {
  // Ignorar si el evento pertenece a una sesión que ya no está activa
  if (sessionId !== currentSessionId) return;
  // Asegurar que el mensaje se guarde una sola vez por sesión
  if (sessionSaved) return;
  sessionSaved = true;
  isStopping = false;
  clearStopFallbackTimer();

  const stitchedFinals = stitchSpeechTranscripts(sessionFinalChunks);
  const rawFinal = (state.interimTranscript || stitchedFinals || '').trim();
  const finalText = rawFinal ? stitchSpeechTranscripts([rawFinal]) : '';
  removeLiveBubble();

  if (state.isDictating && finalText) {
    addMessage({ kind: 'dict', text: finalText });
    setStatus('Dictado guardado.');
  } else if (state.messages.length === 0) {
    // Si no hubo voz y la conversación estaba vacía, restaurar el estado vacío
    renderChatThread();
  }

  state.isDictating = false;
  state.interimTranscript = '';
  sessionFinalChunks = [];
  updateMicButtonUI();
}

export function startDictation() {
  if (!isSpeechRecognitionSupported()) {
    setStatus('Dictado no disponible en este navegador. El texto a voz sí funciona.');
    return;
  }

  // Detener cualquier reproducción en curso para evitar retroalimentación
  stopSpeaking();
  clearStopFallbackTimer();

  const prevRecognition = recognition;
  currentSessionId++;
  const sessionId = currentSessionId;
  sessionSaved = false;
  isStopping = false;
  sessionFinalChunks = [];
  state.interimTranscript = '';

  if (prevRecognition) {
    try {
      prevRecognition.abort();
    } catch (_) {}
  }

  try {
    const rec = new SpeechRecognitionClass();
    recognition = rec;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = state.settings.dictationLang || 'es-CL';

    rec.onstart = () => {
      if (sessionId !== currentSessionId || sessionSaved) return;
      state.isDictating = true;
      updateMicButtonUI();
      renderLiveBubble('');
      setStatus('Escuchando… habla con naturalidad.');
    };

    rec.onresult = (event) => {
      // Ignorar resultados tardíos si la sesión ya cambió, ya se guardó o dejó de dictar
      if (sessionId !== currentSessionId || sessionSaved || !state.isDictating) return;
      if (!event || !event.results) return;

      const finalChunks = [];
      const interimChunks = [];

      for (let i = 0; i < event.results.length; ++i) {
        const res = event.results[i];
        if (!res || !res[0]) continue;
        const transcript = cleanSpeechChunk(res[0].transcript);
        if (!transcript) continue;

        if (res.isFinal) {
          finalChunks.push(transcript);
        } else {
          interimChunks.push(transcript);
        }
      }

      sessionFinalChunks = finalChunks;
      const stitchedFinal = stitchSpeechTranscripts(finalChunks);
      const stitchedInterim = stitchSpeechTranscripts(interimChunks);

      const combined = stitchedFinal && stitchedInterim
        ? stitchSpeechTranscripts([stitchedFinal, stitchedInterim])
        : (stitchedFinal || stitchedInterim);

      const deduplicated = deduplicateAdjacentWords(combined);

      // Si el navegador emite un flush vacío al detener, no borrar lo ya transcrito
      if (!deduplicated && isStopping && state.interimTranscript) {
        return;
      }

      state.interimTranscript = deduplicated;
      renderLiveBubble(deduplicated || 'Escuchando…');
    };

    rec.onerror = (event) => {
      if (sessionId !== currentSessionId || sessionSaved) return;
      const err = event ? event.error : '';
      if (err === 'no-speech') {
        setStatus('No se detectó voz. Vuelve a intentarlo cuando estés listo.');
      } else if (err === 'not-allowed') {
        setStatus('Permiso de micrófono denegado. Permite el acceso para dictar.', true);
      } else if (err === 'audio-capture') {
        setStatus('No se encontró ningún micrófono conectado en este dispositivo.', true);
      } else if (err === 'network') {
        setStatus('Error de red en el servicio de reconocimiento de voz.', true);
      } else if (err !== 'aborted') {
        setStatus(`Error de dictado (${err || 'desconocido'}).`, true);
      }
      finalizeSession(sessionId);
    };

    rec.onend = () => {
      if (sessionId !== currentSessionId) return;
      finalizeSession(sessionId);
    };

    rec.start();
  } catch (err) {
    console.warn('[Dictation] Error al iniciar reconocimiento:', err);
    setStatus('No se pudo iniciar el micrófono. Revisa los permisos.', true);
    finalizeSession(sessionId);
  }
}

export function stopDictation(targetSessionId = currentSessionId) {
  if (targetSessionId !== currentSessionId) return;
  if (!state.isDictating || sessionSaved || isStopping) return;

  isStopping = true;
  updateMicButtonUI();

  const activeRec = recognition;
  if (activeRec) {
    try {
      activeRec.stop();
    } catch (_) {
      try { activeRec.abort(); } catch (_) {}
    }
  }

  const sid = targetSessionId;
  // Respaldo de seguridad si onend no se dispara tras detener el motor de voz
  if (!sessionSaved && state.isDictating) {
    clearStopFallbackTimer();
    stopFallbackTimer = setTimeout(() => {
      stopFallbackTimer = null;
      if (sid === currentSessionId && state.isDictating && !sessionSaved) {
        finalizeSession(sid);
        if (activeRec) {
          try { activeRec.abort(); } catch (_) {}
        }
      }
    }, 800);
  }
}

export function toggleDictation() {
  if (isStopping) return;
  if (state.isDictating) {
    stopDictation();
  } else {
    startDictation();
  }
}
