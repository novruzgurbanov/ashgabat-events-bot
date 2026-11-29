import { expect, it } from 'vitest';
import { decodeCallback, encodeCallback, menuKb, categoriesKb, pagerKb, languageKb, channelKb } from '../src/keyboards';
import { Page } from '../src/render';
import { STRINGS, type Lang } from '../src/i18n';
it('encodes and validates every callback, byte bound and keyboard navigation', () => {
  for (const lang of ['ru','tk','en'] as Lang[]) {
    for(const action of ['m','c','s','u','g','L'] as const) {
      const c = {action,lang}; expect(decodeCallback(encodeCallback(c))).toEqual(c);
    }
    for(const scope of ['w.today','w.nextweek',`c.${'a'.repeat(40)}`]) {
      const c = {action:'l' as const,lang,scope,page:10000};
      expect(decodeCallback(encodeCallback(c))).toEqual(c); expect(new TextEncoder().encode(encodeCallback(c)).length).toBeLessThanOrEqual(64);
    }
    expect(menuKb(lang,false).inline_keyboard).toHaveLength(4);
    expect(menuKb(lang,true).inline_keyboard.flat()).toContainEqual({text:STRINGS[lang].unsubscribe,callback_data:`u:${lang}`});
    const middle = pagerKb(lang,'w.week',new Page('x',1,3)).inline_keyboard.flat();
    expect(middle).toContainEqual({text:STRINGS[lang].prev,callback_data:`l:${lang}:w.week:0`});
    expect(middle).toContainEqual({text:STRINGS[lang].next,callback_data:`l:${lang}:w.week:2`});
    expect(pagerKb(lang,'w.week',new Page('x',0,1)).inline_keyboard).toHaveLength(1);
    expect(categoriesKb(lang,[{slug:'music',label:'Music'},{slug:'Bad!',label:'Bad'}]).inline_keyboard.flat().map((b: {text:string})=>b.text)).not.toContain('Bad');
    expect(channelKb('https://example.com',lang).inline_keyboard[0][0]).toMatchObject({url:`https://example.com/${lang}`});
  }
  expect(languageKb().inline_keyboard.flat().map(b=>'callback_data' in b ? b.callback_data : null)).toEqual(['L:ru','L:tk','L:en']);
  for(const bad of ['',null,123,'m:xx','l:ru:w.yesterday:0','l:ru:c.UPPER:0','l:ru:c.a b:0','l:ru:w.today:-1','l:ru:w.today:10001','l:ru:w.today:1:2',`l:ru:c.${'a'.repeat(70)}:0`]) expect(decodeCallback(bad)).toBeNull();
  expect(()=>encodeCallback({action:'l',lang:'ru',scope:'c.Bad',page:0})).toThrow();
});
