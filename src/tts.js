import { state, el } from './state.js';

let keepAliveTimer = null;
let currentUtteranceId = 0;

export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export function getCurrentUtteranceId() {
  return currentUtteranceId;
}

export function splitTextForSpeech(text, maxChunkLen = 200) {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];

  // Solo corta en signos (. ? ! ; :) si van seguidos de espacio, salto de línea o fin de texto,
  // o en saltos de línea, para no romper números ("3.500.000", "10:30", "1,5") ni URLs ("www.duoc.cl").
  const sentenceDelim = /([.?!;:]+)(?=\s|$)|\n+/g;
  const parts = clean.split(sentenceDelim);
  const rawSentences = [];

  for (let i = 0; i < parts.length; i += 2) {
    const textPart = parts[i] || '';
    const delimPart = parts[i + 1] || '';
    const full = (textPart + delimPart).trim();
    if (full) rawSentences.push(full);
  }

  const chunks = [];
  let current = '';

  for (const sentence of rawSentences) {
    if (sentence.length > maxChunkLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const words = sentence.split(/\s+/).filter(Boolean);
      let wordChunk = '';
      for (const w of words) {
        if (w.length > maxChunkLen) {
          if (wordChunk) {
            chunks.push(wordChunk.trim());
            wordChunk = '';
          }
          chunks.push(w);
        } else if ((wordChunk ? wordChunk + ' ' + w : w).length <= maxChunkLen) {
          wordChunk = (wordChunk ? wordChunk + ' ' : '') + w;
        } else {
          if (wordChunk) chunks.push(wordChunk.trim());
          wordChunk = w;
        }
      }
      if (wordChunk) {
        current = wordChunk;
      }
    } else if ((current ? current + ' ' + sentence : sentence).length <= maxChunkLen) {
      current = (current ? current + ' ' : '') + sentence;
    } else {
      if (current) chunks.push(current.trim());
      current = sentence;
    }
  }

  if (current && current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.length > 0 ? chunks : [clean];
}

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    if (state.ttsStatus === 'paused') return;
    if ('speechSynthesis' in window && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      window.speechSynthesis.resume();
    }
  }, 9000);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

export function isSpanishVoice(v) {
  if (!v) return false;
  const lang = (v.lang || '').toLowerCase().replace(/_/g, '-');
  const name = (v.name || '').toLowerCase();
  return lang.startsWith('es') || lang.startsWith('spa') || name.includes('spanish') || name.includes('español');
}

export function getVoiceDisplayName(v) {
  const name = v.name || 'Voz';
  const lang = (v.lang || '').replace(/_/g, '-');
  let flag = '🎙️';
  if (lang.startsWith('es-ES')) flag = '🇪🇸';
  else if (lang.startsWith('es-MX')) flag = '🇲🇽';
  else if (lang.startsWith('es-US')) flag = '🇺🇸';
  else if (lang.startsWith('es-CL')) flag = '🇨🇱';
  else if (lang.startsWith('es-AR')) flag = '🇦🇷';
  else if (lang.startsWith('es-CO')) flag = '🇨🇴';
  else if (lang.startsWith('es')) flag = '🌎';

  return `${flag} ${name} (${lang || 'es'})`;
}

export function populateVoices() {
  if (!('speechSynthesis' in window)) {
    if (el.voiceSelect) {
      el.voiceSelect.innerHTML = '<option value="auto">Síntesis no disponible</option>';
      el.voiceSelect.disabled = true;
    }
    if (el.testVoiceBtn) el.testVoiceBtn.disabled = true;
    return;
  }

  const allVoices = window.speechSynthesis.getVoices() || [];
  state.voices = allVoices;

  if (!el.voiceSelect) return;

  const spanishVoices = allVoices.filter(isSpanishVoice);
  el.voiceSelect.innerHTML = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = 'Automática (Recomendada)';
  el.voiceSelect.appendChild(autoOpt);

  if (spanishVoices.length > 0) {
    const esGroup = document.createElement('optgroup');
    esGroup.label = 'Voces en Español disponibles';
    spanishVoices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = getVoiceDisplayName(v);
      esGroup.appendChild(opt);
    });
    el.voiceSelect.appendChild(esGroup);
  } else if (allVoices.length > 0) {
    const otherGroup = document.createElement('optgroup');
    otherGroup.label = 'Otras voces del dispositivo';
    allVoices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang || 'idioma'})`;
      otherGroup.appendChild(opt);
    });
    el.voiceSelect.appendChild(otherGroup);
  }

  // Restaurar valor guardado si existe en las opciones
  const savedVoice = state.settings.voice;
  if (savedVoice && Array.from(el.voiceSelect.options).some(o => o.value === savedVoice)) {
    el.voiceSelect.value = savedVoice;
  } else {
    el.voiceSelect.value = 'auto';
  }
}

let activeSession = null;

export function getActiveSession() {
  return activeSession;
}

export function updatePlaybackUI() {
  if (el.stageSpeakBtn && el.stageSpeakBtn.classList) {
    const stageOn = state.speakingMessageId === 'stage' && state.ttsStatus !== 'idle';
    if (stageOn) el.stageSpeakBtn.classList.add('active');
    else el.stageSpeakBtn.classList.remove('active');
  }
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const bubbles = document.querySelectorAll('.chat-bubble');
  bubbles.forEach((b) => {
    const isThisBubbleActive = Boolean(state.speakingMessageId && b.dataset && b.dataset.id === state.speakingMessageId);
    const listenBtn = typeof b.querySelector === 'function' ? b.querySelector('.btn-listen') : null;

    if (isThisBubbleActive) {
      b.classList.add('speaking-active');
      if (state.ttsStatus === 'paused') {
        b.classList.add('paused');
      } else {
        b.classList.remove('paused');
      }

      if (listenBtn) {
        const textEl = typeof b.querySelector === 'function' ? b.querySelector('.bubble-text') : null;
        const snippet = (textEl && textEl.textContent ? textEl.textContent : '').slice(0, 30);
        if (state.ttsStatus === 'speaking') {
          listenBtn.textContent = '⏸ Pausar';
          if (typeof listenBtn.setAttribute === 'function') {
            listenBtn.setAttribute('aria-label', `Pausar lectura de: ${snippet}`);
          }
        } else if (state.ttsStatus === 'paused') {
          listenBtn.textContent = '▶ Continuar';
          if (typeof listenBtn.setAttribute === 'function') {
            listenBtn.setAttribute('aria-label', `Continuar lectura de: ${snippet}`);
          }
        } else {
          listenBtn.textContent = '🔊 Escuchar';
          if (typeof listenBtn.setAttribute === 'function') {
            listenBtn.setAttribute('aria-label', `Escuchar mensaje: ${snippet}`);
          }
        }
      }
    } else {
      b.classList.remove('speaking-active');
      b.classList.remove('paused');
      if (listenBtn) {
        const textEl = typeof b.querySelector === 'function' ? b.querySelector('.bubble-text') : null;
        const snippet = (textEl && textEl.textContent ? textEl.textContent : '').slice(0, 30);
        listenBtn.textContent = '🔊 Escuchar';
        if (typeof listenBtn.setAttribute === 'function') {
          listenBtn.setAttribute('aria-label', `Escuchar mensaje: ${snippet}`);
        }
      }
    }
  });
}

export const updateBubbleHighlight = updatePlaybackUI;

export function stopSpeaking() {
  currentUtteranceId++;
  stopKeepAlive();
  if (activeSession) {
    activeSession.isPausingMobile = false;
    activeSession = null;
  }
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (_) {}
  }
  state.speakingMessageId = null;
  state.ttsStatus = 'idle';
  updatePlaybackUI();
}

export function pauseSpeaking() {
  if (state.ttsStatus !== 'speaking' || !activeSession) return;

  stopKeepAlive();
  state.ttsStatus = 'paused';

  if (activeSession.isMobile) {
    activeSession.isPausingMobile = true;
    activeSession.pausedChunkIndex = activeSession.playingChunkIndex;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  } else {
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.pause();
      } catch (_) {}
    }
  }

  updatePlaybackUI();
}

export function resumeSpeaking() {
  if (state.ttsStatus !== 'paused' || !activeSession) return;

  state.ttsStatus = 'speaking';

  if (activeSession.isMobile) {
    activeSession.isPausingMobile = false;
    activeSession.chunkIndex = activeSession.pausedChunkIndex;
    if (typeof activeSession.speakNextChunk === 'function') {
      activeSession.speakNextChunk();
    }
  } else {
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
      } catch (_) {}
    }
    startKeepAlive();
  }

  updatePlaybackUI();
}

export function speakText(text, messageId = null) {
  if (!('speechSynthesis' in window)) return;
  const clean = (text || '').trim();
  if (!clean) return;

  // Llama a cancel() y detiene cualquier lectura o pausa anterior
  stopSpeaking();

  currentUtteranceId++;
  const utteranceId = currentUtteranceId;

  const allVoices = state.voices.length > 0 ? state.voices : (window.speechSynthesis.getVoices() || []);
  const chosenName = state.settings.voice;

  let selectedVoice = null;
  if (chosenName && chosenName !== 'auto') {
    selectedVoice = allVoices.find(v => v.name === chosenName);
  }

  // Si es "auto" o la seleccionada no se encontró, buscar la mejor según el idioma
  if (!selectedVoice) {
    const prefLang = (state.settings.dictationLang || 'es-CL').toLowerCase();
    selectedVoice = allVoices.find(v => (v.lang || '').toLowerCase().replace(/_/g, '-') === prefLang);
    if (!selectedVoice) {
      selectedVoice = allVoices.find(isSpanishVoice);
    }
    if (!selectedVoice && allVoices.length > 0) {
      selectedVoice = allVoices[0];
    }
  }

  state.speakingMessageId = messageId;
  state.ttsStatus = 'speaking';
  updatePlaybackUI();

  const isMobile = isMobileDevice();
  const chunks = isMobile ? splitTextForSpeech(clean, 200) : [clean];

  activeSession = {
    utteranceId,
    messageId,
    isMobile,
    chunks,
    chunkIndex: 0,
    playingChunkIndex: 0,
    pausedChunkIndex: 0,
    selectedVoice,
    rate: Number(state.settings.rate) || 1.0,
    pitch: Number(state.settings.pitch) || 1.0,
    lang: selectedVoice?.lang || state.settings.dictationLang || 'es-ES',
    isPausingMobile: false
  };

  function speakNextChunk() {
    if (!activeSession || activeSession.utteranceId !== currentUtteranceId) return;

    if (activeSession.chunkIndex >= activeSession.chunks.length) {
      stopKeepAlive();
      if (state.speakingMessageId === messageId) {
        state.speakingMessageId = null;
        state.ttsStatus = 'idle';
      }
      activeSession = null;
      updatePlaybackUI();
      return;
    }

    const currentIdx = activeSession.chunkIndex;
    activeSession.playingChunkIndex = currentIdx;
    const currentChunk = activeSession.chunks[activeSession.chunkIndex++];
    const utter = new SpeechSynthesisUtterance(currentChunk);

    if (activeSession.selectedVoice) {
      utter.voice = activeSession.selectedVoice;
      utter.lang = activeSession.selectedVoice.lang || 'es-ES';
    } else {
      utter.lang = activeSession.lang;
    }

    utter.rate = activeSession.rate;
    utter.pitch = activeSession.pitch;

    utter.onstart = () => {
      if (!activeSession || activeSession.utteranceId !== currentUtteranceId) return;
      if (!isMobile) {
        startKeepAlive();
      }
      updatePlaybackUI();
    };

    utter.onend = () => {
      if (!activeSession || activeSession.utteranceId !== currentUtteranceId) return;
      if (activeSession.isPausingMobile) {
        return;
      }
      speakNextChunk();
    };

    utter.onerror = () => {
      if (!activeSession || activeSession.utteranceId !== currentUtteranceId) return;
      if (activeSession.isPausingMobile) {
        return;
      }
      stopKeepAlive();
      if (state.speakingMessageId === messageId) {
        state.speakingMessageId = null;
        state.ttsStatus = 'idle';
      }
      activeSession = null;
      updatePlaybackUI();
    };

    try {
      window.speechSynthesis.speak(utter);
    } catch (err) {
      console.warn('[TTS] Error al reproducir audio:', err);
      if (activeSession && activeSession.utteranceId === currentUtteranceId) {
        stopKeepAlive();
        state.speakingMessageId = null;
        state.ttsStatus = 'idle';
        activeSession = null;
        updatePlaybackUI();
      }
    }
  }

  activeSession.speakNextChunk = speakNextChunk;
  speakNextChunk();
}

export function setupTTS() {
  if (!('speechSynthesis' in window)) {
    if (el.testVoiceBtn) el.testVoiceBtn.disabled = true;
    return;
  }

  populateVoices();
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = () => {
      populateVoices();
    };
  }

  // Reintento diferido para móviles (Android/iOS cargan voces asíncronamente)
  setTimeout(populateVoices, 300);
  setTimeout(populateVoices, 1000);
}
