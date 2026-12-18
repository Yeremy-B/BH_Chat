import { state, el } from './state.js';
import { saveMessages, clearMessagesStorage, MAX_MESSAGES } from './storage.js';
import { uid, formatTime, formatDayLabel, dayKey, findMatches } from './utils.js';
import { speakText, stopSpeaking, pauseSpeaking, resumeSpeaking } from './tts.js';

let statusTimeout = null;
let statusToken = 0;

/**
 * Muestra un aviso en la línea de estado. Con `action` ({ label, onClick }) añade un botón
 * (p. ej. "Deshacer") y el aviso permanece unos segundos más.
 */
export function setStatus(msg, isError = false, action = null) {
  // Copia del aviso dentro del menú lateral, para verlo sin cerrarlo (p. ej. al respaldar)
  if (el.panelStatus) {
    el.panelStatus.textContent = msg || '';
    el.panelStatus.classList.toggle('error', Boolean(isError));
  }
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

function appendHighlighted(node, text, query) {
  const ranges = query ? findMatches(text, query) : [];
  if (!ranges.length) {
    node.textContent = text;
    return;
  }
  let pos = 0;
  for (const [a, b] of ranges) {
    if (a > pos) node.appendChild(document.createTextNode(text.slice(pos, a)));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(a, b);
    node.appendChild(mark);
    pos = b;
  }
  if (pos < text.length) node.appendChild(document.createTextNode(text.slice(pos)));
}

export function kindLabel(kind) {
  return kind === 'dict' ? 'Dictado' : 'Texto a voz';
}

/** Mensajes que se ven ahora: todos, o solo los que coinciden con la búsqueda. */
export function visibleMessages() {
  const q = (state.query || '').trim();
  if (!q) return state.messages;
  return state.messages.filter((m) => findMatches(m.text, q).length > 0);
}

function renderSearchInfo(count) {
  const searching = Boolean((state.query || '').trim());
  if (el.searchCount) {
    el.searchCount.textContent = searching ? `${count} de ${state.messages.length}` : '';
  }
  return searching;
}

/**
 * Renderiza el hilo completo de mensajes usando textContent de forma segura.
 * Tocar un mensaje abre su menú (Escuchar, Mostrar en grande, Copiar, Corregir, Frase, Borrar).
 */
export function renderChatThread() {
  if (!el.chatThread) return;

  removeLiveBubble();
  el.chatThread.innerHTML = '';

  const list = visibleMessages();
  const searching = renderSearchInfo(list.length);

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

  if (searching && list.length === 0) {
    const nr = document.createElement('p');
    nr.className = 'no-results';
    nr.textContent = 'No hay mensajes con esas palabras.';
    el.chatThread.appendChild(nr);
    return;
  }

  const fragment = document.createDocumentFragment();
  const now = Date.now();
  const query = searching ? state.query.trim() : '';
  let lastDay = null;

  list.forEach((msg) => {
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

    // Texto (tocarlo abre el menú del mensaje). textContent / nodos de texto: sin riesgo de XSS
    const textDiv = document.createElement('div');
    textDiv.className = 'bubble-text';
    textDiv.setAttribute('role', 'button');
    textDiv.setAttribute('tabindex', '0');
    textDiv.setAttribute('aria-label', `${kindLabel(msg.kind)}: ${msg.text.slice(0, 80)}. Toca para ver opciones.`);
    appendHighlighted(textDiv, msg.text, query);
    bubble.appendChild(textDiv);

    // Metadata: etiqueta, hora y botones Escuchar y Más
    const metaDiv = document.createElement('div');
    metaDiv.className = 'bubble-meta';

    const tagSpan = document.createElement('span');
    tagSpan.className = 'bubble-tag';
    tagSpan.textContent = kindLabel(msg.kind);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'bubble-time';
    timeSpan.textContent = formatTime(msg.ts);

    metaDiv.appendChild(tagSpan);
    metaDiv.appendChild(timeSpan);
    if (msg.edited) {
      const editedSpan = document.createElement('span');
      editedSpan.className = 'bubble-edited';
      editedSpan.textContent = '· corregido';
      metaDiv.appendChild(editedSpan);
    }

    const spacer = document.createElement('span');
    spacer.className = 'bubble-meta-spacer';
    metaDiv.appendChild(spacer);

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
    metaDiv.appendChild(listenBtn);

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'bubble-action-btn btn-more';
    moreBtn.textContent = '⋯';
    moreBtn.setAttribute('aria-label', `Más opciones del mensaje: ${snippet}`);
    metaDiv.appendChild(moreBtn);

    bubble.appendChild(metaDiv);
    fragment.appendChild(bubble);
  });

  el.chatThread.appendChild(fragment);
}

/** Escucha, pausa o continúa la lectura de un mensaje. */
export function toggleListen(id) {
  const msg = state.messages.find((m) => m.id === id);
  if (!msg) return;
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
  // Un mensaje nuevo siempre se ve: si había una búsqueda, se limpia
  if (state.query) {
    state.query = '';
    if (el.searchInput) el.searchInput.value = '';
  }
  renderChatThread();
  scrollToBottom(true);
  return msg;
}

/**
 * Corrige el texto de un mensaje. Devuelve false si el texto quedó vacío
 * (para borrar está la opción Borrar, que se puede deshacer).
 */
export function updateMessageText(id, newText) {
  const clean = (newText || '').trim();
  const msg = state.messages.find((m) => m.id === id);
  if (!msg) return true;
  if (!clean) {
    setStatus('El mensaje no puede quedar vacío. Usa Borrar si quieres quitarlo.', true);
    return false;
  }
  if (clean !== msg.text) {
    if (state.speakingMessageId === id) stopSpeaking();
    msg.text = clean.slice(0, 4000);
    msg.edited = true;
    saveMessages(state.messages);
    renderChatThread();
    setStatus('Mensaje corregido.');
  }
  return true;
}

export function deleteMessage(id) {
  const index = state.messages.findIndex((m) => m.id === id);
  if (index === -1) return;
  if (state.speakingMessageId === id) {
    stopSpeaking();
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
