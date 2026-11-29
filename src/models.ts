export interface Category { slug: string; label: string }
export interface Venue { name: string | null; address: string | null; text: string | null }
export interface Price { kind: string; is_free: boolean; amount: number | null; currency: string | null; text: string }
export interface Event {
  id: string; title: string; summary: string | null; start: string; start_time_known: boolean;
  end: string | null; end_time_known: boolean | null; date_text: string; time_text: string;
  venue: Venue | null; category: Category | null; price: Price | null; image_url: string | null;
  url: string; series_key: string | null; updated_at: string | null;
}
export function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
const nullableString = (v: unknown): v is string | null | undefined => v == null || typeof v === 'string';
export const dayOf = (s: string): string => s.slice(0, 10);
export const instantOf = (s: string): Date | null => s.length === 10 ? null : new Date(s);
function validWhen(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(v)) return false;
  const day = dayOf(v);
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day && Number.isFinite(new Date(v).getTime());
}
export function parseEvent(raw: unknown): Event | null {
  if (!isRecord(raw)) return null;
  const r = raw;
  for (const k of ['id', 'title', 'date_text', 'time_text', 'url']) if (typeof r[k] !== 'string') return null;
  if (!r.id || !r.title || !validWhen(r.start) || typeof r.start_time_known !== 'boolean' ||
      (r.end != null && !validWhen(r.end)) || (r.end_time_known != null && typeof r.end_time_known !== 'boolean')) return null;
  for (const k of ['summary', 'image_url', 'series_key', 'updated_at']) if (!nullableString(r[k])) return null;
  let category: Category | null = null;
  if (r.category !== null) {
    if (!isRecord(r.category) || typeof r.category.slug !== 'string' || typeof r.category.label !== 'string') return null;
    category = { slug: r.category.slug, label: r.category.label };
  }
  let venue: Venue | null = null;
  if (r.venue != null) {
    const v = r.venue;
    if (!isRecord(v) || !['name', 'address', 'text'].every(k => nullableString(v[k]))) return null;
    venue = { name: v.name as string ?? null, address: v.address as string ?? null, text: v.text as string ?? null };
  }
  let price: Price | null = null;
  if (r.price != null) {
    const p = r.price;
    if (!isRecord(p) || typeof p.kind !== 'string' || typeof p.text !== 'string' ||
        (p.is_free != null && typeof p.is_free !== 'boolean') || !nullableString(p.currency) ||
        (p.amount != null && (typeof p.amount !== 'number' || !Number.isFinite(p.amount)))) return null;
    price = { kind: p.kind, text: p.text, is_free: p.is_free as boolean ?? false, amount: p.amount as number ?? null, currency: p.currency as string ?? null };
  }
  return {
    id: r.id as string, title: r.title as string, summary: r.summary as string ?? null,
    start: r.start, start_time_known: r.start_time_known, end: r.end as string ?? null,
    end_time_known: r.end_time_known as boolean ?? null, date_text: r.date_text as string, time_text: r.time_text as string,
    category, venue, price, image_url: r.image_url as string ?? null, url: r.url as string,
    series_key: r.series_key as string ?? null, updated_at: r.updated_at as string ?? null,
  };
}
