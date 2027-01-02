/**
 * Browsers only send a click for a finger that is alone on the glass, so Treat
 * or Talk would do nothing while the other thumb is driving. This sends the
 * click for a tap that shared the screen with another finger.
 */
export const multitouch = (root: HTMLElement): void => {
  const down = new Map<number, { el: Element; x: number; y: number; shared: boolean }>(); let sent: { el: Element; at: number } | null = null;
  const button = (e: Event): Element | null => (e.target instanceof Element ? e.target.closest('button') : null);
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return; if (e.isPrimary) down.clear(); // a lost "up" must not count as a finger
    const shared = down.size > 0; for (const d of down.values()) d.shared = true; down.set(e.pointerId, { el: button(e) ?? root, x: e.clientX, y: e.clientY, shared });
  }, true);
  root.addEventListener('pointercancel', (e) => { down.delete(e.pointerId); }, true);
  root.addEventListener('pointerup', (e) => {
    const d = down.get(e.pointerId); down.delete(e.pointerId); if (!d?.shared || d.el === root || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 24) return;
    sent = { el: d.el, at: e.timeStamp }; d.el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  }, true);
  root.addEventListener('click', (e) => { if (e.isTrusted && sent && button(e) === sent.el && e.timeStamp - sent.at < 500) { sent = null; e.stopImmediatePropagation(); e.preventDefault(); } }, true); // the browser did send one after all
};
