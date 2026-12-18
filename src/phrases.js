import { state, el } from './state.js';
import { loadPhrases, savePhrases, sanitizePhrases, MAX_PHRASES } from './storage.js';
import { addMessage, setStatus } from './chat.js';
import { speakText } from './tts.js';
import { updateMainButton } from './composer.js';

function phraseKey(text) {
  return (text || '').trim().replace(/[ \t]+/g, ' ').toLowerCase();
}

export function isPhrasePinned(text) {
  const key = phraseKey(text);
  return state.phrases.some((p) => phraseKey(p) === key);
}

function setPhrases(next) {
  state.phrases = sanitizePhrases(next);
  savePhrases(state.phrases);
  if (!state.phrases.length) state.editingPhrases = false;
  renderPhrases();
}

/** Guarda un texto como frase rápida. Devuelve true si quedó guardada. */
export function addPhrase(text) {
  const clean = (text || '').trim();
  if (!clean) return false;
  if (isPhrasePinned(clean)) {
    setStatus('Esa frase ya está guardada.');
    return false;
  }
  if (state.phrases.length >= MAX_PHRASES) {
    setStatus(`Máximo ${MAX_PHRASES} frases rápidas. Quita alguna para guardar otra.`, true);
    return false;
  }
  setPhrases([...state.phrases, clean]);
  setStatus('Frase guardada: tócala abajo para decirla al instante.');
  return true;
}

/**
 * Guarda o quita un texto de las frases rápidas. Devuelve true si quedó guardada.
 */
export function togglePhrase(text) {
  const clean = (text || '').trim();
  if (!clean) return false;
  if (isPhrasePinned(clean)) {
    const key = phraseKey(clean);
    removePhrase(state.phrases.findIndex((p) => phraseKey(p) === key));
    return false;
  }
  return addPhrase(clean);
}

export function removePhrase(index) {
  const before = state.phrases.slice();
  const removed = before[index];
  if (removed === undefined) return;
  setPhrases(before.filter((_, i) => i !== index));
  const short = removed.length > 24 ? `${removed.slice(0, 24)}…` : removed;
  setStatus(`Quitaste "${short}".`, false, {
    label: 'Deshacer',
    onClick: () => {
      setPhrases(before);
      setStatus('Frase restaurada.');
    }
  });
}

/** Guarda como frase lo que está escrito en el cuadro de texto. */
export function addPhraseFromComposer() {
  const input = el.composerTextarea;
  const text = input ? input.value.trim() : '';
  if (!text) {
    setStatus('Escribe la frase abajo y toca + para guardarla.');
    input?.focus();
    return;
  }
  if (addPhrase(text)) {
    input.value = '';
    input.style.height = 'auto';
    updateMainButton();
  }
}

export function sayPhrase(text) {
  const msg = addMessage({ kind: 'tts', text });
  if (msg) speakText(msg.text, msg.id);
}

function toolChip(label, ariaLabel, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'phrase-tool';
  btn.textContent = label;
  btn.setAttribute('aria-label', ariaLabel);
  btn.title = ariaLabel;
  btn.addEventListener('click', onClick);
  return btn;
}

export function renderPhrases() {
  if (!el.quickPhrases) return;
  el.quickPhrases.innerHTML = '';
  el.quickPhrases.hidden = false;
  el.quickPhrases.classList.toggle('editing', state.editingPhrases);

  const fragment = document.createDocumentFragment();
  state.phrases.forEach((phrase, index) => {
    const chip = document.createElement('div');
    chip.className = 'phrase-chip' + (state.editingPhrases ? ' removable' : '');
    chip.setAttribute('role', 'listitem');

    const sayBtn = document.createElement('button');
    sayBtn.type = 'button';
    sayBtn.className = 'phrase-say';
    sayBtn.textContent = phrase;
    sayBtn.title = phrase;

    if (state.editingPhrases) {
      sayBtn.setAttribute('aria-label', `Quitar la frase: ${phrase.slice(0, 60)}`);
      sayBtn.addEventListener('click', () => removePhrase(index));
      const x = document.createElement('span');
      x.className = 'phrase-remove';
      x.setAttribute('aria-hidden', 'true');
      x.textContent = '×';
      chip.appendChild(sayBtn);
      chip.appendChild(x);
      chip.addEventListener('click', (e) => {
        if (e.target === x) removePhrase(index);
      });
    } else {
      sayBtn.setAttribute('aria-label', `Decir en voz alta: ${phrase.slice(0, 60)}`);
      sayBtn.addEventListener('click', () => sayPhrase(phrase));
      chip.appendChild(sayBtn);
    }
    fragment.appendChild(chip);
  });

  if (!state.editingPhrases) {
    const add = toolChip(state.phrases.length ? '+' : '+ Guardar frase', 'Guardar lo escrito como frase rápida', addPhraseFromComposer);
    add.setAttribute('role', 'listitem');
    fragment.appendChild(add);
  }

  if (state.phrases.length) {
    const edit = toolChip(
      state.editingPhrases ? 'Listo' : '✎',
      state.editingPhrases ? 'Terminar de editar frases' : 'Editar frases rápidas',
      () => {
        state.editingPhrases = !state.editingPhrases;
        renderPhrases();
      }
    );
    edit.setAttribute('role', 'listitem');
    fragment.appendChild(edit);
  }

  el.quickPhrases.appendChild(fragment);
}

export function setupPhrases() {
  state.phrases = loadPhrases();
  renderPhrases();
}
