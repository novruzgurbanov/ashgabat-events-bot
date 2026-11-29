import { isRecord, parseEvent, type Event } from './models';
import { isLang, type Lang } from './i18n';
export const WHEN_VALUES = ['today', 'tomorrow', 'weekend', 'week', 'nextweek'] as const;
export type When = typeof WHEN_VALUES[number];
export const CATEGORY_RE = /^[a-z0-9_-]{1,40}$/;
export const isWhen = (v: unknown): v is When => typeof v === 'string' && (WHEN_VALUES as readonly string[]).includes(v);
export interface Query { when?: string; category?: string; lang: Lang }
export interface FeedResult { events: Event[]; stale: boolean }
export interface Feed { origin: string; getEvents(query: Query): Promise<FeedResult> }
export class FeedUnavailable extends Error { constructor() { super('Feed unavailable'); } }
interface Options {
  limit?: number; maxPages?: number; ttlMs?: number; maxCacheEntries?: number;
  fetch?: typeof globalThis.fetch; now?: () => number;
}
const cache = new Map<string, { events: Event[]; at: number }>();
const inFlight = new Map<string, Promise<FeedResult>>();
const cooldowns = new Map<string, number>();
export async function readBody(response: Response | Request, max: number): Promise<string> {
  if (Number(response.headers.get('content-length')) > max) { await response.body?.cancel(); throw new RangeError('Body too large'); }
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new RangeError('Body too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  return new TextDecoder().decode(bytes);
}
export function parsePage(raw: unknown): { events: Event[]; cursor: string | null } {
  if (!isRecord(raw) || !Array.isArray(raw.events) || raw.error) throw new FeedUnavailable();
  const events: Event[] = [];
  for (const item of raw.events) {
    const event = parseEvent(item);
    if (event) events.push(event);
    else console.warn('Invalid event id', isRecord(item) && typeof item.id === 'string' ? item.id : null);
  }
  const cursor = typeof raw.next_cursor === 'string' || typeof raw.next_cursor === 'number' ? String(raw.next_cursor).trim() || null : null;
  return { events, cursor };
}
export function firstOfSeries(events: Event[]): Event[] {
  const seen = new Set<string>();
  return events.filter(e => {
    if (!e.series_key) return true;
    if (seen.has(e.series_key)) return false;
    seen.add(e.series_key); return true;
  });
}
export class FeedClient implements Feed {
  readonly origin: string;
  private readonly options: Required<Options>;
  constructor(private readonly url: string, options: Options = {}) {
    const u = new URL(url);
    if (u.protocol !== 'https:') throw new Error('Feed URL must use https');
    this.origin = u.origin;
    this.options = { limit: 100, maxPages: 5, ttlMs: 300_000, maxCacheEntries: 256, fetch: globalThis.fetch, now: Date.now, ...options };
    this.options.limit = Math.max(1, Math.min(100, this.options.limit));
    this.options.maxPages = Math.max(1, Math.min(5, this.options.maxPages));
    this.options.maxCacheEntries = Math.max(1, Math.min(256, this.options.maxCacheEntries));
  }
  async getEvents(query: Query): Promise<FeedResult> {
    if (query.when !== undefined && !isWhen(query.when)) throw new Error('Invalid when');
    if (query.category !== undefined && (typeof query.category !== 'string' || !CATEGORY_RE.test(query.category))) throw new Error('Invalid category');
    if (!isLang(query.lang)) throw new Error('Invalid lang');
    const key = `${this.url}|${query.when ?? ''}|${query.category ?? ''}|${query.lang}`;
    const cached = cache.get(key);
    const o = this.options;
    if (cached && o.now() - cached.at < o.ttlMs) return { events: cached.events, stale: false };
    const current = inFlight.get(key);
    if (current) return current;
    const pending = (async (): Promise<FeedResult> => {
      try {
        if ((cooldowns.get(this.url) ?? 0) > o.now()) throw new FeedUnavailable();
        const events = await this.fetchAll(query);
        cache.delete(key);
        while (cache.size >= o.maxCacheEntries) cache.delete(cache.keys().next().value!);
        cache.set(key, { events, at: o.now() });
        return { events, stale: false };
      } catch {
        if (cached) { console.warn('Feed unavailable; serving cached events'); return { events: cached.events, stale: true }; }
        throw new FeedUnavailable();
      }
    })();
    inFlight.set(key, pending);
    try { return await pending; } finally { inFlight.delete(key); }
  }
  private async fetchAll(query: Query): Promise<Event[]> {
    const events: Event[] = [], seen = new Set<string>();
    let cursor: string | null = null;
    for (let page = 0; page < this.options.maxPages; page++) {
      const url = new URL(this.url);
      url.search = '';
      if (query.when) url.searchParams.set('when', query.when);
      if (query.category) url.searchParams.set('category', query.category);
      url.searchParams.set('lang', query.lang);
      url.searchParams.set('limit', String(this.options.limit));
      if (cursor) url.searchParams.set('cursor', cursor);
      const res = await this.options.fetch(url.toString(), {
        redirect: 'follow', signal: AbortSignal.timeout(10_000),
        headers: { Accept: 'application/json', 'User-Agent': 'AshgabatEventsBot/2.0 (+https://www.ashgabatevents.com)' },
      });
      if (res.url && new URL(res.url).origin !== this.origin) { await res.body?.cancel(); throw new FeedUnavailable(); }
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) {
          const value = res.headers.get('retry-after');
          const seconds = value && /^\d+$/.test(value) ? Math.min(600, Number(value)) : 60;
          if (cooldowns.size >= 256) cooldowns.delete(cooldowns.keys().next().value!);
          cooldowns.set(this.url, this.options.now() + seconds * 1000);
        }
        await res.body?.cancel(); throw new FeedUnavailable();
      }
      const parsed = parsePage(JSON.parse(await readBody(res, 5 * 1024 * 1024)));
      events.push(...parsed.events); cursor = parsed.cursor;
      if (!cursor) break;
      if (seen.has(cursor)) { console.warn('Feed cursor loop; stopped'); break; }
      seen.add(cursor);
    }
    return firstOfSeries(events);
  }
}
