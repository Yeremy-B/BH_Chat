// Debe ir primero: en la app Android sustituye la Web Speech API por los motores nativos
import { isNativeApp } from './native-bridge.js';
// Tipografías dentro del build para que la app funcione sin conexión
import '@fontsource/bricolage-grotesque/latin-600.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import './style.css';
import { startApp } from './app.js';

startApp();

// En la app Android los archivos ya van dentro del APK: no hace falta Service Worker
if ('serviceWorker' in navigator && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] No se pudo registrar:', err);
    });
  });
}
