import { expect, it, vi } from 'vitest';
import { menuView, languageView, listView, categoriesView } from '../src/service';
import { STRINGS, langFromCode, type Lang } from '../src/i18n';
import { FeedUnavailable } from '../src/feed';
import { events, now, origin } from './helpers';
it('builds localized menus, lists, categories, error and stale views with Python ordering', async () => {
  for(const lang of ['ru','tk','en'] as Lang[]) {
    const s=STRINGS[lang], feed={origin,getEvents:vi.fn(async()=>({events,stale:false}))};
    expect(menuView(lang,true).text).toBe(s.welcome); expect(languageView(lang).text).toBe(s.pickLanguage);
    const first=await listView(feed,'w.week',0,lang,now), second=await listView(feed,'w.week',1,lang,now);
    expect(first.text).toContain(`<b>${s.when.week}</b>`); expect(first.text).not.toContain(events[0].title); expect(second.text).toContain(events[0].title);
    expect(feed.getEvents.mock.calls[0]).toEqual([{when:'week',lang}]);
    expect((await categoriesView(feed,lang)).text).toBe(s.pickCategory);
    expect((await listView({...feed,getEvents:async()=>({events:[events[0]],stale:true})},'c.workshops',0,lang,now)).text).toContain(s.stale);
    expect((await listView({...feed,getEvents:async()=>({events:[{...events[0],category:null}],stale:false})},'c.workshops',0,lang,now)).text).toContain(`<b>${s.category}</b>`);
    feed.getEvents.mockClear(); expect((await listView(feed,'w.yesterday',0,lang,now)).text).toBe(s.error); expect(feed.getEvents).not.toHaveBeenCalled();
    const empty={origin,getEvents:async()=>({events:[],stale:false})};
    expect((await categoriesView(empty,lang)).text).toBe(s.noCategories);
    const fail={origin,getEvents:async()=>{throw new FeedUnavailable();}};
    expect((await categoriesView(fail,lang)).text).toBe(s.error); expect((await listView(fail,'w.today',0,lang,now)).text).toBe(s.error);
  }
  expect(['tk-TM','en-US','ru','de'].map(langFromCode)).toEqual(['tk','en','ru','ru']);
});
