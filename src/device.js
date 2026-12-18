/**
 * Detalles del teléfono: vibración corta y pantalla encendida mientras se dicta
 * o se muestra un mensaje en grande.
 */
import { state } from './state.js';

export function vibrate(pattern) {
  if (!state.settings || !state.settings.vibrate) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

let wakeLock = null;
let wakeWanted = 0;

/** Pide (on=true) o suelta (on=false) que la pantalla siga encendida. Se puede anidar. */
export async function keepAwake(on) {
  wakeWanted = Math.max(0, wakeWanted + (on ? 1 : -1));
  try {
    const api = typeof navigator !== 'undefined' ? navigator.wakeLock : null;
    if (wakeWanted > 0 && !wakeLock && api) {
      wakeLock = await api.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (wakeWanted === 0 && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch (_) {
    wakeLock = null;
  }
}

/** Al volver a la app, el sistema suelta el bloqueo: se pide de nuevo si aún hace falta. */
export function setupDevice() {
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeWanted > 0 && !wakeLock) {
      wakeWanted--;
      keepAwake(true);
    }
  });
}
