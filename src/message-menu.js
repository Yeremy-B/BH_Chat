/**
 * Menú de un mensaje (al tocarlo) y la pantalla "Mostrar en grande".
 */
import { state, el } from './state.js';
import { kindLabel, toggleListen, deleteMessage, updateMessageText, setStatus } from './chat.js';
import { speakText, stopSpeaking } from './tts.js';
import { isPhrasePinned, togglePhrase } from './phrases.js';
import { openLayer, closeTopLayer, swapTopLayer } from './layers.js';
import { keepAwake } from './device.js';
import { formatTime } from './utils.js';

function findMessage(id) {
  return state.messages.find((m) => m.id === id) || null;
}

export function openMessageSheet(id) {
  const m = findMessage(id);
  if (!m || !el.msgSheet) return;
  state.sheetMessageId = id;
  el.msgSheetTitle.textContent = `${kindLabel(m.kind)} · ${formatTime(m.ts)}`;
  el.msgPreview.textContent = m.text;
  el.msgPreview.hidden = false;
  el.editBox.hidden = true;
  el.msgActions.hidden = false;

  const phraseLabel = el.msgActions.querySelector('[data-act="phrase"] .action-label');
  if (phraseLabel) phraseLabel.textContent = isPhrasePinned(m.text) ? 'Quitar de frases' : 'Guardar como frase';
  const speakLabel = el.msgActions.querySelector('[data-act="speak"] .action-label');
  if (speakLabel) {
    const mine = state.speakingMessageId === id;
    speakLabel.textContent = mine && state.ttsStatus === 'speaking' ? 'Pausar' : (mine && state.ttsStatus === 'paused' ? 'Continuar' : 'Escuchar');
  }

  openLayer(el.msgSheet, () => { state.sheetMessageId = null; });
  el.msgActions.querySelector('button')?.focus();
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'offscreen';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }
}

async function onMessageAction(act) {
  const m = findMessage(state.sheetMessageId);
  if (!m) {
    closeTopLayer();
    return;
  }
  switch (act) {
    case 'speak':
      closeTopLayer();
      toggleListen(m.id);
      break;
    case 'show':
      openStage(m.text, true);
      break;
    case 'copy':
      closeTopLayer();
      if (await copyText(m.text)) setStatus('Mensaje copiado.');
      else setStatus('No se pudo copiar al portapapeles.', true);
      break;
    case 'edit':
      el.msgActions.hidden = true;
      el.msgPreview.hidden = true;
      el.editBox.hidden = false;
      el.editInput.value = m.text;
      el.editInput.focus();
      el.editInput.setSelectionRange(m.text.length, m.text.length);
      break;
    case 'phrase':
      closeTopLayer();
      togglePhrase(m.text);
      break;
    case 'delete':
      closeTopLayer();
      deleteMessage(m.id);
      break;
    default:
      break;
  }
}

function saveEdit() {
  const id = state.sheetMessageId;
  if (!findMessage(id)) {
    closeTopLayer();
    return;
  }
  if (updateMessageText(id, el.editInput.value)) closeTopLayer();
}

// ---------- Mostrar en grande ----------

export function fitStageText() {
  const box = el.stageBody;
  const p = el.stageText;
  if (!box || !p) return;
  let size = Math.min(160, Math.max(28, Math.round(1100 / Math.sqrt(Math.max(4, state.stageText.length)))));
  p.style.fontSize = `${size}px`;
  let guard = 40;
  while (guard-- > 0 && size > 18 && (p.scrollHeight > box.clientHeight || p.scrollWidth > box.clientWidth)) {
    size = Math.floor(size * 0.9);
    p.style.fontSize = `${size}px`;
  }
}

export function openStage(text, fromSheet = false) {
  if (!el.stage) return;
  state.stageText = text;
  el.stageText.textContent = text;
  el.stage.classList.remove('flipped');
  const onClose = () => {
    keepAwake(false);
    if (state.speakingMessageId === 'stage') stopSpeaking();
  };
  if (fromSheet) swapTopLayer(el.stage, onClose);
  else openLayer(el.stage, onClose);
  keepAwake(true);
  requestAnimationFrame(fitStageText);
  el.stageCloseBtn?.focus();
}

export function setupMessageMenu() {
  if (el.chatThread) {
    el.chatThread.addEventListener('click', (e) => {
      const bubble = e.target.closest('.chat-bubble');
      if (!bubble || bubble.classList.contains('live-bubble') || !bubble.dataset.id) return;
      const id = bubble.dataset.id;
      if (e.target.closest('.btn-listen')) {
        toggleListen(id);
        return;
      }
      if (e.target.closest('.btn-more')) {
        openMessageSheet(id);
        return;
      }
      if (e.target.closest('.bubble-text')) {
        // Si se está seleccionando texto para copiar a mano, no abrir el menú
        const sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
        if (sel && String(sel).trim() && bubble.contains(sel.anchorNode)) return;
        openMessageSheet(id);
      }
    });
    el.chatThread.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('bubble-text')) {
        e.preventDefault();
        const bubble = e.target.closest('.chat-bubble');
        if (bubble && bubble.dataset.id) openMessageSheet(bubble.dataset.id);
      }
    });
  }

  el.msgActions?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) onMessageAction(b.dataset.act);
  });
  el.editSaveBtn?.addEventListener('click', saveEdit);
  el.editCancelBtn?.addEventListener('click', () => closeTopLayer());
  el.editInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      saveEdit();
    }
  });

  // Tocar fuera de la hoja la cierra
  el.msgSheet?.addEventListener('click', (e) => {
    if (e.target === el.msgSheet) closeTopLayer();
  });

  el.stageCloseBtn?.addEventListener('click', () => closeTopLayer());
  el.stageFlipBtn?.addEventListener('click', () => el.stage.classList.toggle('flipped'));
  el.stageBody?.addEventListener('click', () => el.stage.classList.toggle('flipped'));
  el.stageSpeakBtn?.addEventListener('click', () => {
    if (state.speakingMessageId === 'stage') stopSpeaking();
    else speakText(state.stageText, 'stage');
  });
  window.addEventListener('resize', () => {
    if (el.stage && !el.stage.hidden) fitStageText();
  });
}
