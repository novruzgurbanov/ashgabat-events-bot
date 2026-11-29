import { expect, it, vi } from 'vitest';
import { handleUpdate } from '../src/handlers';
import { TelegramClient } from '../src/telegram';
import { Storage } from '../src/storage';
import { STRINGS, type Lang } from '../src/i18n';
import { database, events, now, origin } from './helpers';
let user=100;
it('handles private messages and callbacks, languages, debounce, subscriptions and inaccessible edits', async () => {
  const {db,sqlite}=database(), storage=new Storage(db);
  const calls:{method:string;body:Record<string,unknown>}[]=[];
  let editError='';
  const tg=new TelegramClient(`123456:${'a'.repeat(32)}`,undefined,async(url,init)=>{
    const method=String(url).split('/').pop()!, body=JSON.parse(init!.body as string); calls.push({method,body});
    return Response.json(method==='editMessageText' && editError ? {ok:false,error_code:editError==='flood'?429:400,description:editError} : {ok:true,result:true});
  });
  const feed={origin,getEvents:vi.fn(async()=>({events,stale:false}))}, deps={tg,feed,storage,now};
  const msg=(text:string,id:number,lang='ru',type='private')=>({message:{message_id:1,date:1,chat:{id,type},from:{id,language_code:lang},text}});
  const cb=(data:string,id=++user,date=1,type='private')=>({callback_query:{id:String(user++),from:{id,language_code:'ru'},data,message:{message_id:1,date,chat:{id,type}}}});
  try {
    for(const lang of ['ru','tk','en'] as Lang[]) {
      const id=++user;
      for(const text of ['/start','/help@BotName','/menu','hello']) { await handleUpdate(msg(text,id,`${lang}-XX`),deps); expect(calls.at(-1)?.body.text).toBe(STRINGS[lang].welcome); }
      await storage.subscribe(id,lang); await handleUpdate(msg('/stop@BotName',id,'de'),deps);
      expect(calls.at(-1)?.body.text).toBe(STRINGS[lang].unsubscribed); expect(await storage.getSubscriber(id)).toBeNull();
      await handleUpdate(msg('/stop',id,lang),deps); expect(calls.at(-1)?.body.text).toBe(STRINGS[lang].notSubscribed);
    }
    calls.length=0; await handleUpdate(msg('/start',-10001,'ru','supergroup'),deps); expect(calls).toEqual([]);
    await handleUpdate(cb('l:en:w.week:1'),deps); expect(calls.map(c=>c.method)).toEqual(['answerCallbackQuery','editMessageText']); expect(calls[1].body.text).toContain('This week');
    calls.length=0; await handleUpdate(cb('m:tk',++user,0),deps); expect(calls.map(c=>c.method)).toEqual(['answerCallbackQuery','sendMessage']);
    calls.length=0; const update=cb('c:ru'); await handleUpdate(update,deps); await handleUpdate(update,deps);
    expect(calls.map(c=>c.method)).toEqual(['answerCallbackQuery','editMessageText','answerCallbackQuery']);
    calls.length=0; await handleUpdate(cb('l:ru:w.yesterday:0'),deps); expect(calls).toHaveLength(1); expect(calls[0].body.show_alert).toBe(true);
    const id=++user; await handleUpdate(cb('s:tk',id,0),deps); expect(await storage.getSubscriber(id)).toEqual({lang:'tk'});
    await handleUpdate(cb('L:en',id),{...deps,now:new Date(now.getTime()+1001)}); expect(await storage.getSubscriber(id)).toEqual({lang:'en'});
    await handleUpdate(cb('u:en',id),{...deps,now:new Date(now.getTime()+2002)}); expect(await storage.getSubscriber(id)).toBeNull();
    calls.length=0; await handleUpdate(cb('s:en',++user,1,'group'),deps); expect(calls).toHaveLength(1); expect(calls[0].body.text).toBe(STRINGS.en.privateOnly);
    editError='Bad Request: message to edit not found'; calls.length=0; await handleUpdate(cb('m:ru'),deps); expect(calls.map(c=>c.method)).toEqual(['answerCallbackQuery','editMessageText','sendMessage']);
    for(const reason of ['Bad Request: message is not modified','flood']) { editError=reason; calls.length=0; await handleUpdate(cb('m:ru'),deps); expect(calls.map(c=>c.method)).toEqual(['answerCallbackQuery','editMessageText']); }
  } finally {sqlite.close();}
});
