type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** Small element helper: h('button.round', { onclick }, 'text'). */
export function h<K extends keyof HTMLElementTagNameMap>(sel: K | `${K}.${string}`, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag) as HTMLElementTagNameMap[K]; if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener); else if (k === 'html') e.innerHTML = String(v); else e.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids) if (c) e.append(c); return e;
}
const P: Record<string, string> = {
  back: '<path d="M15 5l-7 7 7 7"/>', pause: '<path d="M9 5v14M15 5v14"/>', play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>', left: '<path d="M14 6l-6 6 6 6"/>', right: '<path d="M10 6l6 6-6 6"/>',
  paw: '<g fill="currentColor" stroke="none"><ellipse cx="6.2" cy="11" rx="1.9" ry="2.5"/><ellipse cx="10" cy="6.9" rx="2" ry="2.7"/><ellipse cx="14.2" cy="6.9" rx="2" ry="2.7"/><ellipse cx="17.9" cy="11" rx="1.9" ry="2.5"/><path d="M12 11.6c-2.6 0-5 2.9-5 5.2 0 1.7 1.300 2.400 2.700 2.400 1 0 1.500-.4 2.300-.4s1.300.4 2.300.4c1.400 0 2.700-.7 2.700-2.400 0-2.300-2.400-5.200-5-5.200z"/></g>',
  treat: '<path d="M7.200 8.800a2.300 2.300 0 1 0-3.100 2.900 2.300 2.300 0 1 0 2.900 3.100l9.800 0a2.300 2.300 0 1 0 2.900-3.100 2.300 2.300 0 1 0-3.100-2.900z" transform="rotate(-38 12 12)"/>',
  call: '<path d="M4 10v4h3l5 4V6L7 10zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.300 7.300 0 0 1 0 10.400"/>', center: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>', music: '<path d="M9 18V6l10-2v12"/><circle cx="6.800" cy="18" r="2.300"/><circle cx="16.800" cy="16" r="2.300"/>',
  camera: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13.200" r="3.300"/>', moon: '<path d="M19 14.500A7.800 7.800 0 0 1 9.500 5a7.800 7.800 0 1 0 9.500 9.500z"/>', view: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/><circle cx="12" cy="12" r="2.600"/>',
  stop: '<path d="M8.500 3.500h7l5 5v7l-5 5h-7l-5-5v-7z"/><path d="M9 9l6 6M15 9l-6 6"/>', shield: '<path d="M12 3.500l7 2.500v5.500c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6z"/>', bell: '<path d="M6 16.500h12l-1.500-2.500v-4a4.500 4.500 0 0 0-9 0v4zM10.300 19.500a1.800 1.800 0 0 0 3.400 0"/>',
  bolt: '<path d="M13 3L6 13.500h5L10 21l7.500-11H12z"/>', chart: '<path d="M5 19V11M12 19V5M19 19v-6"/>', battery: '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21.500 11.500v2"/>', route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3.500 3.500 0 0 0 0-7h-4a3.500 3.500 0 0 1 0-7h6" transform="translate(0 1)"/>',
  whistle: '<path d="M4 10h11l5-2v4h-3.200A5 5 0 1 1 7 12.500z"/>', stick: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3.200" fill="currentColor"/>', ff: '<path d="M4 6l8 6-8 6zM12 6l8 6-8 6z" fill="currentColor"/>', needle: '<path d="M12 3l6 16-6-3.500L6 19z" fill="currentColor" stroke="none"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', rotate: '<rect x="8" y="3" width="8" height="14" rx="1.800"/><path d="M4 15.500c.7 3 3.500 5 8 5M14 18l-2 2.500 2.300 1.700"/>',
};
export const icon = (n: string, size = 24): HTMLSpanElement => h('span.ic', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round">${P[n] ?? ''}</svg>` });
export const base = (p: string): string => new URL(p, document.baseURI).href;
