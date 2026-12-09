/**
 * Roda no MAIN world: só aqui `el.CodeMirror` (expando da página) é visível.
 * O content script (isolated world) se comunica via CustomEvent no próprio elemento.
 */
(() => {
  if (window.__cmrBridgeInstalled) return;
  window.__cmrBridgeInstalled = true;

  document.addEventListener('cmr:resize', (event) => {
    const el = event.target;
    const height = Number(event.detail);
    const instance = el && el.CodeMirror;
    if (!instance || !Number.isFinite(height)) return;

    instance.setSize(null, height);
    instance.refresh();
  }, true);
})();
