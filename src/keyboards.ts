import { CATEGORY_RE, isWhen, type When } from './feed';
import { STRINGS, isLang, type Lang } from './i18n';
import type { Category } from './models';
import type { Page } from './render';
export type Callback = { action: 'm'|'c'|'s'|'u'|'g'|'L'; lang: Lang } | { action: 'l'; lang: Lang; scope: string; page: number };
export type Button = { text: string; callback_data: string } | { text: string; url: string };
export interface Markup { inline_keyboard: Button[][] }
export function parseScope(scope: string): {when?: When; category?: string} | null {
  const value = scope.slice(2);
  if (scope.startsWith('w.') && isWhen(value)) return {when:value};
  if (scope.startsWith('c.') && CATEGORY_RE.test(value)) return {category:value};
  return null;
}
export const scopeWhen = (when: When): string => `w.${when}`;
export const scopeCategory = (slug: string): string => `c.${slug}`;
export function decodeCallback(data: unknown): Callback | null {
  if (typeof data !== 'string' || new TextEncoder().encode(data).length > 64) return null;
  const [action,lang,scope,page,...rest] = data.split(':');
  if (!isLang(lang) || rest.length) return null;
  if (['m','c','s','u','g','L'].includes(action) && scope === undefined) return { action: action as 'm', lang };
  if (action === 'l' && scope && parseScope(scope) && /^\d+$/.test(page ?? '') && Number(page) <= 10000) return {action,lang,scope,page:Number(page)};
  return null;
}
export function encodeCallback(callback: Callback): string {
  const data = callback.action === 'l' ? `l:${callback.lang}:${callback.scope}:${callback.page}` : `${callback.action}:${callback.lang}`;
  if (!decodeCallback(data)) throw new Error('Invalid callback');
  return data;
}
const button = (text: string, callback: Callback): Button => ({text,callback_data:encodeCallback(callback)});
export const menuOnlyKb = (lang: Lang): Markup => ({inline_keyboard:[[button(STRINGS[lang].menu,{action:'m',lang})]]});
export function menuKb(lang: Lang, subscribed: boolean): Markup {
  const s = STRINGS[lang], period = (when: When) => button(s.when[when],{action:'l',lang,scope:scopeWhen(when),page:0});
  return {inline_keyboard:[
    [period('today'),period('tomorrow')], [period('weekend'),period('week')],
    [button(s.categories,{action:'c',lang}),button(s.language,{action:'g',lang})],
    [button(subscribed ? s.unsubscribe : s.subscribe,{action:subscribed ? 'u' : 's',lang})],
  ]};
}
export function categoriesKb(lang: Lang, cats: Category[]): Markup {
  const buttons = cats.filter(c=>CATEGORY_RE.test(c.slug)).map(c=>button(c.label,{action:'l',lang,scope:scopeCategory(c.slug),page:0}));
  const rows: Button[][] = [];
  for(let i=0;i<buttons.length;i+=2) rows.push(buttons.slice(i,i+2));
  return {inline_keyboard:[...rows,...menuOnlyKb(lang).inline_keyboard]};
}
export function pagerKb(lang: Lang, scope: string, page: Page): Markup {
  const nav: Button[] = [], s = STRINGS[lang];
  if(page.hasPrev) nav.push(button(s.prev,{action:'l',lang,scope,page:page.page-1}));
  if(page.hasNext) nav.push(button(s.next,{action:'l',lang,scope,page:page.page+1}));
  return {inline_keyboard:[...(nav.length ? [nav] : []),...menuOnlyKb(lang).inline_keyboard]};
}
export function languageKb(): Markup {
  return {inline_keyboard:[(['ru','tk','en'] as Lang[]).map(lang=>button(STRINGS.ru.languageNames[lang],{action:'L',lang}))]};
}
export function channelKb(origin: string, lang: Lang): Markup {
  return {inline_keyboard:[[{text:STRINGS[lang].allEvents,url:`${origin}/${lang}`}]]};
}
