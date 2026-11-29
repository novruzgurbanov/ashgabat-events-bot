import { expect, it } from 'vitest';
import fixture from './fixtures/events.json';
import { parseEvent } from '../src/models';
import { renderEvent, renderPage, renderDigest } from '../src/render';
import { STRINGS, type Lang } from '../src/i18n';
const events = fixture.events.map(e => parseEvent(e)!);
const origin = 'https://www.ashgabatevents.com', now = new Date('2026-10-08T12:00:00+05:00');
it('renders safe localized HTML, started labels, bounded cards, pages and channel digests', () => {
  for (const lang of ['ru','tk','en'] as Lang[]) {
    const options = { origin, now, lang }, s = STRINGS[lang];
    const text = renderEvent({...events[1],title:'<script>A & B</script>\u202e\u200b\u200d',price:null,venue:null},options);
    expect(text).toContain('<b>&lt;script&gt;A &amp; B&lt;/script&gt;\u200d</b>');
    expect(text).toContain(s.priceUnknown); expect(text).not.toContain('📍');
    expect(renderEvent(events[0],options)).toContain(s.started);
    expect(renderEvent(events[0],options)).not.toContain('Время не указано');
    expect(renderEvent(events[1],options)).not.toContain(s.started);
    expect(renderEvent({...events[1],start:'2026-10-08T12:00:00+05:00'},options)).toContain(s.started);
    for(const url of ['javascript:alert(1)','tg://resolve','http://www.ashgabatevents.com/x','https://evil.example/x']) {
      expect(renderEvent({...events[1],url},options)).toContain(`href="${origin}/${lang}"`);
    }
    expect(renderEvent({...events[1],url:`${origin}/x"y`},options)).toContain(`href="${origin}/x%22y"`);
    expect(renderEvent({...events[1],url:'/ru/events/x'},options)).toContain(`href="${origin}/ru/events/x"`);
    const p = renderPage(events,{...options,title:'Today',perPage:2});
    expect([p.page,p.pages,p.hasPrev,p.hasNext]).toEqual([0,3,false,true]);
    expect(renderPage(events,{...options,title:'Today',perPage:2,page:99}).page).toBe(2);
    expect(renderPage([],{...options,title:'Today',stale:true}).text).toContain(s.empty);
    expect(renderPage(events,{...options,title:'Today',stale:true}).text).toContain(s.stale);
    const big = {...events[1],title:'<&'.repeat(500),venue:{name:null,address:null,text:'<&'.repeat(500)},date_text:'x'.repeat(500),price:null};
    expect(renderPage(Array(20).fill(big),{...options,title:'<&'.repeat(500)}).text.length).toBeLessThanOrEqual(4096);
    const digest = renderDigest(Array(20).fill(big),{...options,title:s.digestTitle,stale:false});
    expect(digest.length).toBeLessThanOrEqual(4096); expect(digest).toContain(s.more.split('{n}')[0]);
    const displayed = (digest.match(/<a href=/g) ?? []).length;
    expect(digest).toContain(s.more.replace('{n}',String(20-displayed)));
  }
});
