import { dayOf, instantOf, type Event } from './models';
import { todayIn } from './ordering';
import { STRINGS, type Lang } from './i18n';
export const DANGEROUS_CHARS = /[\u202a-\u202e\u2066-\u2069\x00-\x08\x0b\x0c\x0e-\x1f\u200b\u2060\ufeff]/g;
export const PER_PAGE = 5;
export function cut(text: string, limit: number): string {
  const cleaned = text.replace(DANGEROUS_CHARS, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(cleaned);
  return chars.length <= limit ? cleaned : chars.slice(0, limit - 1).join('').trimEnd() + '…';
}
export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function safeUrl(raw: string, origin: string, lang: Lang): string {
  const fallback = `${origin}/${lang}`;
  const value = raw.trim().slice(0, 512);
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : value.startsWith('//') ? value : `${origin}/${value.replace(/^\//, '')}`;
    const u = new URL(candidate);
    if (u.protocol === 'https:' && u.host === new URL(origin).host && !u.username && !u.password) return u.href;
  } catch { /* Fall back to the language landing page. */ }
  return fallback;
}
export interface RenderOptions { lang: Lang; now: Date; origin: string }
export function renderEvent(e: Event, options: RenderOptions): string {
  const { lang, now, origin } = options, s = STRINGS[lang];
  const start = instantOf(e.start);
  const started = start ? e.start_time_known && start.getTime() <= now.getTime() : dayOf(e.start) < todayIn(now);
  const lines = [`<b>${escapeHtml(cut(e.title, 120))}</b>`];
  if (started) lines.push(s.started);
  const date = cut(e.date_text, 80) + (e.start_time_known && e.time_text ? `, ${cut(e.time_text, 30)}` : '');
  lines.push(`🗓 ${escapeHtml(date)}`);
  const venue = e.venue?.text || e.venue?.name;
  if (venue?.trim()) lines.push(`📍 ${escapeHtml(cut(venue, 100))}`);
  lines.push(`💰 ${escapeHtml(cut(e.price?.text?.trim() || s.priceUnknown, 60))}`);
  const link = (url: string) => `<a href="${escapeHtml(url).replace(/"/g, '&quot;')}">${s.details}</a>`;
  let card = [...lines, link(safeUrl(e.url, origin, lang))].join('\n');
  // Bound escaped HTML too; a URL full of ampersands can expand fivefold.
  if (card.length > 4096) card = [...lines, link(`${origin}/${lang}`)].join('\n');
  return card;
}
export class Page {
  constructor(readonly text: string, readonly page: number, readonly pages: number) {}
  get hasPrev(): boolean { return this.page > 0; }
  get hasNext(): boolean { return this.page < this.pages - 1; }
}
export interface PageOptions extends RenderOptions { title: string; page?: number; perPage?: number; stale?: boolean }
export function renderPage(events: Event[], options: PageOptions): Page {
  const { title, stale = false, lang } = options, s = STRINGS[lang];
  let head = `<b>${escapeHtml(cut(title, 120))}</b>`;
  if (!events.length) return new Page([head, s.empty, ...(stale ? [s.stale] : [])].join('\n\n'), 0, 1);
  const perPage = Math.max(1, Math.floor(options.perPage ?? PER_PAGE));
  const pages = Math.ceil(events.length / perPage), page = Math.max(0, Math.min(Math.floor(options.page ?? 0), pages - 1));
  head += `\n${s.found}: ${events.length}` + (pages > 1 ? ` · ${s.page} ${page + 1}/${pages}` : '');
  const parts: string[] = [head, ...(stale ? [s.stale] : [])];
  for (const e of events.slice(page * perPage, (page + 1) * perPage)) {
    const card = renderEvent(e, options);
    if ([...parts, card].join('\n\n').length > 4096) break;
    parts.push(card);
  }
  return new Page(parts.join('\n\n'), page, pages);
}
export function renderDigest(events: Event[], options: PageOptions): string {
  const s = STRINGS[options.lang];
  const parts: string[] = [`<b>${escapeHtml(cut(options.title, 120))}</b>`, ...(options.stale ? [s.stale] : [])];
  let count = 0;
  for (const e of events) {
    const card = renderEvent(e, options), remaining = events.length - count - 1;
    const footer = remaining ? [s.more.replace('{n}', String(remaining))] : [];
    if ([...parts, card, ...footer].join('\n\n').length > 4096) break;
    parts.push(card); count++;
  }
  if (count < events.length) parts.push(s.more.replace('{n}', String(events.length - count)));
  return parts.join('\n\n');
}
