/**
 * Capas que se abren encima del chat (menú lateral, menú de un mensaje, mensaje en grande).
 * Cada capa agrega una entrada al historial, así el botón Atrás de Android (y del navegador)
 * cierra la capa de arriba en vez de salir de la app.
 */
const layers = [];
let ignorePop = 0;

export function hasOpenLayer() {
  return layers.length > 0;
}

export function isLayerOpen(node) {
  return layers.some((l) => l.node === node);
}

export function openLayer(node, onClose) {
  if (!node) return;
  node.hidden = false;
  layers.push({ node, onClose });
  try { history.pushState({ bhLayer: layers.length }, ''); } catch (_) {}
}

export function closeTopLayer(fromPop = false) {
  const top = layers.pop();
  if (!top) return;
  top.node.hidden = true;
  if (top.onClose) top.onClose();
  if (!fromPop) {
    ignorePop++;
    try { history.back(); } catch (_) { ignorePop--; }
  }
}

/** Cambia la capa de arriba por otra sin tocar el historial. */
export function swapTopLayer(node, onClose) {
  const top = layers[layers.length - 1];
  if (!top) {
    openLayer(node, onClose);
    return;
  }
  top.node.hidden = true;
  if (top.onClose) top.onClose();
  layers[layers.length - 1] = { node, onClose };
  node.hidden = false;
}

export function setupLayers() {
  window.addEventListener('popstate', () => {
    if (ignorePop > 0) {
      ignorePop--;
      return;
    }
    if (layers.length) closeTopLayer(true);
  });
}
