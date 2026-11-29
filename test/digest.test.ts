import { expect, it, vi } from 'vitest';
import { runScheduled } from '../src/digest';
import { FeedUnavailable, type Feed } from '../src/feed';
import { Storage } from '../src/storage';
import { TelegramClient } from '../src/telegram';
import { database, events, now, origin } from './helpers';
it('batches daily sends, handles failures and channels, and preserves remaining due subscribers', async () => {
  async function scenario(options: {batch?:number;channel?:string;failCode?:number;stale?:boolean;unavailable?:boolean;empty?:boolean}={}) {
    const {db,sqlite,calls:dbCalls}=database(), storage=new Storage(db), calls:(number|string)[]=[];
    for(let id=1;id<=6;id++) await storage.subscribe(id,id===3?'tk':id===4?'en':'ru');
    const tg=new TelegramClient(`123456:${'a'.repeat(32)}`,undefined,async(_url,init)=>{
      const p=JSON.parse(init!.body as string); calls.push(p.chat_id);
      return Response.json(p.chat_id===2 && options.failCode ? {ok:false,error_code:options.failCode,description:options.failCode===400?'Bad Request: chat not found':'Forbidden'} : {ok:true,result:true});
    });
    const getEvents=vi.fn(async()=>{if(options.unavailable) throw new FeedUnavailable(); return {events:options.empty?[]:events,stale:!!options.stale};});
    const feed:Feed={origin,getEvents}, config={channelId:options.channel??'',channelLang:'ru' as const,digestBatch:options.batch??3};
    const deps={tg,feed,storage,config,now};
    try {
      const result=await runScheduled(deps), afterFirst=[...calls], due=await storage.dueForDigest('2026-10-08',40);
      return {result,afterFirst,due,storage,deps,sqlite,getEvents,dbCalls,calls};
    } catch(e) {sqlite.close();throw e;}
  }
  const normal=await scenario(); try {
    expect(normal.result.sent).toBe(3); expect(normal.afterFirst).toHaveLength(3); expect(normal.due.map(x=>x.chatId)).toEqual([4,5,6]);
    await runScheduled(normal.deps); expect(await normal.storage.dueForDigest('2026-10-08',40)).toEqual([]);
    const count=normal.afterFirst.length; expect(count).toBe(3); expect((await runScheduled(normal.deps)).sent).toBe(0);
  } finally {normal.sqlite.close();}
  for(const code of [403,400,429,500]) {
    const s=await scenario({failCode:code}); try {
      if(code===429) {expect(s.afterFirst).toEqual([1,2]);expect(s.due.map(x=>x.chatId)).toEqual([2,3,4,5,6]);}
      else if(code===403 || code===400) {expect(await s.storage.getSubscriber(2)).toBeNull();expect(s.result.sent).toBe(2);}
      else {expect(await s.storage.getSubscriber(2)).not.toBeNull();expect(s.due.map(x=>x.chatId)).toContain(2);}
    } finally {s.sqlite.close();}
  }
  for(const options of [{stale:true},{unavailable:true},{empty:true}]) {
    const s=await scenario(options); try {expect(s.afterFirst).toEqual([]); expect(s.due).toHaveLength(options.empty?3:6);} finally {s.sqlite.close();}
  }
  const channel=await scenario({channel:'@events_channel',batch:3}); try {
    expect(channel.afterFirst[0]).toBe('@events_channel'); expect(channel.afterFirst).toHaveLength(3);
    expect(await channel.storage.getMeta('channel_last_post')).toBe('2026-10-08');
    await runScheduled(channel.deps); expect(channel.calls.filter(id=>id==='@events_channel')).toHaveLength(1);
    expect(channel.getEvents.mock.calls.length).toBeGreaterThan(0);
  } finally {channel.sqlite.close();}
  const staleChannel=await scenario({channel:'@events_channel',stale:true}); try {
    expect(staleChannel.afterFirst).toEqual([]);expect(await staleChannel.storage.getMeta('channel_last_post')).toBeNull();
  } finally {staleChannel.sqlite.close();}
});
it('retries channel failures, stops the tick on channel 429 and marks empty channels without posting', async () => {
  for(const code of [403,429,0]) {
    const {db,sqlite}=database(), storage=new Storage(db), attempts:(string|number)[]=[];
    await storage.subscribe(1,'ru');
    const tg=new TelegramClient(`123456:${'a'.repeat(32)}`,undefined,async(_url,init)=>{
      const p=JSON.parse(init!.body as string);attempts.push(p.chat_id);
      return Response.json(p.chat_id==='@events_channel' && code ? {ok:false,error_code:code,description:'Channel not available'} : {ok:true,result:true});
    });
    const deps={tg,storage,now,config:{channelId:'@events_channel',channelLang:'tk' as const,digestBatch:3},feed:{origin,getEvents:vi.fn(async()=>({events:code?events:[],stale:false}))}};
    try {
      await runScheduled(deps);
      if(code) {
        expect(await storage.getMeta('channel_last_post')).toBeNull();
        expect(attempts).toEqual(code===429?['@events_channel']:['@events_channel',1]);
        await runScheduled(deps);expect(attempts.filter(x=>x==='@events_channel')).toHaveLength(2);
      } else {expect(attempts).toEqual([]);expect(await storage.getMeta('channel_last_post')).toBe('2026-10-08');}
    } finally {sqlite.close();}
  }
});
it('fetches once per subscriber language, bulk marks once, respects the window and catches up after downtime', async () => {
  const {db,sqlite,calls}=database(),storage=new Storage(db),sendMessage=vi.fn(async()=>true);
  for(let id=1;id<=40;id++) await storage.subscribe(id,id%3===0?'tk':id%3===1?'en':'ru');
  let fail=true;
  const getEvents=vi.fn(async()=>{if(fail)throw new FeedUnavailable();return {events,stale:false};});
  const deps={storage,tg:{sendMessage},feed:{origin,getEvents},now,config:{channelId:'',channelLang:'ru' as const,digestBatch:40}};
  try {
    for(const time of ['2026-10-08T08:59:00+05:00','2026-10-08T12:00:00+05:00']) expect((await runScheduled({...deps,now:new Date(time)})).sent).toBe(0);
    expect(getEvents).not.toHaveBeenCalled();await runScheduled(deps);expect(sendMessage).not.toHaveBeenCalled();
    fail=false;getEvents.mockClear();calls.length=0;
    expect((await runScheduled({...deps,now:new Date('2026-10-08T09:42:00+05:00')})).sent).toBe(40);
    expect(getEvents).toHaveBeenCalledTimes(3);expect(sendMessage).toHaveBeenCalledTimes(40);
    expect(calls.filter(c=>c.sql.startsWith('UPDATE subscribers SET last_sent_date'))).toHaveLength(1);
    expect(calls.every(c=>c.params.length<=100)).toBe(true);
    expect(await storage.dueForDigest('2026-10-08',40)).toEqual([]);
    expect((await runScheduled(deps)).sent).toBe(0);
  } finally {sqlite.close();}
});
