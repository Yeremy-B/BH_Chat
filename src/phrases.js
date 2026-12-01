import { state, el } from './state.js';
import { loadPhrases, savePhrases, sanitizePhrases, MAX_PHRASES } from './storage.js';
import { addMessage, setStatus, renderChatThread } from './chat.js';
import { speakText } from './tts.js';

function phraseKey(text) {
  return (text || '').trim().replace(/[ \t]+/g, ' ').toLowerCase();
}

export function isPhrasePinned(text) {
  const key = phraseKey(text);
  return state.phrases.some((p) => phraseKey(p) === key);
}

/**
 * Fija o desfija un texto como frase rápida. Devuelve true si quedó fijada.
 */
export function togglePhrase(text) {
  const clean = (text || '').trim();
  if (!clean) return false;

  if (isPhrasePinned(clean)) {
    const key = phraseKey(clean);
    state.phrases = state.phrases.filter((p) => phraseKey(p) !== key);
    savePhrases(state.phrases);
    renderPhrases();
    renderChatThread();
    setStatus('Frase quitada de las frases rápidas.');
    return false;
  }

  if (state.phrases.length >= MAX_PHRASES) {
    setStatus(`Máximo ${MAX_PHRASES} frases rápidas. Quita alguna para añadir otra.`, true);
    return false;
  }

  state.phrases = sanitizePhrases([...state.phrases, clean]);
  savePhrases(state.phrases);
  renderPhrases();
  renderChatThread();
  setStatus('Frase fijada: tócala abajo para decirla al instante.');
  return true;
}

export function removePhrase(index) {
  const removed = state.phrases[index];
  if (removed === undefined) return;
  state.phrases = state.phrases.filter((_, i) => i !== index);
  savePhrases(state.phrases);
  renderPhrases();
  renderChatThread();
  setStatus('Frase rápida quitada.', false, {
    label: 'Deshacer',
    onClick: () => {
      const restored = [...state.phrases];
      restored.splice(Math.min(index, restored.length), 0, removed);
      state.phrases = sanitizePhrases(restored);
      savePhrases(state.phrases);
      renderPhrases();
      renderChatThread();
      setStatus('Frase restaurada.');
    }
  });
}

export function sayPhrase(text) {
  const msg = addMessage({ kind: 'tts', text });
  if (msg) speakText(msg.text, msg.id);
}

export function renderPhrases() {
  if (!el.quickPhrases) return;
  el.quickPhrases.innerHTML = '';

  if (state.phrases.length === 0) {
    el.quickPhrases.hidden = true;
    return;
  }
  el.quickPhrases.hidden = false;

  const fragment = document.createDocumentFragment();
  state.phrases.forEach((phrase, index) => {
    const chip = document.createElement('div');
    chip.className = 'phrase-chip';
    chip.setAttribute('role', 'listitem');

    const sayBtn = document.createElement('button');
    sayBtn.type = 'button';
    sayBtn.className = 'phrase-say';
    sayBtn.textContent = phrase;
    sayBtn.title = phrase;
    sayBtn.setAttribute('aria-label', `Decir en voz alta: ${phrase.slice(0, 60)}`);
    sayBtn.addEventListener('click', () => sayPhrase(phrase));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'phrase-remove';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Quitar frase rápida: ${phrase.slice(0, 60)}`);
    removeBtn.addEventListener('click', () => removePhrase(index));

    chip.appendChild(sayBtn);
    chip.appendChild(removeBtn);
    fragment.appendChild(chip);
  });
  el.quickPhrases.appendChild(fragment);
}

export function setupPhrases() {
  state.phrases = loadPhrases();
  renderPhrases();
}
