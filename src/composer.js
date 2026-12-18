/**
 * Botón principal del compositor: un solo botón que cambia según la situación.
 * - Micrófono: el cuadro de texto está vacío → dictar.
 * - Parlante: hay texto escrito → decirlo en voz alta.
 * - Detener: se está dictando → terminar el dictado.
 */
import { state, el } from './state.js';

export function computeMainMode({ isDictating, text }) {
  if (isDictating) return 'stop';
  if ((text || '').trim()) return 'speak';
  return 'mic';
}

export const MAIN_LABELS = {
  stop: 'Terminar dictado',
  speak: 'Decir en voz alta',
  mic: 'Dictar'
};

export function currentMainMode() {
  return computeMainMode({
    isDictating: state.isDictating,
    text: el.composerTextarea ? el.composerTextarea.value : ''
  });
}

export function updateMainButton() {
  const btn = el.mainBtn;
  if (!btn || !btn.dataset) return;
  const mode = currentMainMode();
  btn.dataset.mode = mode;
  btn.setAttribute('aria-label', MAIN_LABELS[mode]);
  btn.setAttribute('title', MAIN_LABELS[mode]);
  if (mode === 'stop') btn.classList.add('recording');
  else btn.classList.remove('recording');
}
