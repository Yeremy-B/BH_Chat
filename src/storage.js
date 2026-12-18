const MESSAGES_KEY = 'bh_chat_messages';
const SETTINGS_KEY = 'bh_chat_settings';
export const MAX_MESSAGES = 200;

export const DEFAULT_SETTINGS = {
  voice: 'auto',
  rate: 1.0,
  pitch: 1.0,
  dictationLang: 'es-CL',
  textSize: 'm',
  vibrate: true
};

export const TEXT_SIZES = ['m', 'l', 'xl'];

function clampNumber(value, min, max, fallback) {
  const n = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Deja solo los mensajes con estructura válida y como máximo los 200 más recientes.
 * @param {unknown} list
 * @returns {Array<{id: string, kind: 'dict'|'tts', text: string, ts: number}>}
 */
export function sanitizeMessages(list) {
  if (!Array.isArray(list)) return [];
  const valid = list.filter(m => m && typeof m.id === 'string' && (m.kind === 'dict' || m.kind === 'tts') && typeof m.text === 'string');
  return valid.slice(-MAX_MESSAGES);
}

/**
 * Carga los mensajes guardados de localStorage con límite de 200 elementos.
 * @returns {Array<{id: string, kind: 'dict'|'tts', text: string, ts: number}>}
 */
export function loadMessages() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    return sanitizeMessages(JSON.parse(raw));
  } catch (err) {
    console.warn('[Storage] Error al leer mensajes:', err);
    return [];
  }
}

/**
 * Guarda los mensajes en localStorage asegurando el límite de 200.
 * @param {Array} messages 
 */
export function saveMessages(messages) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const toSave = Array.isArray(messages) ? messages.slice(-MAX_MESSAGES) : [];
    window.localStorage.setItem(MESSAGES_KEY, JSON.stringify(toSave));
  } catch (err) {
    console.warn('[Storage] Error al guardar mensajes:', err);
  }
}

/**
 * Elimina todos los mensajes guardados en localStorage.
 */
export function clearMessagesStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(MESSAGES_KEY);
  } catch (err) {
    console.warn('[Storage] Error al vaciar mensajes:', err);
  }
}

/**
 * Devuelve ajustes válidos, usando los valores por defecto donde falte o no sirva un dato.
 * @param {unknown} parsed
 */
export function sanitizeSettings(parsed) {
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    voice: typeof src.voice === 'string' && src.voice ? src.voice : DEFAULT_SETTINGS.voice,
    rate: clampNumber(src.rate, 0.5, 2, DEFAULT_SETTINGS.rate),
    pitch: clampNumber(src.pitch, 0.5, 2, DEFAULT_SETTINGS.pitch),
    dictationLang: typeof src.dictationLang === 'string' && src.dictationLang ? src.dictationLang : DEFAULT_SETTINGS.dictationLang,
    textSize: TEXT_SIZES.includes(src.textSize) ? src.textSize : DEFAULT_SETTINGS.textSize,
    vibrate: typeof src.vibrate === 'boolean' ? src.vibrate : DEFAULT_SETTINGS.vibrate
  };
}

/**
 * Carga los ajustes de localStorage.
 */
export function loadSettings() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_SETTINGS };
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch (err) {
    console.warn('[Storage] Error al leer ajustes:', err);
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Guarda los ajustes en localStorage.
 * @param {object} settings 
 */
export function saveSettings(settings) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('[Storage] Error al guardar ajustes:', err);
  }
}

const PHRASES_KEY = 'bh_chat_phrases';
export const MAX_PHRASES = 24;
export const MAX_PHRASE_LENGTH = 500;

/**
 * Normaliza una lista de frases rápidas: solo strings no vacíos, sin duplicados
 * (ignorando mayúsculas/espacios), recortados a MAX_PHRASE_LENGTH y como máximo MAX_PHRASES.
 * @param {unknown} list
 * @returns {string[]}
 */
export function sanitizePhrases(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/[ \t]+/g, ' ').slice(0, MAX_PHRASE_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_PHRASES) break;
  }
  return out;
}

/**
 * Carga las frases rápidas fijadas por el usuario.
 * @returns {string[]}
 */
export function loadPhrases() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PHRASES_KEY);
    if (!raw) return [];
    return sanitizePhrases(JSON.parse(raw));
  } catch (err) {
    console.warn('[Storage] Error al leer frases rápidas:', err);
    return [];
  }
}

/**
 * Guarda las frases rápidas.
 * @param {string[]} phrases
 */
export function savePhrases(phrases) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PHRASES_KEY, JSON.stringify(sanitizePhrases(phrases)));
  } catch (err) {
    console.warn('[Storage] Error al guardar frases rápidas:', err);
  }
}

// ==========================================================
// RESPALDO E IMPORTACIÓN
// ==========================================================

export const BACKUP_APP = 'bh-chat';
export const BACKUP_VERSION = 1;

/**
 * Arma el contenido del archivo de respaldo.
 * @param {{messages: Array, settings: object, phrases: string[]}} data
 * @param {Date} [date]
 */
export function buildBackup({ messages, settings, phrases }, date = new Date()) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: date.toISOString(),
    messages: sanitizeMessages(messages),
    settings: sanitizeSettings(settings),
    phrases: sanitizePhrases(phrases)
  };
}

/**
 * Nombre del archivo de respaldo: bh-chat-respaldo-AAAA-MM-DD.json
 * @param {Date} [date]
 */
export function backupFilename(date = new Date()) {
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `bh-chat-respaldo-${stamp}.json`;
}

/**
 * Lee y valida el texto de un archivo de respaldo.
 * Lanza un Error con un mensaje para el usuario si el archivo no sirve.
 * @param {string} text
 * @returns {{messages: Array, settings: object|null, phrases: string[]}}
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un respaldo válido de BH Chat.');
  }
  if (!data || typeof data !== 'object' || data.app !== BACKUP_APP || !Array.isArray(data.messages)) {
    throw new Error('El archivo no es un respaldo válido de BH Chat.');
  }
  return {
    messages: sanitizeMessages(data.messages),
    settings: data.settings && typeof data.settings === 'object' ? sanitizeSettings(data.settings) : null,
    phrases: sanitizePhrases(data.phrases)
  };
}

/**
 * Une los mensajes importados con los actuales sin duplicar ids,
 * ordenados por hora y con el máximo de 200.
 * @param {Array} current
 * @param {Array} incoming
 * @returns {{messages: Array, added: number}}
 */
export function mergeMessages(current, incoming) {
  const base = sanitizeMessages(current);
  const ids = new Set(base.map((m) => m.id));
  const fresh = sanitizeMessages(incoming).filter((m) => {
    if (ids.has(m.id)) return false;
    ids.add(m.id);
    return true;
  });
  const all = [...base, ...fresh].map((m, i) => ({ m, i }));
  all.sort((a, b) => {
    const ta = typeof a.m.ts === 'number' ? a.m.ts : 0;
    const tb = typeof b.m.ts === 'number' ? b.m.ts : 0;
    return ta - tb || a.i - b.i;
  });
  const merged = all.map((x) => x.m).slice(-MAX_MESSAGES);
  const freshIds = new Set(fresh.map((m) => m.id));
  const added = merged.filter((m) => freshIds.has(m.id)).length;
  return { messages: merged, added };
}
