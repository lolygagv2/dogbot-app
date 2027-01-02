/**
 * Analytics interface. The simulator only ever calls track(); nothing leaves
 * the device unless the page that embeds it installs a sink on purpose.
 */
export type AnalyticsEvent =
  | { name: 'demo_open' } | { name: 'demo_start'; env: string; mode: 'guided' | 'free' } | { name: 'scene_complete'; env: string; scene: string; seconds: number; skipped: boolean }
  | { name: 'demo_finish'; env: string; seconds: number; skipped: number } | { name: 'demo_exit'; env: string; scene: string | null } | { name: 'cta' } | { name: 'load'; env: string; ms: number } | { name: 'error'; where: string };
export interface AnalyticsSink { track(e: AnalyticsEvent): void }
/** Keeps the last events in memory, for tests and for the debug panel. */
export class LocalAnalytics implements AnalyticsSink { readonly events: AnalyticsEvent[] = []; private next: AnalyticsSink | null; constructor(next: AnalyticsSink | null = null) { this.next = next; } track(e: AnalyticsEvent): void { this.events.push(e); if (this.events.length > 200) this.events.shift(); this.next?.track(e); } }
