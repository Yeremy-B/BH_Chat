// Debe ir primero: en la app Android sustituye la Web Speech API por los motores nativos
import { isNativeApp } from './native-bridge.js';
// Tipografías incluidas en el build para funcionar sin conexión (web y Android)
import '@fontsource/bricolage-grotesque/latin-600.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import { state, initElements } from './state.js';
import { loadMessages, loadSettings } from './storage.js';
import { initTheme, applyTextSize } from './theme.js';
import { setupTTS } from './tts.js';
import { setupDictation } from './dictation.js';
import { renderChatThread, scrollToBottom } from './chat.js';
import { setupUIEvents, syncSettingsUI } from './ui.js';
import { setupPhrases } from './phrases.js';
import { setupBackup } from './backup.js';
import { setupLayers } from './layers.js';
import { setupMessageMenu } from './message-menu.js';
import { setupDevice } from './device.js';
import { updateMainButton } from './composer.js';

(async function init() {
  // 1. Inicializar referencias al DOM
  initElements();

  // 2. Inicializar soporte de tema oscuro automático
  initTheme();

  // 3. Cargar ajustes guardados
  state.settings = loadSettings();
  applyTextSize(state.settings.textSize);
  syncSettingsUI();

  // 4. Inicializar motores de Voz (TTS y Dictado)
  setupTTS();
  setupDictation();

  // 5. Vincular eventos de la interfaz
  setupLayers();
  setupDevice();
  setupUIEvents();
  setupMessageMenu();
  setupBackup();

  // 6. Cargar mensajes del historial y renderizar hilo
  setupPhrases();
  state.messages = loadMessages();
  renderChatThread();
  scrollToBottom(false);
  updateMainButton();

  // 7. Registro de Service Worker para capacidades PWA offline
  // En la app Android los archivos ya van dentro del APK: no hace falta Service Worker
  if ('serviceWorker' in navigator && !isNativeApp()) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('[SW] Error al registrar service worker:', err);
      });
    });
  }
})();
