/**
 * Datos de la app y su guardado en el dispositivo (localStorage).
 *
 * Todo vive en el teléfono o el navegador: mensajes, ajustes y frases rápidas.
 * Los respaldos usan el mismo formato que la BH Chat original ("app": "bh-chat"),
 * así que se puede pasar la conversación de una app a la otra.
 */

export const KEYS = {
  messages: 'bh2_messages',
  settings: 'bh2_settings',
  phrases: 'bh2_phrases'
};

/** Claves de la BH Chat original, para traer sus datos la primera vez. */
export const LEGACY_KEYS = {
  messages: 'bh_chat_messages',
  settings: 'bh_chat_settings',
  phrases: 'bh_chat_phrases'
};

export const MAX_MESSAGES = 1000;
export const MAX_TEXT_LENGTH = 4000;
export const MAX_PHRASES = 30;
export const MAX_PHRASE_LENGTH = 300;

export const DEFAULT_PHRASES = [
  'Hola',
  'Gracias',
  'Sí',
  'No',
  'Espera un momento, por favor',
  '¿Me lo puedes repetir?',
  'Necesito ayuda'
];

export const DEFAULT_SETTINGS = {
  voice: 'auto',
  rate: 1,
  pitch: 1,
  dictationLang: 'es-CL',
  theme: 'auto',
  textSize: 'm',
  vibrate: true
};

const LANGS = ['es-CL', 'es-ES', 'es-MX', 'es-AR', 'es-US', 'en-US'];
const THEMES = ['auto', 'light', 'dark'];
const SIZES = ['m', 'l', 'xl'];

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Ajustes válidos, con los valores por defecto donde falte o no sirva un dato. */
export function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    voice: typeof src.voice === 'string' && src.voice ? src.voice : DEFAULT_SETTINGS.voice,
    rate: clampNumber(src.rate, 0.5, 2, DEFAULT_SETTINGS.rate),
    pitch: clampNumber(src.pitch, 0.5, 2, DEFAULT_SETTINGS.pitch),
    dictationLang: LANGS.includes(src.dictationLang) ? src.dictationLang : DEFAULT_SETTINGS.dictationLang,
    theme: THEMES.includes(src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
    textSize: SIZES.includes(src.textSize) ? src.textSize : DEFAULT_SETTINGS.textSize,
    vibrate: typeof src.vibrate === 'boolean' ? src.vibrate : DEFAULT_SETTINGS.vibrate
  };
}

/** Un mensaje válido o null. Acepta también los mensajes de la BH Chat original. */
export function sanitizeMessage(m) {
  if (!m || typeof m !== 'object') return null;
  if (typeof m.id !== 'string' || !m.id) return null;
  if (m.kind !== 'dict' && m.kind !== 'tts') return null;
  if (typeof m.text !== 'string') return null;
  const text = m.text.trim().slice(0, MAX_TEXT_LENGTH);
  if (!text) return null;
  return {
    id: m.id.slice(0, 64),
    kind: m.kind,
    text,
    ts: typeof m.ts === 'number' && Number.isFinite(m.ts) ? m.ts : 0,
    edited: Boolean(m.edited)
  };
}

export function sanitizeMessages(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const m = sanitizeMessage(item);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out.slice(-MAX_MESSAGES);
}

/** Frases rápidas: texto limpio, sin repetidas (sin importar mayúsculas) y con tope. */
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

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJSON(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeJSON(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('[BH Chat] No se pudo guardar', key, err);
    return false;
  }
}

/**
 * Carga todo lo guardado. Si es la primera vez y existe información de la
 * BH Chat original en este mismo navegador, la usa como punto de partida.
 */
export function loadAll(storageArg) {
  const storage = getStorage(storageArg);
  if (!storage) {
    return { messages: [], settings: { ...DEFAULT_SETTINGS }, phrases: [...DEFAULT_PHRASES], migrated: false };
  }

  let messages = readJSON(storage, KEYS.messages);
  let settings = readJSON(storage, KEYS.settings);
  let phrases = readJSON(storage, KEYS.phrases);
  let migrated = false;

  if (messages === undefined && settings === undefined && phrases === undefined) {
    const oldMessages = readJSON(storage, LEGACY_KEYS.messages);
    const oldSettings = readJSON(storage, LEGACY_KEYS.settings);
    const oldPhrases = readJSON(storage, LEGACY_KEYS.phrases);
    if (oldMessages !== undefined || oldSettings !== undefined || oldPhrases !== undefined) {
      messages = oldMessages;
      settings = oldSettings;
      phrases = Array.isArray(oldPhrases) && oldPhrases.length ? oldPhrases : undefined;
      migrated = true;
    }
  }

  return {
    messages: sanitizeMessages(messages),
    settings: sanitizeSettings(settings),
    phrases: phrases === undefined ? [...DEFAULT_PHRASES] : sanitizePhrases(phrases),
    migrated
  };
}

export function saveMessages(messages, storageArg) {
  const storage = getStorage(storageArg);
  return storage ? writeJSON(storage, KEYS.messages, sanitizeMessages(messages)) : false;
}

export function saveSettings(settings, storageArg) {
  const storage = getStorage(storageArg);
  return storage ? writeJSON(storage, KEYS.settings, sanitizeSettings(settings)) : false;
}

export function savePhrases(phrases, storageArg) {
  const storage = getStorage(storageArg);
  return storage ? writeJSON(storage, KEYS.phrases, sanitizePhrases(phrases)) : false;
}

// ---------- Respaldo ----------

export const BACKUP_APP = 'bh-chat';
export const BACKUP_VERSION = 2;

export function buildBackup({ messages, settings, phrases }, date = new Date()) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    variant: 'bh-chat-2',
    exportedAt: date.toISOString(),
    messages: sanitizeMessages(messages),
    settings: sanitizeSettings(settings),
    phrases: sanitizePhrases(phrases)
  };
}

export function backupFilename(date = new Date()) {
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `bh-chat-2-respaldo-${stamp}.json`;
}

/**
 * Lee un respaldo (de esta app o de la BH Chat original).
 * Lanza un Error con un mensaje para la persona si el archivo no sirve.
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un respaldo de BH Chat.');
  }
  if (!data || typeof data !== 'object' || data.app !== BACKUP_APP || !Array.isArray(data.messages)) {
    throw new Error('El archivo no es un respaldo de BH Chat.');
  }
  return {
    messages: sanitizeMessages(data.messages),
    settings: data.settings && typeof data.settings === 'object' ? sanitizeSettings(data.settings) : null,
    phrases: sanitizePhrases(data.phrases)
  };
}

/** Une mensajes sin repetir ids, ordenados por hora y con el tope de mensajes. */
export function mergeMessages(current, incoming) {
  const base = sanitizeMessages(current);
  const ids = new Set(base.map((m) => m.id));
  const fresh = sanitizeMessages(incoming).filter((m) => !ids.has(m.id));
  const all = [...base, ...fresh].map((m, i) => ({ m, i }));
  all.sort((a, b) => a.m.ts - b.m.ts || a.i - b.i);
  const merged = all.map((x) => x.m).slice(-MAX_MESSAGES);
  const freshIds = new Set(fresh.map((m) => m.id));
  return { messages: merged, added: merged.filter((m) => freshIds.has(m.id)).length };
}
