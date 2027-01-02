import { en } from './en.mts';
import { ko } from './ko.mts';
export type Params = Record<string, string | number>;
export type Locale = 'en' | 'ko';
export type Key = keyof typeof en;
const T: Record<Locale, Record<Key, string>> = { en, ko };
let loc: Locale = 'en';
export const setLocale = (l: string | null | undefined): void => { loc = l?.toLowerCase().startsWith('ko') ? 'ko' : 'en'; if (typeof document !== 'undefined') document.documentElement.lang = loc; };
export const locale = (): Locale => loc;
/** Translate; a parameter that starts with @ is itself a key. Korean particles in the form 이(가) are resolved from the name before them. */
export function t(key: string, p?: Params): string {
  let s = (T[loc] as Record<string, string>)[key] ?? (en as Record<string, string>)[key] ?? key;
  if (p) s = s.replace(/\{(\w+)\}/g, (_, k: string) => { const v = p[k]; return typeof v === 'string' && v.startsWith('@') ? t(v.slice(1)) : String(v ?? ''); });
  return loc === 'ko' ? s.replace(/(\S)(은\(는\)|이\(가\)|을\(를\)|과\(와\)|아\(야\))/g, (_, c: string, j: string) => { const code = c.charCodeAt(0) - 0xac00, tail = code >= 0 && code < 11172 ? code % 28 > 0 : /[bcklmnpqtBCKLMNPQT0136-8]/.test(c); return c + (tail ? j[0] : j[2]); }) : s;
}
export function clockText(min: number): { h: string; m: string; ap: string } {
  const d = ((Math.floor(min) % 1440) + 1440) % 1440, h = Math.floor(d / 60); return { h: String(h % 12 || 12), m: String(d % 60).padStart(2, '0'), ap: t(h < 12 ? 'am' : 'pm') };
}
export const timeText = (min: number): string => { const c = clockText(min); return loc === 'ko' ? `${c.ap} ${c.h}:${c.m}` : `${c.h}:${c.m} ${c.ap}`; };
export function spanText(min: number): string {
  const n = Math.round(min / 5) * 5, h = Math.floor(n / 60), m = n % 60, parts: string[] = [];
  if (h) parts.push(t(h === 1 ? 'dur.h1' : 'dur.h', { n: h })); if (m) parts.push(t('dur.m', { n: m }));
  return t('dur.later', { d: parts.join(' ') });
}
