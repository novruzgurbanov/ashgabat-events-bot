import { dayOf, type Event, type Category } from './models';
export const TIME_ZONE = 'Asia/Ashgabat';
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
export function todayIn(now: Date): string {
  return dayFormatter.format(now);
}
const cmp = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
export function sortForDisplay(events: Event[], today: string): Event[] {
  const key = (e: Event): string[] => {
    const day = dayOf(e.start);
    return day < today ? ['1', dayOf(e.end ?? e.start), day, ''] :
      ['0', day, e.start_time_known && e.start.length > 10 ? e.start.slice(11).replace(/(?:Z|[+-]\d\d:\d\d)$/, '') : '99', day];
  };
  return [...events].sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) { const c = cmp(ka[i], kb[i]); if (c) return c; }
    return 0;
  });
}
export function collectCategories(events: Event[], limit = 12): Category[] {
  const cats = new Map<string, { category: Category; count: number }>();
  for (const { category } of events) {
    if (!category) continue;
    const found = cats.get(category.slug);
    if (found) found.count++; else cats.set(category.slug, { category, count: 1 });
  }
  return [...cats.values()].sort((a, b) => b.count - a.count || cmp(a.category.label, b.category.label)).slice(0, limit).map(c => c.category);
}
