import './ui/styles.css';
import { AnalyticsSink, LocalAnalytics } from './analytics/analytics.mts';
import { Session, Prefs, SessionHost } from './app/session.mts';
import { Audio } from './audio/audio.mts';
import { HostBridge } from './bridge/bridge.mts';
import { setLocale } from './i18n/index.mts';
import { multitouch } from './ui/multitouch.mts';
import { EnvId, selection } from './ui/screens.mts';
/**
 * Entry page. Query: lang=en|ko, env=apartment|mansion (start at once), mode=free,
 * embed=1 (only the camera picture, for the app's home screen),
 * q=low|medium|high, seed=n, mute=1, perf=1, cta=<path or https url for websites>.
 */
const q = new URLSearchParams(location.search), app = document.getElementById('app')!; setLocale(q.get('lang') ?? navigator.language); multitouch(app);
const bridge = new HostBridge(), audio = new Audio(); const analytics = new LocalAnalytics({ track: (event) => { bridge.send({ t: 'analytics', event }); (window as unknown as { wimzAnalytics?: AnalyticsSink }).wimzAnalytics?.track(event); } });
const qq = q.get('q'), prefs: Prefs = { sound: q.get('mute') !== '1', quality: qq === 'low' || qq === 'medium' || qq === 'high' ? qq : 'auto', seed: Number(q.get('seed')) || 1 + Math.floor(Math.random() * 1e6), perf: q.get('perf') === '1', embed: q.get('embed') === '1' }; audio.enabled = prefs.sound; audio.theme = !prefs.embed;
let session: Session | null = null, pick: ReturnType<typeof selection> | null = null; const exit = bridge.hosted ? (): void => { clear(); bridge.send({ t: 'exit' }); } : null;
function clear(): void { session?.dispose(); session = null; pick?.stop(); pick = null; app.replaceChildren(); }
function toSelection(): void { clear(); pick = selection({ start: play, exit }); app.append(pick.el); }
function play(env: EnvId, guided: boolean): void { audio.unlock(); clear(); const s = (session = new Session(env, guided, host)); app.append(s.el); void s.start(); }
const host: SessionHost = { bridge, audio, analytics, toSelection: () => toSelection(), play, exit, prefs, cta: () => { analytics.track({ name: 'cta' }); if (bridge.hosted) bridge.send({ t: 'cta' }); else window.open(safe(q.get('cta')) ?? 'https://wimzai.com', '_blank', 'noopener'); } };
/** Only ordinary web addresses may be opened. */
function safe(u: string | null): string | null { if (!u) return null; try { const x = new URL(u, location.href); return x.protocol === 'https:' || x.origin === location.origin ? x.href : null; } catch { return null; } }
bridge.onMessage = (m) => {
  if (m.t === 'lifecycle') session?.setHidden(m.state === 'paused'); else if (m.t === 'back') { if (session) session.back(); else exit?.(); }
  else if (m.t === 'sound') { prefs.sound = m.on === true; audio.unlock(); audio.setEnabled(prefs.sound); } else if (m.t === 'locale') setLocale(m.locale); else if (m.t === 'insets') { const r = document.documentElement.style; for (const [k, v] of [['--st', m.top], ['--sr', m.right], ['--sb', m.bottom], ['--sl', m.left]] as const) if (Number.isFinite(v)) r.setProperty(k, `${v}px`); }
};
addEventListener('pointerdown', () => audio.unlock(), { capture: true }); addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault()); addEventListener('pagehide', () => session?.dispose());
addEventListener('pageshow', (e) => { if (e.persisted) toSelection(); });
Object.assign(window, { wimz: { get session() { return session; }, analytics, audio, perf: () => session?.view?.perf() ?? null } });
const env = q.get('env'); if (env === 'apartment' || env === 'mansion') play(env, q.get('mode') !== 'free'); else toSelection(); bridge.send({ t: 'ready' });
