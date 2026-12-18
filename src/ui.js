import { state, el } from './state.js';
import { saveSettings } from './storage.js';
import { addMessage, clearConversation, setStatus, renderChatThread, scrollToBottom } from './chat.js';
import { conversationToText } from './utils.js';
import { speakText, stopSpeaking, populateVoices } from './tts.js';
import { toggleDictation, startDictation, stopDictation, isSpeechRecognitionSupported } from './dictation.js';
import { updateMainButton, currentMainMode } from './composer.js';
import { openLayer, closeTopLayer, hasOpenLayer, isLayerOpen } from './layers.js';
import { getThemePreference, setThemePreference, applyTextSize } from './theme.js';

export const APP_VERSION = '3.6.0';

export function autoResizeTextarea() {
  if (!el.composerTextarea) return;
  el.composerTextarea.style.height = 'auto';
  const newHeight = Math.min(el.composerTextarea.scrollHeight, 140);
  el.composerTextarea.style.height = `${newHeight}px`;
}

export function resetComposerTextarea() {
  if (!el.composerTextarea) return;
  el.composerTextarea.value = '';
  el.composerTextarea.style.height = 'auto';
  updateMainButton();
}

export function handleSendTts() {
  if (!el.composerTextarea) return;
  const rawText = el.composerTextarea.value || '';
  const text = rawText.trim();
  if (!text) {
    el.composerTextarea.focus();
    return;
  }
  // Leer en voz alta corta un dictado en curso
  if (state.isDictating) stopDictation();

  // 1. Agregar mensaje tipo 'tts'
  const msg = addMessage({ kind: 'tts', text });

  // 2. Limpiar campo y restablecer tamaño
  resetComposerTextarea();

  // 3. Reproducir inmediatamente en voz alta
  if (!msg) return;
  if (!('speechSynthesis' in window)) {
    setStatus('Este navegador no puede leer en voz alta, pero el mensaje quedó guardado.', true);
    return;
  }
  speakText(msg.text, msg.id);
}

/** Botón principal: dicta, dice en voz alta o termina el dictado según el momento. */
export function handleMainButton() {
  const mode = currentMainMode();
  if (mode === 'stop') {
    stopDictation();
  } else if (mode === 'speak') {
    handleSendTts();
  } else if (!isSpeechRecognitionSupported()) {
    setStatus('El dictado no está disponible aquí. Escribe y toca el parlante para escucharlo.', true);
    el.composerTextarea?.focus();
  } else {
    startDictation();
  }
  updateMainButton();
}

/**
 * Exporta la conversación como texto: usa el menú nativo de compartir si existe
 * (móviles) y, si no, descarga un archivo .txt.
 */
export async function exportConversation() {
  const text = conversationToText(state.messages);
  if (!text) {
    setStatus('No hay mensajes para exportar.');
    return;
  }

  const date = new Date();
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const filename = `bh-chat-${stamp}.txt`;

  const isTouch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (isTouch && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Conversación BH Chat', text });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      // Si falla el menú de compartir, continuar con la descarga
    }
  }

  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Conversación exportada (${filename}).`);
  } catch (err) {
    setStatus('No se pudo exportar la conversación.', true);
  }
}

// ---------- Menú lateral de ajustes ----------

export function openSettingsPanel() {
  if (!el.settingsPanel || isLayerOpen(el.settingsPanel)) return;
  populateVoices();
  syncSettingsUI();
  openLayer(el.settingsPanel, () => {
    el.settingsBtn?.setAttribute('aria-expanded', 'false');
  });
  el.settingsBtn?.setAttribute('aria-expanded', 'true');
  el.settingsCloseBtn?.focus();
}

export function closeSettingsPanel() {
  if (el.settingsPanel && isLayerOpen(el.settingsPanel)) closeTopLayer();
}

export function toggleSettingsPanel() {
  if (el.settingsPanel && isLayerOpen(el.settingsPanel)) closeSettingsPanel();
  else openSettingsPanel();
}

function updateSetting(key, value) {
  state.settings = { ...state.settings, [key]: value };
  saveSettings(state.settings);
  if (key === 'textSize') applyTextSize(value);
  syncSettingsUI();
}

// ---------- Búsqueda ----------

export function openSearch() {
  if (!el.searchBar) return;
  el.searchBar.hidden = false;
  el.searchBtn?.setAttribute('aria-expanded', 'true');
  el.searchInput?.focus();
}

export function closeSearch() {
  if (!el.searchBar) return;
  el.searchBar.hidden = true;
  el.searchBtn?.setAttribute('aria-expanded', 'false');
  state.query = '';
  if (el.searchInput) el.searchInput.value = '';
  renderChatThread();
  scrollToBottom(false);
}

// ---------- Eventos ----------

export function setupUIEvents() {
  // Evitar que el formulario recargue la página (antes era un onsubmit en línea, que la CSP bloquea)
  el.composerForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleMainButton();
  });

  if (el.composerTextarea) {
    el.composerTextarea.addEventListener('input', () => {
      autoResizeTextarea();
      updateMainButton();
    });

    // Enter dice el texto en voz alta, Shift+Enter añade salto de línea
    el.composerTextarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        handleSendTts();
      }
    });
  }

  // El botón principal es type="submit": su toque llega por el evento submit del formulario

  // Atajo: Ctrl/Cmd + Shift + M inicia o detiene el dictado
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'M' || e.key === 'm')) {
      e.preventDefault();
      toggleDictation();
    }
  });

  // Escape: cierra la capa de arriba; si no hay, detiene la lectura, el dictado o la búsqueda
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (hasOpenLayer()) {
      closeTopLayer();
    } else if (state.ttsStatus !== 'idle') {
      stopSpeaking();
    } else if (state.isDictating) {
      stopDictation();
    } else if (el.searchBar && !el.searchBar.hidden) {
      closeSearch();
    }
  });

  // Búsqueda
  el.searchBtn?.addEventListener('click', () => (el.searchBar.hidden ? openSearch() : closeSearch()));
  el.searchCloseBtn?.addEventListener('click', closeSearch);
  el.searchInput?.addEventListener('input', () => {
    state.query = el.searchInput.value;
    renderChatThread();
  });

  // Menú lateral de ajustes
  el.settingsBtn?.addEventListener('click', toggleSettingsPanel);
  el.settingsCloseBtn?.addEventListener('click', closeSettingsPanel);
  el.settingsPanel?.addEventListener('click', (e) => {
    if (e.target === el.settingsPanel) closeSettingsPanel();
  });

  document.querySelectorAll('.segmented').forEach((group) => {
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      if (group.dataset.setting === 'theme') {
        setThemePreference(b.dataset.value);
        syncSettingsUI();
      } else {
        updateSetting(group.dataset.setting, b.dataset.value);
      }
    });
  });

  el.vibrateInput?.addEventListener('change', () => updateSetting('vibrate', el.vibrateInput.checked));
  el.rateInput?.addEventListener('input', () => updateSetting('rate', Number(el.rateInput.value)));
  el.pitchInput?.addEventListener('input', () => updateSetting('pitch', Number(el.pitchInput.value)));
  el.voiceSelect?.addEventListener('change', () => updateSetting('voice', el.voiceSelect.value));
  el.dictationLangSelect?.addEventListener('change', () => updateSetting('dictationLang', el.dictationLangSelect.value));
  el.testVoiceBtn?.addEventListener('click', () => {
    const english = (state.settings.dictationLang || '').startsWith('en');
    speakText(english ? 'Hi! This is how my voice sounds.' : 'Hola, así suena mi voz en BH Chat.', 'test');
  });

  // Exportar como texto y vaciar conversación (ahora dentro del menú lateral)
  el.exportBtn?.addEventListener('click', exportConversation);
  el.clearChatBtn?.addEventListener('click', () => {
    stopDictation();
    stopSpeaking();
    closeSettingsPanel();
    clearConversation();
  });
}

export function syncSettingsUI() {
  const s = state.settings;
  const values = { theme: getThemePreference(), textSize: s.textSize || 'm' };
  document.querySelectorAll('.segmented').forEach((group) => {
    const current = values[group.dataset.setting];
    group.querySelectorAll('button[data-value]').forEach((b) => {
      const on = b.dataset.value === current;
      b.setAttribute('aria-checked', String(on));
      b.classList.toggle('on', on);
    });
  });
  if (el.vibrateInput) el.vibrateInput.checked = Boolean(s.vibrate);
  if (el.rateInput) el.rateInput.value = String(s.rate || 1);
  if (el.rateOut) el.rateOut.textContent = `${Number(s.rate || 1).toFixed(1)}×`;
  if (el.pitchInput) el.pitchInput.value = String(s.pitch || 1);
  if (el.pitchOut) el.pitchOut.textContent = Number(s.pitch || 1).toFixed(1);
  if (el.dictationLangSelect) el.dictationLangSelect.value = s.dictationLang || 'es-CL';
  if (el.voiceSelect && el.voiceSelect.options.length) {
    el.voiceSelect.value = [...el.voiceSelect.options].some((o) => o.value === s.voice) ? s.voice : 'auto';
  }
  if (el.appVersion) el.appVersion.textContent = `v${APP_VERSION}`;
}
