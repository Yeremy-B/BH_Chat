import { state, el } from './state.js';
import { saveMessages, clearMessagesStorage, MAX_MESSAGES } from './storage.js';
import { uid, formatTime, formatDayLabel, dayKey } from './utils.js';
import { speakText, stopSpeaking, pauseSpeaking, resumeSpeaking } from './tts.js';
import { isPhrasePinned, togglePhrase } from './phrases.js';

let statusTimeout = null;
let statusToken = 0;

/**
 * Muestra un aviso en la línea de estado. Con `action` ({ label, onClick }) añade un botón
 * (p. ej. "Deshacer") y el aviso permanece unos segundos más.
 */
export function setStatus(msg, isError = false, action = null) {
  if (!el.statusLine) return;
  clearTimeout(statusTimeout);
  el.statusLine.textContent = '';
  el.statusLine.className = 'status-line' + (isError ? ' error' : '');
  if (!msg) return;

  const textSpan = document.createElement('span');
  textSpan.textContent = msg;
  el.statusLine.appendChild(textSpan);

  if (action && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'status-action';
    btn.textContent = action.label || 'Deshacer';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearTimeout(statusTimeout);
      el.statusLine.textContent = '';
      action.onClick();
    });
    el.statusLine.appendChild(btn);
  }

  const token = ++statusToken;
  if (!isError || action) {
    statusTimeout = setTimeout(() => {
      if (el.statusLine && token === statusToken) {
        el.statusLine.textContent = '';
      }
    }, action ? 7000 : 4500);
  }
}

export function scrollToBottom(smooth = true) {
  if (!el.chatThread) return;
  // Utilizar requestAnimationFrame para asegurar que el DOM esté actualizado
  requestAnimationFrame(() => {
    el.chatThread.scrollTo({
      top: el.chatThread.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    });
  });
}

export function renderLiveBubble(text) {
  if (!el.chatThread) return;

  let liveBubble = document.getElementById('liveDictBubble');
  if (!liveBubble) {
    // Si había estado vacío, ocultarlo
    if (el.emptyState) {
      el.emptyState.style.display = 'none';
    }

    liveBubble = document.createElement('div');
    liveBubble.id = 'liveDictBubble';
    liveBubble.className = 'chat-bubble chat-bubble-dict live-bubble';

    const headerRow = document.createElement('div');
    headerRow.className = 'live-bubble-indicator';
    const pulseDot = document.createElement('span');
    pulseDot.className = 'live-pulse-dot';
    const pulseLabel = document.createElement('span');
    pulseLabel.textContent = 'Escuchando en vivo…';
    headerRow.appendChild(pulseDot);
    headerRow.appendChild(pulseLabel);

    const textEl = document.createElement('div');
    textEl.className = 'bubble-text live-text';
    textEl.id = 'liveBubbleText';

    liveBubble.appendChild(headerRow);
    liveBubble.appendChild(textEl);
    el.chatThread.appendChild(liveBubble);
  }

  const liveText = document.getElementById('liveBubbleText');
  if (liveText) {
    liveText.textContent = text || '…';
  }

  scrollToBottom(true);
}

export function removeLiveBubble() {
  const liveBubble = document.getElementById('liveDictBubble');
  if (liveBubble && liveBubble.parentNode) {
    liveBubble.parentNode.removeChild(liveBubble);
  }
  if (state.messages.length === 0 && el.emptyState) {
    el.emptyState.style.display = 'flex';
  }
}

/**
 * Renderiza el hilo completo de mensajes usando textContent de forma segura.
 */
export function renderChatThread() {
  if (!el.chatThread) return;

  removeLiveBubble();
  el.chatThread.innerHTML = '';

  if (state.messages.length === 0) {
    if (el.emptyState) {
      el.emptyState.style.display = 'flex';
      el.chatThread.appendChild(el.emptyState);
    }
    return;
  }

  if (el.emptyState) {
    el.emptyState.style.display = 'none';
  }

  const fragment = document.createDocumentFragment();
  const now = Date.now();
  let lastDay = null;

  state.messages.forEach((msg) => {
    const currentDay = dayKey(msg.ts);
    if (currentDay !== lastDay) {
      const sep = document.createElement('div');
      sep.className = 'day-separator';
      sep.setAttribute('role', 'separator');
      const sepLabel = document.createElement('span');
      sepLabel.textContent = formatDayLabel(msg.ts, now);
      sep.appendChild(sepLabel);
      fragment.appendChild(sep);
      lastDay = currentDay;
    }

    if (state.editingMessageId === msg.id) {
      fragment.appendChild(renderEditingBubble(msg));
      return;
    }

    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${msg.kind === 'dict' ? 'chat-bubble-dict' : 'chat-bubble-tts'}`;
    bubble.dataset.id = msg.id;

    const isThisActive = Boolean(state.speakingMessageId && state.speakingMessageId === msg.id);
    if (isThisActive) {
      bubble.classList.add('speaking-active');
      if (state.ttsStatus === 'paused') {
        bubble.classList.add('paused');
      }
    }

    // Texto con textContent para prevención de XSS
    const textDiv = document.createElement('div');
    textDiv.className = 'bubble-text';
    textDiv.textContent = msg.text;
    bubble.appendChild(textDiv);

    // Metadata: etiqueta y hora
    const metaDiv = document.createElement('div');
    metaDiv.className = 'bubble-meta';

    const tagSpan = document.createElement('span');
    tagSpan.className = 'bubble-tag';
    tagSpan.textContent = msg.kind === 'dict' ? 'Dictado' : 'Texto a voz';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'bubble-time';
    timeSpan.textContent = formatTime(msg.ts);

    metaDiv.appendChild(tagSpan);
    metaDiv.appendChild(timeSpan);
    if (msg.edited) {
      const editedSpan = document.createElement('span');
      editedSpan.className = 'bubble-edited';
      editedSpan.textContent = '· editado';
      metaDiv.appendChild(editedSpan);
    }
    bubble.appendChild(metaDiv);

    // Acciones: Escuchar (o Pausar/Continuar), Copiar, Borrar
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'bubble-actions';

    // 1. Escuchar / Pausar / Continuar
    const listenBtn = document.createElement('button');
    listenBtn.type = 'button';
    listenBtn.className = 'bubble-action-btn btn-listen';
    const snippet = msg.text.slice(0, 30);
    if (isThisActive && state.ttsStatus === 'speaking') {
      listenBtn.textContent = '⏸ Pausar';
      listenBtn.setAttribute('aria-label', `Pausar lectura de: ${snippet}`);
    } else if (isThisActive && state.ttsStatus === 'paused') {
      listenBtn.textContent = '▶ Continuar';
      listenBtn.setAttribute('aria-label', `Continuar lectura de: ${snippet}`);
    } else {
      listenBtn.textContent = '🔊 Escuchar';
      listenBtn.setAttribute('aria-label', `Escuchar mensaje: ${snippet}`);
    }

    listenBtn.addEventListener('click', () => {
      if (state.speakingMessageId === msg.id) {
        if (state.ttsStatus === 'speaking') {
          pauseSpeaking();
        } else if (state.ttsStatus === 'paused') {
          resumeSpeaking();
        } else {
          speakText(msg.text, msg.id);
        }
      } else {
        speakText(msg.text, msg.id);
      }
    });
    actionsDiv.appendChild(listenBtn);

    // 2. Copiar
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'bubble-action-btn btn-copy';
    copyBtn.setAttribute('aria-label', 'Copiar mensaje al portapapeles');
    copyBtn.textContent = '📋 Copiar';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(msg.text);
        const originalText = copyBtn.textContent;
        copyBtn.textContent = '✓ Copiado';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.textContent = originalText;
          copyBtn.classList.remove('copied');
        }, 1800);
      } catch (err) {
        setStatus('No se pudo copiar al portapapeles.', true);
      }
    });
    actionsDiv.appendChild(copyBtn);

    // 3. Editar (útil para corregir dictados)
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'bubble-action-btn btn-edit';
    editBtn.setAttribute('aria-label', `Editar mensaje: ${snippet}`);
    editBtn.textContent = '✏️ Editar';
    editBtn.addEventListener('click', () => startEditing(msg.id));
    actionsDiv.appendChild(editBtn);

    // 4. Fijar como frase rápida
    const pinned = isPhrasePinned(msg.text);
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'bubble-action-btn btn-pin' + (pinned ? ' pinned' : '');
    pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    pinBtn.setAttribute('aria-label', pinned ? 'Quitar de frases rápidas' : 'Fijar como frase rápida');
    pinBtn.textContent = pinned ? '★ Fijada' : '☆ Fijar';
    pinBtn.addEventListener('click', () => togglePhrase(msg.text));
    actionsDiv.appendChild(pinBtn);

    // 5. Borrar
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'bubble-action-btn btn-delete';
    deleteBtn.setAttribute('aria-label', 'Borrar mensaje');
    deleteBtn.textContent = '🗑️ Borrar';
    deleteBtn.addEventListener('click', () => {
      deleteMessage(msg.id);
    });
    actionsDiv.appendChild(deleteBtn);

    bubble.appendChild(actionsDiv);
    fragment.appendChild(bubble);
  });

  el.chatThread.appendChild(fragment);
}

export function addMessage({ kind, text }) {
  const clean = (text || '').trim();
  if (!clean) return null;

  const msg = {
    id: uid(),
    kind: kind === 'dict' ? 'dict' : 'tts',
    text: clean,
    ts: Date.now()
  };

  state.messages.push(msg);
  if (state.messages.length > MAX_MESSAGES) {
    state.messages = state.messages.slice(-MAX_MESSAGES);
  }

  saveMessages(state.messages);
  renderChatThread();
  scrollToBottom(true);
  return msg;
}

function renderEditingBubble(msg) {
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble editing ${msg.kind === 'dict' ? 'chat-bubble-dict' : 'chat-bubble-tts'}`;
  bubble.dataset.id = msg.id;

  const textarea = document.createElement('textarea');
  textarea.className = 'bubble-edit-input';
  textarea.value = msg.text;
  textarea.rows = Math.min(8, Math.max(2, Math.ceil(msg.text.length / 38)));
  textarea.maxLength = 4000;
  textarea.setAttribute('aria-label', 'Editar texto del mensaje');
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveEdit(msg.id, textarea.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelEditing();
    }
  });
  bubble.appendChild(textarea);

  const hint = document.createElement('div');
  hint.className = 'bubble-edit-hint';
  hint.textContent = 'Enter guarda · Shift+Enter nueva línea · Esc cancela';
  bubble.appendChild(hint);

  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'bubble-actions';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'bubble-action-btn btn-save';
  saveBtn.textContent = '✓ Guardar';
  saveBtn.addEventListener('click', () => saveEdit(msg.id, textarea.value));

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'bubble-action-btn btn-cancel';
  cancelBtn.textContent = 'Cancelar';
  cancelBtn.addEventListener('click', cancelEditing);

  actionsDiv.appendChild(saveBtn);
  actionsDiv.appendChild(cancelBtn);
  bubble.appendChild(actionsDiv);

  requestAnimationFrame(() => {
    if (!textarea.isConnected || document.activeElement === textarea) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  });

  return bubble;
}

export function startEditing(id) {
  if (!state.messages.some((m) => m.id === id)) return;
  if (state.speakingMessageId === id) stopSpeaking();
  state.editingMessageId = id;
  renderChatThread();
}

export function cancelEditing() {
  if (!state.editingMessageId) return;
  const id = state.editingMessageId;
  state.editingMessageId = null;
  renderChatThread();
  focusMessageAction(id, '.btn-edit');
}

export function saveEdit(id, newText) {
  const clean = (newText || '').trim();
  const msg = state.messages.find((m) => m.id === id);
  state.editingMessageId = null;
  if (!msg) {
    renderChatThread();
    return;
  }
  if (!clean) {
    renderChatThread();
    deleteMessage(id);
    return;
  }
  if (clean !== msg.text) {
    msg.text = clean;
    msg.edited = true;
    saveMessages(state.messages);
    setStatus('Mensaje actualizado.');
  }
  renderChatThread();
  focusMessageAction(id, '.btn-edit');
}

function focusMessageAction(id, selector) {
  if (!el.chatThread || typeof el.chatThread.querySelector !== 'function') return;
  const bubble = el.chatThread.querySelector(`.chat-bubble[data-id="${CSS.escape(id)}"]`);
  const btn = bubble && bubble.querySelector(selector);
  if (btn) btn.focus({ preventScroll: true });
}

export function deleteMessage(id) {
  const index = state.messages.findIndex((m) => m.id === id);
  if (index === -1) return;
  if (state.speakingMessageId === id) {
    stopSpeaking();
  }
  if (state.editingMessageId === id) {
    state.editingMessageId = null;
  }
  const [removed] = state.messages.splice(index, 1);
  saveMessages(state.messages);
  renderChatThread();

  setStatus('Mensaje borrado.', false, {
    label: 'Deshacer',
    onClick: () => {
      if (state.messages.some((m) => m.id === removed.id)) return;
      // Reinsertar en su posición cronológica
      const pos = state.messages.findIndex((m) => (m.ts || 0) > (removed.ts || 0));
      if (pos === -1) state.messages.push(removed);
      else state.messages.splice(pos, 0, removed);
      if (state.messages.length > MAX_MESSAGES) {
        state.messages = state.messages.slice(-MAX_MESSAGES);
      }
      saveMessages(state.messages);
      renderChatThread();
      setStatus('Mensaje restaurado.');
    }
  });
}

export function clearConversation() {
  stopSpeaking();
  const snapshot = state.messages.slice();
  state.messages = [];
  state.editingMessageId = null;
  clearMessagesStorage();
  renderChatThread();

  if (snapshot.length === 0) {
    setStatus('La conversación ya está vacía.');
    return;
  }

  setStatus('Conversación vaciada.', false, {
    label: 'Deshacer',
    onClick: () => {
      // Combinar con lo que se haya añadido después de vaciar
      const merged = snapshot.concat(state.messages.filter((m) => !snapshot.some((s) => s.id === m.id)));
      state.messages = merged.slice(-MAX_MESSAGES);
      saveMessages(state.messages);
      renderChatThread();
      scrollToBottom(false);
      setStatus('Conversación restaurada.');
    }
  });
}
