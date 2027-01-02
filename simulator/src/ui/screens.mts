import type { Report } from '../sim/history.mts';
import { t, timeText, Params } from '../i18n/index.mts';
import { base, h, icon } from './dom.mts';
export type EnvId = 'apartment' | 'mansion';
const poster = (e: EnvId): string => base(`media/${e}.webp`);
/** Two full-height scenes to choose from, moving slowly. */
export function selection(o: { start(e: EnvId, guided: boolean): void; exit: (() => void) | null }): { el: HTMLElement; stop(): void } {
  const vids: HTMLVideoElement[] = [];
  const card = (e: EnvId, k: 'a' | 'm'): HTMLElement => {
    const v = h('video', { muted: true, loop: true, playsinline: true, preload: 'auto', tabindex: '-1', 'aria-hidden': 'true' }); v.muted = true; v.addEventListener('playing', () => v.classList.add('on')); v.addEventListener('error', () => v.remove()); const src = h('source', { src: base(`media/${e}.mp4`), type: 'video/mp4' }); src.addEventListener('error', () => v.remove()); v.append(src);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) { vids.push(v); void v.play().catch(() => { /* the still picture stays */ }); }
    return h('article', { class: `card ${k}`, 'data-env': e }, h('img.bg', { src: poster(e), alt: '' }), vids.includes(v) && v, h('div.fx'), h('div.shade'), h('div.body', null, h('h2', null, t(`sel.${k}.t`)), h('p', null, t(`sel.${k}.d`)), h('small', null, k === 'm' ? t('sel.fiction') : `${t('sel.a.dogs')}. ${t('sel.time')}.`),
      h('div.row', null, h('button.btn.solid', { 'data-start': e, onclick: () => o.start(e, true) }, t('sel.start')), h('button.btn', { 'data-free': e, onclick: () => o.start(e, false) }, t('sel.free')))));
  };
  const el = h('main.sel.fill', null, h('header', null, o.exit && h('button.round', { 'aria-label': t('sel.back'), onclick: o.exit }, icon('back')), h('div.tt', null, h('h1', null, t('sel.title')), h('p', null, t('sel.sub'))), h('span.simtag', null, t('sim'))), h('section.cards', null, card('apartment', 'a'), card('mansion', 'm')));
  return { el, stop: () => { vids.forEach((v) => { v.pause(); v.removeAttribute('src'); v.replaceChildren(); v.load(); }); el.remove(); } };
}
export function loading(e: EnvId, back: () => void): { el: HTMLElement; step(k: number): void; done(): void } {
  const i = h('i'), el = h('div.load.fill', null, h('img.bg', { src: poster(e), alt: '' }), h('button.btn.plain', { onclick: back }, icon('back'), t('sel.back')), h('div.in', { role: 'status' }, h('p', null, t('load', { place: e === 'mansion' ? '@load.m' : '@load.a' })), h('div.bar', null, i)));
  return { el, step: (k) => { i.style.transform = `scaleX(${Math.max(0.03, k)})`; }, done: () => { el.classList.add('out'); setTimeout(() => el.remove(), 750); } };
}
export function message(retry: () => void, back: () => void): HTMLElement { return h('div.msg.fill', { role: 'alert' }, h('h2', null, t('err.t')), h('p', null, t('err.b')), h('div.row', null, h('button.btn.solid', { onclick: retry }, t('err.retry')), h('button.btn', { onclick: back }, t('sel.back')))); }
const span = (m: number): string => { const H = Math.floor(m / 60), M = Math.round(m % 60); return H && M ? t('hm', { h: H, m: M }) : H ? t('h', { n: H }) : t('min', { n: M }); };
/** Built only from the history the simulation recorded. */
export function report(r: Report, night: boolean, close: () => void): HTMLElement {
  const dog = (d: Report['dogs'][0]): HTMLElement => { const all = Math.max(1, d.rest + d.active); const bits = [d.tricks ? `${t('rep.tricks')} ${d.tricks}${d.best ? ` (${t(`cue.${d.best}`)})` : ''}` : '', `${t('rep.treats')} ${d.treats}`, d.barkMoments ? `${t('rep.barks')} ${t('rep.barks.n', { n: d.barkMoments })}` : ''].filter(Boolean);
    return h('div.dogr', null, h('img.av', { src: base(`media/av_${d.id}.webp`), alt: '' }), h('b', null, d.name), h('div.rb', null, h('i', { style: `width:${(d.rest / all) * 100}%` }), h('i', { style: `width:${(d.active / all) * 100}%` })), h('p', null, `${t('rep.rest')} ${span(d.rest)}, ${t('rep.active')} ${span(d.active)}. ${bits.join(', ')}.`)); };
  const row = (k: string, v: string | number): Node[] => [h('span', null, t(k)), h('b', null, String(v))]; const loc = (p?: Params): Params | undefined => p;
  return h('section.panel.rep', { role: 'dialog', 'aria-label': t(night ? 'rep.t2' : 'rep.t') }, h('div.hd', null, h('h2', null, t(night ? 'rep.t2' : 'rep.t')), h('span', null, `${timeText(r.from)} – ${timeText(r.to)}`)),
    h('div.cols', null, h('div', null, h('div.lg', null, h('span', null, h('i'), t('rep.rest')), h('span', null, h('i'), t('rep.active'))), ...r.dogs.map(dog)),
      h('div', null, h('div.tot', null, ...row('rep.calmed', r.calmed), ...row('rep.sessions', r.sessions), ...row('rep.left', r.treatsLeft), ...row('rep.batt', `${r.battery}%`)), h('ul.feed', { 'aria-label': t('rep.feed') }, ...[...r.feed].reverse().slice(0, 14).map((f) => h('li', null, h('time', null, timeText(f.at)), h('span', null, t(f.key, loc(f.p)))))))),
    h('div.ft', null, h('small', null, t('rep.note')), h('button.btn.solid', { 'data-done': '', onclick: close }, t('rep.done'))));
}
export interface MenuOpts { guided: boolean; finished: boolean; sound: boolean; time: boolean; quality: string; resume(): void; skip(): void; restart(): void; free(): void; guide(): void; env(): void; exit: (() => void) | null; setSound(v: boolean): void; setTime(v: boolean): void; setQuality(q: string): void; report(): void; night: boolean }
export function menu(o: MenuOpts): HTMLElement {
  const it = (ic: string, k: string, f: () => void, id: string): HTMLElement => h('button.it', { onclick: f, 'data-it': id }, icon(ic, 22), h('span.w', null, t(k)));
  const sw = (k: string, v: boolean, f: (v: boolean) => void): HTMLElement => { const e = h('button.it', { role: 'switch', 'aria-checked': String(v), onclick: () => { v = !v; e.setAttribute('aria-checked', String(v)); f(v); } }, h('span.w', null, t(k)), h('span.sw')); return e; };
  const seg = h('div.seg', { role: 'group' }, ...['auto', 'low', 'medium', 'high'].map((q) => { const e = h('button', { class: q === o.quality ? 'sel1' : '', onclick: () => { [...seg.children].forEach((c) => c.classList.remove('sel1')); e.classList.add('sel1'); o.setQuality(q); } }, t(`q.${q}`)); return e; }));
  return h('section.panel.menu', { role: 'dialog', 'aria-label': t('menu.t') }, h('div.hd', null, h('h2', null, t('menu.t')), h('button.btn.solid', { 'data-it': 'resume', onclick: o.resume }, icon('play', 20), t('resume'))),
    h('div.g', null, o.guided ? it('ff', 'menu.skip', o.skip, 'skip') : it('play', 'menu.guided', o.guide, 'guide'), it('rotate', 'menu.restart', o.restart, 'restart'), o.guided ? it('stick', 'menu.free', o.free, 'free') : null, it('chart', o.night ? 'rep.t2' : 'rep.t', o.report, 'report'), it('view', 'menu.env', o.env, 'env'), sw('menu.sound', o.sound, o.setSound), o.guided ? null : sw('menu.time', o.time, o.setTime), o.exit && it('close', 'exit', o.exit, 'exit')),
    h('div.it', null, h('span.w', null, t('menu.quality')), seg), h('p.note', null, t('menu.about')));
}
export function ending(env: EnvId, r: Report, o: { cta(): void; free(): void; other(): void; again(): void }): HTMLElement {
  const k = env === 'mansion' ? 'm' : 'a', tricks = r.dogs.reduce((a, d) => a + d.tricks, 0);
  return h('div.end.fill', { role: 'dialog', 'aria-label': t(`end.${k}`) }, h('img.lg0', { src: base('brand/logo.png'), alt: 'WIM-Z' }), h('h2', null, t(`end.${k}`)), h('p', null, t(`end.${k}.b`)), k === 'a' ? h('p', null, ([['quiet', r.calmed], ['tricks', tricks], ['treats', r.treatsGiven]] as const).map(([w, n]) => t(n === 1 ? `end.s.${w}.1` : `end.s.${w}`, { n })).join(', ')) : null,
    h('div.row', null, h('button.btn.gold', { 'data-cta': '', onclick: o.cta }, t('end.cta')), h('button.btn', { 'data-free': '', onclick: o.free }, t('end.free')), h('button.btn', { 'data-other': '', onclick: o.other }, t(`end.other.${k}`)), h('button.btn.plain', { onclick: o.again }, t('end.again'))));
}
