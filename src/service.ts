import { FeedUnavailable, type Feed } from './feed';
import { STRINGS, type Lang } from './i18n';
import { menuKb, menuOnlyKb, pagerKb, categoriesKb, languageKb, parseScope, type Markup } from './keyboards';
import { sortForDisplay, collectCategories, todayIn } from './ordering';
import { renderPage } from './render';
export interface View {text:string;markup:Markup}
export const menuView = (lang: Lang, subscribed: boolean): View => ({text:STRINGS[lang].welcome,markup:menuKb(lang,subscribed)});
export const languageView = (lang: Lang): View => ({text:STRINGS[lang].pickLanguage,markup:languageKb()});
const errorView = (lang: Lang): View => ({text:STRINGS[lang].error,markup:menuOnlyKb(lang)});
export async function listView(feed: Feed, scope: string, page: number, lang: Lang, now: Date): Promise<View> {
  const parsed = parseScope(scope);
  if (!parsed) return errorView(lang);
  try {
    const result = await feed.getEvents({...parsed,lang});
    const events = sortForDisplay(result.events,todayIn(now));
    const title = parsed.when ? STRINGS[lang].when[parsed.when] : events[0]?.category?.label ?? STRINGS[lang].category;
    const rendered = renderPage(events,{title,page,lang,now,origin:feed.origin,stale:result.stale});
    return {text:rendered.text,markup:pagerKb(lang,scope,rendered)};
  } catch (e) {
    if (!(e instanceof FeedUnavailable)) throw e;
    console.warn('List feed unavailable'); return errorView(lang);
  }
}
export async function categoriesView(feed: Feed, lang: Lang): Promise<View> {
  try {
    const result = await feed.getEvents({lang}), cats = collectCategories(result.events);
    const s = STRINGS[lang];
    const text = cats.length ? s.pickCategory : s.noCategories;
    return {text:text + (result.stale ? `\n\n${s.stale}` : ''),markup:cats.length ? categoriesKb(lang,cats) : menuOnlyKb(lang)};
  } catch (e) {
    if (!(e instanceof FeedUnavailable)) throw e;
    console.warn('Categories feed unavailable'); return errorView(lang);
  }
}
