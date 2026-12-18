/**
 * Respaldo e importación de la conversación (mensajes, ajustes y frases rápidas).
 *
 * Sirve sobre todo para la app Android: al instalar un APK firmado con otra clave
 * hay que desinstalar la versión anterior y se pierde lo guardado en el teléfono.
 * Con un respaldo se puede volver a cargar todo después de reinstalar.
 */
import { state, el } from './state.js';
import {
  buildBackup, backupFilename, parseBackup, mergeMessages,
  saveMessages, saveSettings, savePhrases, sanitizePhrases
} from './storage.js';
import { renderChatThread, scrollToBottom, setStatus } from './chat.js';
import { renderPhrases } from './phrases.js';
import { syncSettingsUI } from './ui.js';
import { isNativeApp } from './native-bridge.js';

let pendingImport = null;

function downloadFile(text, filename) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Descarga (o comparte) el archivo de respaldo. En la app Android, donde el WebView no
 * descarga archivos, intenta el menú de compartir y, si no está, copia el respaldo al portapapeles.
 */
export async function exportBackup() {
  const data = buildBackup({
    messages: state.messages,
    settings: state.settings,
    phrases: state.phrases
  });
  const text = JSON.stringify(data, null, 2);
  const filename = backupFilename();
  const count = data.messages.length;

  if (typeof navigator.canShare === 'function' && typeof File === 'function') {
    try {
      const file = new File([text], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Respaldo BH Chat' });
        setStatus(`Respaldo listo (${count} mensajes).`);
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      // Si falla el menú de compartir, seguir con la descarga
    }
  }

  if (isNativeApp()) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`Respaldo copiado (${count} mensajes). Pégalo en una nota y guárdalo como ${filename}.`);
    } catch (_) {
      setStatus('No se pudo copiar el respaldo.', true);
    }
    return;
  }

  try {
    downloadFile(text, filename);
    setStatus(`Respaldo descargado (${filename}, ${count} mensajes).`);
  } catch (_) {
    setStatus('No se pudo crear el respaldo.', true);
  }
}

function hideConfirm() {
  pendingImport = null;
  if (el.backupConfirm) el.backupConfirm.hidden = true;
  if (el.backupFileInput) el.backupFileInput.value = '';
}

function showConfirm(parsed) {
  pendingImport = parsed;
  const n = parsed.messages.length;
  if (el.backupConfirmText) {
    el.backupConfirmText.textContent = `El respaldo trae ${n} ${n === 1 ? 'mensaje' : 'mensajes'}`
      + (parsed.phrases.length ? ` y ${parsed.phrases.length} frases rápidas` : '')
      + '. Se agregarán a los que ya tienes, sin duplicar, y se aplicarán sus ajustes. ¿Importar?';
  }
  if (el.backupConfirm) el.backupConfirm.hidden = false;
  el.backupConfirmBtn?.focus();
}

/** Lee el archivo elegido y pide confirmación antes de importarlo. */
export async function handleBackupFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    showConfirm(parseBackup(text));
  } catch (err) {
    hideConfirm();
    setStatus(err && err.message ? err.message : 'No se pudo leer el archivo.', true);
  }
}

/** Aplica el respaldo pendiente tras la confirmación. */
export function applyPendingImport() {
  if (!pendingImport) return;
  const { messages, settings, phrases } = pendingImport;

  const result = mergeMessages(state.messages, messages);
  state.messages = result.messages;
  saveMessages(state.messages);

  if (settings) {
    // Se traen voz, velocidad, tono e idioma; el tamaño de letra y la vibración de este teléfono se mantienen
    const { voice, rate, pitch, dictationLang } = settings;
    state.settings = { ...state.settings, voice, rate, pitch, dictationLang };
    saveSettings(state.settings);
    syncSettingsUI();
  }

  const phrasesBefore = state.phrases.length;
  state.phrases = sanitizePhrases([...state.phrases, ...phrases]);
  savePhrases(state.phrases);
  const phrasesAdded = state.phrases.length - phrasesBefore;

  hideConfirm();
  renderPhrases();
  renderChatThread();
  scrollToBottom(false);

  const parts = [`${result.added} ${result.added === 1 ? 'mensaje agregado' : 'mensajes agregados'}`];
  if (phrasesAdded > 0) parts.push(`${phrasesAdded} frases rápidas`);
  setStatus(`Respaldo importado: ${parts.join(' y ')}.`);
}

export function setupBackup() {
  el.backupExportBtn = document.getElementById('backupExportBtn');
  el.backupImportBtn = document.getElementById('backupImportBtn');
  el.backupFileInput = document.getElementById('backupFileInput');
  el.backupConfirm = document.getElementById('backupConfirm');
  el.backupConfirmText = document.getElementById('backupConfirmText');
  el.backupConfirmBtn = document.getElementById('backupConfirmBtn');
  el.backupCancelBtn = document.getElementById('backupCancelBtn');

  el.backupExportBtn?.addEventListener('click', exportBackup);
  el.backupImportBtn?.addEventListener('click', () => el.backupFileInput?.click());
  el.backupFileInput?.addEventListener('change', () => {
    handleBackupFile(el.backupFileInput.files && el.backupFileInput.files[0]);
  });
  el.backupConfirmBtn?.addEventListener('click', applyPendingImport);
  el.backupCancelBtn?.addEventListener('click', () => {
    hideConfirm();
    setStatus('Importación cancelada.');
  });
}
