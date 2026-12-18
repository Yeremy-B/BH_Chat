/**
 * Interfaz de BH Chat 2: hilo de mensajes, compositor con un solo botón,
 * frases rápidas, menú por mensaje, "Mostrar en grande", búsqueda y ajustes.
 */
import {
  loadAll, saveMessages, saveSettings, savePhrases, sanitizePhrases,
  buildBackup, backupFilename, parseBackup, mergeMessages, MAX_MESSAGES
} from './store.js';
import { createSpeaker, createDictation, dictationErrorMessage, isSpanishVoice, voiceKey } from './speech.js';
import { uid, formatTime, dayKey, formatDayLabel, conversationToText, findMatches } from './utils.js';
import { isNativeApp } from './native-bridge.js';

export const APP_VERSION = '4.0.0';

const $ = (id) => document.getElementById(id);

const state = {
  messages: [],
  settings: null,
  phrases: [],
  query: '',
  editingPhrases: false,
  sheetId: null,
  stageText: '',
  live: null
};

let speaker;
let dictation;
let el = {};

// ---------- Utilidades de interfaz ----------

function svgIcon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.appendChild(use);
  return svg;
}

let statusTimer = null;
function setStatus(text, isError = false) {
  if (!el.status) return;
  el.status.textContent = text || '';
  el.status.classList.toggle('error', Boolean(isError));
  clearTimeout(statusTimer);
  if (text) statusTimer = setTimeout(() => { el.status.textContent = ''; }, isError ? 9000 : 5000);
}

let toastTimer = null;
let toastUndo = null;
function toast(text, undo = null) {
  el.toastText.textContent = text;
  toastUndo = undo;
  el.toastAction.hidden = !undo;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 6000 : 2600);
}
function hideToast() {
  el.toast.hidden = true;
  toastUndo = null;
}

function vibrate(ms) {
  if (!state.settings.vibrate) return;
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
}

let wakeLock = null;
let wakeWanted = 0;
async function keepAwake(on) {
  wakeWanted = Math.max(0, wakeWanted + (on ? 1 : -1));
  try {
    if (wakeWanted > 0 && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (wakeWanted === 0 && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

// ---------- Capas (menús y pantallas) con el botón Atrás de Android ----------

const layers = [];
let ignorePop = 0;

function openLayer(node, onClose) {
  node.hidden = false;
  layers.push({ node, onClose });
  try { history.pushState({ bhLayer: layers.length }, ''); } catch {}
}

function closeTopLayer(fromPop = false) {
  const top = layers.pop();
  if (!top) return;
  top.node.hidden = true;
  if (top.onClose) top.onClose();
  if (!fromPop) {
    ignorePop++;
    try { history.back(); } catch { ignorePop--; }
  }
}

/** Cambia la capa de arriba por otra sin tocar el historial. */
function swapTopLayer(node, onClose) {
  const top = layers[layers.length - 1];
  if (!top) return openLayer(node, onClose);
  top.node.hidden = true;
  if (top.onClose) top.onClose();
  layers[layers.length - 1] = { node, onClose };
  node.hidden = false;
}

// ---------- Tema y tamaño ----------

const darkQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function applyLook() {
  const { theme, textSize } = state.settings;
  const dark = theme === 'dark' || (theme === 'auto' && darkQuery && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.size = textSize;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0F1716' : '#1F5C55');
}

// ---------- Guardado ----------

function persistMessages() {
  if (!saveMessages(state.messages)) setStatus('No se pudo guardar en el dispositivo (¿memoria llena?).', true);
}

function updateSetting(key, value) {
  state.settings = { ...state.settings, [key]: value };
  saveSettings(state.settings);
  applyLook();
  syncSettingsUI();
}

// ---------- Hilo de mensajes ----------

function appendHighlighted(node, text, query) {
  const ranges = query ? findMatches(text, query) : [];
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

function kindLabel(kind) {
  return kind === 'dict' ? 'Dictado' : 'En voz alta';
}

function buildMessage(m, query) {
  const art = document.createElement('article');
  art.className = `msg msg-${m.kind}`;
  art.dataset.id = m.id;

  const bubble = document.createElement('button');
  bubble.type = 'button';
  bubble.className = 'bubble';
  bubble.setAttribute('aria-label', `${kindLabel(m.kind)}: ${m.text}. Toca para ver opciones.`);
  const p = document.createElement('span');
  p.className = 'msg-text';
  appendHighlighted(p, m.text, query);
  bubble.appendChild(p);

  const meta = document.createElement('div');
  meta.className = 'meta';
  const info = document.createElement('span');
  info.textContent = `${kindLabel(m.kind)} · ${formatTime(m.ts)}${m.edited ? ' · corregido' : ''}`;
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'play';
  play.setAttribute('aria-label', 'Escuchar');
  play.appendChild(svgIcon('play'));
  meta.append(info, play);

  art.append(bubble, meta);
  return art;
}

function buildDay(ts) {
  const d = document.createElement('div');
  d.className = 'day';
  d.setAttribute('role', 'separator');
  const s = document.createElement('span');
  s.textContent = formatDayLabel(ts);
  d.appendChild(s);
  return d;
}

function visibleMessages() {
  if (!state.query.trim()) return state.messages;
  return state.messages.filter((m) => findMatches(m.text, state.query).length > 0);
}

function renderThread({ keepScroll = false } = {}) {
  const thread = el.thread;
  const atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
  const list = visibleMessages();
  const frag = document.createDocumentFragment();
  let lastDay = null;
  for (const m of list) {
    const k = dayKey(m.ts);
    if (k !== lastDay) {
      frag.appendChild(buildDay(m.ts));
      lastDay = k;
    }
    frag.appendChild(buildMessage(m, state.query.trim()));
  }

  thread.querySelectorAll('.msg, .day, .no-results').forEach((n) => n.remove());
  thread.appendChild(frag);

  const searching = Boolean(state.query.trim());
  el.empty.hidden = state.messages.length > 0 || Boolean(state.live);
  if (searching && list.length === 0) {
    const nr = document.createElement('p');
    nr.className = 'no-results';
    nr.textContent = 'No hay mensajes con esas palabras.';
    thread.appendChild(nr);
  }
  el.searchCount.textContent = searching ? `${list.length} de ${state.messages.length}` : '';

  if (state.live) thread.appendChild(state.live);
  updateSpeakingUI();
  if (!keepScroll || atBottom) scrollToBottom();
}

function scrollToBottom() {
  requestAnimationFrame(() => { el.thread.scrollTop = el.thread.scrollHeight; });
}

function addMessage(kind, text) {
  const m = { id: uid(), kind, text: text.trim(), ts: Date.now(), edited: false };
  state.messages.push(m);
  if (state.messages.length > MAX_MESSAGES) state.messages = state.messages.slice(-MAX_MESSAGES);
  persistMessages();
  if (state.query) {
    state.query = '';
    el.searchInput.value = '';
  }
  renderThread();
  return m;
}

function findMessage(id) {
  return state.messages.find((m) => m.id === id) || null;
}

function updateSpeakingUI() {
  const { status, currentId } = speaker;
  el.thread.querySelectorAll('.msg').forEach((art) => {
    const mine = art.dataset.id === currentId;
    art.classList.toggle('speaking', mine && status === 'speaking');
    art.classList.toggle('paused', mine && status === 'paused');
    const btn = art.querySelector('.play');
    if (!btn) return;
    const icon = mine && status === 'speaking' ? 'pause' : 'play';
    const label = mine && status === 'speaking' ? 'Pausar' : (mine && status === 'paused' ? 'Continuar' : 'Escuchar');
    btn.setAttribute('aria-label', label);
    btn.replaceChildren(svgIcon(icon));
  });
}

// ---------- Dictado en vivo ----------

function showLive(text) {
  if (!state.live) {
    const art = document.createElement('article');
    art.className = 'msg msg-dict live';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const t = document.createElement('span');
    t.className = 'msg-text';
    bubble.appendChild(t);
    const meta = document.createElement('div');
    meta.className = 'meta';
    const dot = document.createElement('span');
    dot.className = 'rec-dot';
    dot.setAttribute('aria-hidden', 'true');
    const lbl = document.createElement('span');
    lbl.textContent = 'Escuchando…';
    meta.append(dot, lbl);
    art.append(bubble, meta);
    state.live = art;
    el.empty.hidden = true;
    el.thread.appendChild(art);
  }
  const span = state.live.querySelector('.msg-text');
  span.textContent = text || '…';
  span.classList.toggle('placeholder', !text);
  scrollToBottom();
}

function removeLive() {
  if (state.live) state.live.remove();
  state.live = null;
  el.empty.hidden = state.messages.length > 0;
}

// ---------- Botón principal ----------

function mainMode() {
  if (dictation.busy) return 'stop';
  if (el.input.value.trim()) return 'speak';
  return 'mic';
}

function updateMainButton() {
  const mode = mainMode();
  el.mainBtn.dataset.mode = mode;
  const labels = { stop: 'Terminar dictado', speak: 'Decir en voz alta', mic: 'Dictar' };
  el.mainBtn.setAttribute('aria-label', labels[mode]);
  el.mainBtn.title = labels[mode];
  el.mainBtn.classList.toggle('recording', mode === 'stop');
}

function autoResize() {
  el.input.style.height = 'auto';
  el.input.style.height = `${Math.min(el.input.scrollHeight, 160)}px`;
}

function sayText(text) {
  const clean = (text || '').trim();
  if (!clean) return;
  const m = addMessage('tts', clean);
  if (!speaker.supported) {
    setStatus('Este navegador no puede leer en voz alta, pero el mensaje quedó guardado.', true);
    return;
  }
  speaker.speak(m.id, m.text);
}

function onMainButton() {
  const mode = mainMode();
  if (mode === 'stop') {
    dictation.stop();
  } else if (mode === 'speak') {
    const text = el.input.value;
    el.input.value = '';
    autoResize();
    sayText(text);
  } else {
    startDictation();
  }
  updateMainButton();
}

function startDictation() {
  if (!dictation.supported) {
    setStatus('El dictado no está disponible aquí. Prueba con Chrome o con la app de Android.', true);
    return;
  }
  speaker.stop();
  if (dictation.start()) setStatus('Preparando el micrófono…');
  updateMainButton();
}

// ---------- Frases rápidas ----------

function chip(label, className, onClick, ariaLabel) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `chip ${className || ''}`.trim();
  if (typeof label === 'string') b.textContent = label;
  else b.appendChild(label);
  if (ariaLabel) b.setAttribute('aria-label', ariaLabel);
  b.addEventListener('click', onClick);
  return b;
}

function renderPhrases() {
  const box = el.phrases;
  box.replaceChildren();
  box.classList.toggle('editing', state.editingPhrases);

  state.phrases.forEach((phrase, i) => {
    if (state.editingPhrases) {
      const c = chip(phrase, 'removable', () => removePhrase(i), `Quitar la frase: ${phrase}`);
      c.appendChild(svgIcon('close'));
      box.appendChild(c);
    } else {
      box.appendChild(chip(phrase, '', () => sayText(phrase), `Decir: ${phrase}`));
    }
  });

  const add = chip(svgIcon('plus'), 'tool', addPhraseFromInput, 'Guardar lo escrito como frase rápida');
  const addTxt = document.createElement('span');
  addTxt.textContent = state.phrases.length ? '' : 'Guardar frase';
  if (addTxt.textContent) add.appendChild(addTxt);
  box.appendChild(add);

  if (state.phrases.length) {
    const edit = chip(state.editingPhrases ? 'Listo' : svgIcon('edit'), 'tool', () => {
      state.editingPhrases = !state.editingPhrases;
      renderPhrases();
    }, state.editingPhrases ? 'Terminar de editar frases' : 'Editar frases rápidas');
    box.appendChild(edit);
  }
}

function setPhrases(next) {
  state.phrases = sanitizePhrases(next);
  savePhrases(state.phrases);
  if (!state.phrases.length) state.editingPhrases = false;
  renderPhrases();
}

function hasPhrase(text) {
  const key = text.trim().toLowerCase();
  return state.phrases.some((p) => p.toLowerCase() === key);
}

function addPhrase(text) {
  const clean = (text || '').trim();
  if (!clean) return false;
  if (hasPhrase(clean)) {
    toast('Esa frase ya está guardada');
    return false;
  }
  setPhrases([...state.phrases, clean]);
  toast('Frase guardada');
  return true;
}

function addPhraseFromInput() {
  const text = el.input.value.trim();
  if (!text) {
    setStatus('Escribe la frase abajo y toca + para guardarla.');
    el.input.focus();
    return;
  }
  if (addPhrase(text)) {
    el.input.value = '';
    autoResize();
    updateMainButton();
  }
}

function removePhrase(index) {
  const before = state.phrases.slice();
  const removed = before[index];
  setPhrases(before.filter((_, i) => i !== index));
  toast(`Quitaste "${removed.length > 24 ? removed.slice(0, 24) + '…' : removed}"`, () => setPhrases(before));
}

// ---------- Menú de un mensaje ----------

function openMessageSheet(id) {
  const m = findMessage(id);
  if (!m) return;
  state.sheetId = id;
  el.msgTitle.textContent = `${kindLabel(m.kind)} · ${formatTime(m.ts)}`;
  el.msgPreview.textContent = m.text;
  el.editBox.hidden = true;
  el.msgActions.hidden = false;
  el.msgPreview.hidden = false;
  const phraseBtn = el.msgActions.querySelector('[data-act="phrase"] span:last-child');
  phraseBtn.textContent = hasPhrase(m.text) ? 'Quitar de frases' : 'Guardar como frase';
  const speakBtn = el.msgActions.querySelector('[data-act="speak"] span');
  speakBtn.textContent = speaker.currentId === id && speaker.status === 'speaking' ? 'Pausar' : 'Escuchar';
  openLayer(el.msgSheet, () => { state.sheetId = null; });
  el.msgActions.querySelector('button').focus();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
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
    } catch {
      return false;
    }
  }
}

function deleteMessage(id) {
  const before = state.messages.slice();
  if (speaker.currentId === id) speaker.stop();
  state.messages = state.messages.filter((m) => m.id !== id);
  persistMessages();
  renderThread({ keepScroll: true });
  toast('Mensaje borrado', () => {
    state.messages = before;
    persistMessages();
    renderThread({ keepScroll: true });
  });
}

async function onMessageAction(act) {
  const m = findMessage(state.sheetId);
  if (!m) return closeTopLayer();
  switch (act) {
    case 'speak':
      closeTopLayer();
      speaker.toggle(m.id, m.text);
      break;
    case 'show':
      openStage(m.text, true);
      break;
    case 'copy':
      closeTopLayer();
      toast((await copyText(m.text)) ? 'Copiado' : 'No se pudo copiar');
      break;
    case 'edit':
      el.msgActions.hidden = true;
      el.msgPreview.hidden = true;
      el.editBox.hidden = false;
      el.editInput.value = m.text;
      el.editInput.focus();
      break;
    case 'phrase':
      if (hasPhrase(m.text)) {
        const i = state.phrases.findIndex((p) => p.toLowerCase() === m.text.trim().toLowerCase());
        closeTopLayer();
        removePhrase(i);
      } else {
        closeTopLayer();
        addPhrase(m.text);
      }
      break;
    case 'delete':
      closeTopLayer();
      deleteMessage(m.id);
      break;
  }
}

function saveEdit() {
  const m = findMessage(state.sheetId);
  const text = el.editInput.value.trim();
  if (!m) return closeTopLayer();
  if (!text) {
    setStatus('El mensaje no puede quedar vacío. Usa Borrar si quieres quitarlo.', true);
    return;
  }
  if (text !== m.text) {
    if (speaker.currentId === m.id) speaker.stop();
    m.text = text;
    m.edited = true;
    persistMessages();
    renderThread({ keepScroll: true });
  }
  closeTopLayer();
}

// ---------- Mostrar en grande ----------

function fitStageText() {
  const box = el.stageBody;
  const p = el.stageText;
  let size = Math.min(160, Math.max(28, Math.round(1100 / Math.sqrt(Math.max(4, state.stageText.length)))));
  p.style.fontSize = `${size}px`;
  let guard = 40;
  while (guard-- > 0 && size > 18 && (p.scrollHeight > box.clientHeight || p.scrollWidth > box.clientWidth)) {
    size = Math.floor(size * 0.9);
    p.style.fontSize = `${size}px`;
  }
}

function openStage(text, fromSheet = false) {
  state.stageText = text;
  el.stageText.textContent = text;
  el.stage.classList.remove('flipped');
  const onClose = () => keepAwake(false);
  if (fromSheet) swapTopLayer(el.stage, onClose);
  else openLayer(el.stage, onClose);
  keepAwake(true);
  requestAnimationFrame(fitStageText);
  el.stageClose.focus();
}

// ---------- Ajustes ----------

function populateVoices() {
  const synth = window.speechSynthesis;
  const sel = el.voiceSelect;
  sel.replaceChildren();
  const auto = document.createElement('option');
  auto.value = 'auto';
  auto.textContent = 'Automática (según el idioma)';
  sel.appendChild(auto);
  if (!synth || !speaker.supported) {
    auto.textContent = 'No disponible en este navegador';
    sel.disabled = true;
    el.testVoiceBtn.disabled = true;
    return;
  }
  let voices = [];
  try { voices = synth.getVoices() || []; } catch {}
  const english = state.settings.dictationLang.startsWith('en');
  let list = voices.filter((v) => (english ? (v.lang || '').toLowerCase().startsWith('en') : isSpanishVoice(v)));
  if (!list.length) list = voices;
  const seen = new Set();
  for (const v of list) {
    const key = voiceKey(v);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const o = document.createElement('option');
    o.value = key;
    o.textContent = `${v.name || 'Voz'} (${(v.lang || '').replace(/_/g, '-')})`;
    sel.appendChild(o);
  }
  sel.value = seen.has(state.settings.voice) ? state.settings.voice : 'auto';
}

function syncSettingsUI() {
  const s = state.settings;
  document.querySelectorAll('.segmented').forEach((group) => {
    const key = group.dataset.setting;
    group.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.value === s[key];
      b.setAttribute('aria-checked', String(on));
      b.classList.toggle('on', on);
    });
  });
  el.vibrateInput.checked = s.vibrate;
  el.rateInput.value = String(s.rate);
  el.rateOut.textContent = `${Number(s.rate).toFixed(1)}×`;
  el.pitchInput.value = String(s.pitch);
  el.pitchOut.textContent = Number(s.pitch).toFixed(1);
  el.langSelect.value = s.dictationLang;
  if (el.voiceSelect.options.length) {
    el.voiceSelect.value = [...el.voiceSelect.options].some((o) => o.value === s.voice) ? s.voice : 'auto';
  }
}

function downloadFile(text, filename, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function shareOrSave(text, filename, type, what) {
  if (typeof navigator.canShare === 'function' && typeof File === 'function') {
    try {
      const file = new File([text], filename, { type });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `BH Chat 2 · ${what}` });
        return 'shared';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }
  if (isNativeApp()) {
    // El WebView de Android no descarga archivos: se copia para pegarlo en una nota o correo
    return (await copyText(text)) ? 'copied' : 'failed';
  }
  try {
    downloadFile(text, filename, type);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

async function doBackup() {
  const data = buildBackup({ messages: state.messages, settings: state.settings, phrases: state.phrases });
  const filename = backupFilename();
  const result = await shareOrSave(JSON.stringify(data, null, 2), filename, 'application/json', 'Respaldo');
  const n = data.messages.length;
  if (result === 'copied') toast(`Respaldo copiado (${n} mensajes). Pégalo en una nota y guárdalo.`);
  else if (result === 'downloaded') toast(`Respaldo descargado: ${filename}`);
  else if (result === 'shared') toast('Respaldo listo');
  else if (result === 'failed') toast('No se pudo crear el respaldo');
}

async function doExportText() {
  if (!state.messages.length) {
    toast('No hay mensajes para exportar');
    return;
  }
  const text = conversationToText(state.messages);
  const filename = `bh-chat-2-${dayKey(Date.now())}.txt`;
  const result = await shareOrSave(text, filename, 'text/plain', 'Conversación');
  if (result === 'copied') toast('Conversación copiada como texto');
  else if (result === 'downloaded') toast(`Descargado: ${filename}`);
  else if (result === 'failed') toast('No se pudo exportar');
}

async function doImport(file) {
  if (!file) return;
  try {
    const parsed = parseBackup(await file.text());
    const n = parsed.messages.length;
    const ok = window.confirm(`El respaldo trae ${n} ${n === 1 ? 'mensaje' : 'mensajes'}`
      + (parsed.phrases.length ? ` y ${parsed.phrases.length} frases` : '')
      + '. Se sumarán a lo que ya tienes, sin repetir. ¿Importar?');
    if (!ok) return;
    const result = mergeMessages(state.messages, parsed.messages);
    state.messages = result.messages;
    persistMessages();
    if (parsed.settings) {
      // Se mantienen tema, tamaño y vibración de esta app; se traen voz, velocidad e idioma
      const { voice, rate, dictationLang } = parsed.settings;
      state.settings = { ...state.settings, voice, rate, dictationLang, pitch: parsed.settings.pitch ?? state.settings.pitch };
      saveSettings(state.settings);
      syncSettingsUI();
    }
    const before = state.phrases.length;
    setPhrases([...state.phrases, ...parsed.phrases]);
    renderThread();
    toast(`Importado: ${result.added} mensajes y ${state.phrases.length - before} frases`);
  } catch (err) {
    toast(err && err.message ? err.message : 'No se pudo leer el archivo');
  } finally {
    el.importFile.value = '';
  }
}

function clearConversation() {
  if (!state.messages.length) {
    toast('La conversación ya está vacía');
    return;
  }
  const before = state.messages.slice();
  speaker.stop();
  state.messages = [];
  persistMessages();
  renderThread();
  closeTopLayer();
  toast('Conversación vaciada', () => {
    state.messages = before;
    persistMessages();
    renderThread();
  });
}

// ---------- Búsqueda ----------

function openSearch() {
  el.searchBar.hidden = false;
  el.searchInput.focus();
}

function closeSearch() {
  el.searchBar.hidden = true;
  state.query = '';
  el.searchInput.value = '';
  renderThread();
}

// ---------- Eventos ----------

function bindEvents() {
  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    onMainButton();
  });

  el.input.addEventListener('input', () => {
    autoResize();
    updateMainButton();
  });

  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (el.input.value.trim()) onMainButton();
    }
  });

  el.thread.addEventListener('click', (e) => {
    const art = e.target.closest('.msg');
    if (!art || art.classList.contains('live')) return;
    const id = art.dataset.id;
    if (e.target.closest('.play')) {
      const m = findMessage(id);
      if (m) speaker.toggle(m.id, m.text);
    } else if (e.target.closest('.bubble')) {
      openMessageSheet(id);
    }
  });

  el.msgActions.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) onMessageAction(b.dataset.act);
  });
  el.editSave.addEventListener('click', saveEdit);
  el.editCancel.addEventListener('click', () => closeTopLayer());
  el.editInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      saveEdit();
    }
  });

  // Tocar fuera de la hoja la cierra
  [el.msgSheet, el.settingsSheet].forEach((ov) => {
    ov.addEventListener('click', (e) => {
      if (e.target === ov) closeTopLayer();
    });
  });

  el.stageClose.addEventListener('click', () => closeTopLayer());
  el.stageFlip.addEventListener('click', () => el.stage.classList.toggle('flipped'));
  el.stageSpeak.addEventListener('click', () => speaker.speak('stage', state.stageText));
  el.stageBody.addEventListener('click', () => el.stage.classList.toggle('flipped'));

  el.searchBtn.addEventListener('click', () => (el.searchBar.hidden ? openSearch() : closeSearch()));
  el.searchClose.addEventListener('click', closeSearch);
  el.searchInput.addEventListener('input', () => {
    state.query = el.searchInput.value;
    renderThread();
  });

  el.settingsBtn.addEventListener('click', () => {
    populateVoices();
    syncSettingsUI();
    openLayer(el.settingsSheet);
    el.settingsClose.focus();
  });
  el.settingsClose.addEventListener('click', () => closeTopLayer());

  document.querySelectorAll('.segmented').forEach((group) => {
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (b) updateSetting(group.dataset.setting, b.dataset.value);
    });
  });
  el.vibrateInput.addEventListener('change', () => updateSetting('vibrate', el.vibrateInput.checked));
  el.rateInput.addEventListener('input', () => updateSetting('rate', Number(el.rateInput.value)));
  el.pitchInput.addEventListener('input', () => updateSetting('pitch', Number(el.pitchInput.value)));
  el.voiceSelect.addEventListener('change', () => updateSetting('voice', el.voiceSelect.value));
  el.langSelect.addEventListener('change', () => {
    updateSetting('dictationLang', el.langSelect.value);
    populateVoices();
  });
  el.testVoiceBtn.addEventListener('click', () => {
    const english = state.settings.dictationLang.startsWith('en');
    speaker.speak('test', english ? 'Hi! This is how my voice sounds.' : 'Hola, así suena mi voz en BH Chat.');
  });

  el.backupBtn.addEventListener('click', doBackup);
  el.exportBtn.addEventListener('click', doExportText);
  el.importBtn.addEventListener('click', () => el.importFile.click());
  el.importFile.addEventListener('change', () => doImport(el.importFile.files && el.importFile.files[0]));
  el.clearBtn.addEventListener('click', clearConversation);

  el.toastAction.addEventListener('click', () => {
    const undo = toastUndo;
    hideToast();
    if (undo) undo();
  });

  window.addEventListener('popstate', () => {
    if (ignorePop > 0) {
      ignorePop--;
      return;
    }
    if (layers.length) closeTopLayer(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (layers.length) closeTopLayer();
      else if (speaker.status !== 'idle') speaker.stop();
      else if (dictation.busy) dictation.stop();
      else if (!el.searchBar.hidden) closeSearch();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
      e.preventDefault();
      if (dictation.busy) dictation.stop();
      else startDictation();
    }
  });

  window.addEventListener('resize', () => {
    if (!el.stage.hidden) fitStageText();
  });

  if (darkQuery) {
    const onScheme = () => { if (state.settings.theme === 'auto') applyLook(); };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onScheme);
    else if (darkQuery.addListener) darkQuery.addListener(onScheme);
  }

  document.addEventListener('visibilitychange', () => {
    // Al volver a la app se pide otra vez mantener la pantalla encendida si hace falta
    if (document.visibilityState === 'visible' && wakeWanted > 0 && !wakeLock) {
      wakeWanted--;
      keepAwake(true);
    }
  });
}

// ---------- Inicio ----------

export function startApp() {
  const ids = [
    'thread', 'empty', 'phrases', 'composer', 'input', 'mainBtn', 'status',
    'searchBtn', 'searchBar', 'searchInput', 'searchCount', 'searchClose',
    'settingsBtn', 'settingsSheet', 'settingsClose', 'voiceSelect', 'rateInput', 'rateOut',
    'pitchInput', 'pitchOut', 'testVoiceBtn', 'langSelect', 'vibrateInput',
    'backupBtn', 'importBtn', 'importFile', 'exportBtn', 'clearBtn', 'aboutVersion',
    'msgSheet', 'msgPreview', 'msgActions', 'editBox', 'editInput', 'editSave', 'editCancel',
    'stage', 'stageBody', 'stageText', 'stageFlip', 'stageSpeak', 'stageClose',
    'toast', 'toastText', 'toastAction'
  ];
  el = Object.fromEntries(ids.map((id) => [id, $(id)]));
  el.msgTitle = $('msgSheetTitle');
  el.aboutVersion.textContent = `v${APP_VERSION}`;

  const loaded = loadAll();
  state.messages = loaded.messages;
  state.settings = loaded.settings;
  state.phrases = loaded.phrases;
  applyLook();

  speaker = createSpeaker({
    synth: 'speechSynthesis' in window ? window.speechSynthesis : null,
    Utterance: window.SpeechSynthesisUtterance || null,
    getSettings: () => state.settings,
    onChange: ({ status }) => {
      updateSpeakingUI();
      const stageReading = status !== 'idle' && speaker && speaker.currentId === 'stage';
      el.stageSpeak.classList.toggle('active', Boolean(stageReading));
    },
    onError: (code) => {
      if (code === 'no-support') setStatus('Este navegador no puede leer en voz alta.', true);
      else setStatus(`No se pudo leer en voz alta (${code}).`, true);
    }
  });

  dictation = createDictation({
    Recognition: window.SpeechRecognition || window.webkitSpeechRecognition || null,
    getLang: () => state.settings.dictationLang,
    onStart: () => {
      vibrate(25);
      keepAwake(true);
      showLive('');
      setStatus('Te escucho. Toca el cuadrado para terminar.');
      updateMainButton();
    },
    onPartial: (text) => showLive(text),
    onDone: (text) => {
      const hadLive = Boolean(state.live);
      removeLive();
      if (hadLive) {
        vibrate([15, 60, 15]);
        keepAwake(false);
      }
      if (text) {
        addMessage('dict', text);
        setStatus('Dictado guardado. Tócalo si quieres corregirlo.');
      } else if (hadLive && !el.status.classList.contains('error')) {
        setStatus('');
      }
      renderThread();
      updateMainButton();
    },
    onError: (code) => setStatus(dictationErrorMessage(code), true)
  });

  if ('speechSynthesis' in window) {
    const synth = window.speechSynthesis;
    const refresh = () => { if (!el.settingsSheet.hidden) populateVoices(); };
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', refresh);
    else synth.onvoiceschanged = refresh;
  }

  bindEvents();
  renderPhrases();
  renderThread();
  updateMainButton();

  if (!dictation.supported) {
    setStatus('Aquí no hay dictado por voz, pero puedes escribir y escuchar.');
  } else if (loaded.migrated) {
    setStatus('Traje tus mensajes de la BH Chat anterior.');
  }
}
