import { expect, it, vi } from 'vitest';
import { createHmac, timingSafeEqual } from 'node:crypto';
import worker from '../src/index';
import { database } from './helpers';
it('authenticates and bounds webhook input, sets up only changed URLs and never returns credentials', async () => {
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:timingSafeEqual});
  const {db,sqlite}=database(), token=`123456:${'a'.repeat(32)}`, env={BOT_TOKEN:token,DB:db};
  const secret=createHmac('sha256',token).update('ashgabat-events-webhook').digest('base64url');
  const request=(body:string,header?:string)=>new Request('https://worker.example/telegram',{method:'POST',body,headers:header?{'X-Telegram-Bot-Api-Secret-Token':header}:{}});
  const calls:{method:string;body:Record<string,unknown>}[]=[]; let existing='', lastError=`test ${token} ${secret}`;
  vi.stubGlobal('fetch',vi.fn(async(url,init)=>{
    const method=String(url).split('/').pop()!, body=JSON.parse(init!.body as string);calls.push({method,body});
    if(method==='getWebhookInfo') return Response.json({ok:true,result:{url:existing,pending_update_count:2,last_error_message:lastError}});
    if(method==='setWebhook') existing=body.url;
    return Response.json({ok:true,result:true});
  }));
  try {
    expect((await worker.fetch(request('{}'),env)).status).toBe(401);
    expect((await worker.fetch(request('{}','bad'),env)).status).toBe(401);
    expect((await worker.fetch(request('{}','x'.repeat(43)),env)).status).toBe(401);
    expect((await worker.fetch(request('{}',secret),env)).status).toBe(200);
    expect((await worker.fetch(request('not-json',secret),env)).status).toBe(400);
    expect((await worker.fetch(request('x'.repeat(1024*1024+1),secret),env)).status).toBe(413);
    const first=await worker.fetch(new Request('https://worker.example/setup'),env), text=await first.text();
    expect(first.status).toBe(200); expect(JSON.parse(text)).toMatchObject({ok:true,changed:true,pending_update_count:2,channel_configured:false});
    expect(text).not.toContain(token); expect(text).not.toContain(secret);
    expect(calls.map(c=>c.method)).toEqual(['getWebhookInfo','setWebhook','setMyCommands','setMyCommands','setMyCommands']);
    expect(calls[1].body).toEqual({url:'https://worker.example/telegram',secret_token:secret,allowed_updates:['message','callback_query'],max_connections:10});
    const second=await worker.fetch(new Request('https://worker.example/setup'),env); expect(await second.json()).toMatchObject({changed:false});
    expect(calls.filter(c=>c.method==='setWebhook')).toHaveLength(1);
    lastError='Wrong response from the webhook: 401 Unauthorized';
    const third=await worker.fetch(new Request('https://worker.example/setup'),env); expect(await third.json()).toMatchObject({changed:true});
    expect(calls.filter(c=>c.method==='setWebhook')).toHaveLength(2);
    expect((await worker.fetch(new Request('http://localhost/setup'),env)).status).toBe(400);
    expect(await (await worker.fetch(new Request('https://worker.example/'),env)).text()).toBe('Ashgabat Events bot is running');
    expect((await worker.fetch(new Request('https://worker.example/missing'),env)).status).toBe(404);
    expect((await worker.fetch(new Request('https://worker.example/'),{...env,BOT_TOKEN:'bad'})).status).toBe(500);
  } finally {vi.unstubAllGlobals();sqlite.close();}
});
it('acknowledges processing failures without leaking updates and rejects oversized Content-Length', async () => {
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:timingSafeEqual});
  const {db,sqlite}=database(),token=`123456:${'b'.repeat(32)}`,env={DB:db,BOT_TOKEN:token};
  const secret=createHmac('sha256',token).update('ashgabat-events-webhook').digest('base64url');
  const log=vi.spyOn(console,'warn').mockImplementation(()=>{});
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({ok:false,error_code:429,description:'Too many requests'})));
  try {
    const payload={message:{message_id:1,date:1,chat:{id:321,type:'private'},from:{id:321,language_code:'en'},text:'private message text'}};
    const headers={'X-Telegram-Bot-Api-Secret-Token':secret};
    expect((await worker.fetch(new Request('https://worker.example/telegram',{method:'POST',headers,body:JSON.stringify(payload)}),env)).status).toBe(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain('private message text');expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    expect((await worker.fetch(new Request('https://worker.example/telegram',{method:'POST',headers:{...headers,'Content-Length':String(1024*1024+1)},body:'{}'}),env)).status).toBe(413);
  } finally {log.mockRestore();vi.unstubAllGlobals();sqlite.close();}
});
it('schedules work with waitUntil and bounds total feed and Telegram requests to 50', async () => {
  const {db,sqlite}=database(), token=`123456:${'c'.repeat(32)}`;
  for(let id=1;id<=40;id++) sqlite.prepare('INSERT INTO subscribers(chat_id,lang) VALUES (?,?)').run(id,['ru','tk','en'][id%3]);
  const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));
    if(u.hostname==='scheduled-feed.example') return Response.json({events:[{...fixtureEvent,id:u.searchParams.get('cursor')??'first',series_key:null}],next_cursor:String(Number(u.searchParams.get('cursor')??0)+1)});
    return Response.json({ok:true,result:true});
  });
  const fixtureEvent={id:'event',title:'Event',start:'2026-10-08T19:00:00+05:00',start_time_known:true,date_text:'8 Oct',time_text:'19:00',url:'https://scheduled-feed.example/en/events/event',category:null};
  vi.stubGlobal('fetch',fetcher);
  const pending:Promise<unknown>[]=[];
  const ctx={waitUntil:(promise:Promise<unknown>)=>pending.push(promise)} as unknown as ExecutionContext;
  try {
    worker.scheduled({scheduledTime:Date.parse('2026-10-08T09:00:00+05:00')} as ScheduledEvent,{BOT_TOKEN:token,DB:db,DIGEST_BATCH:'40',FEED_URL:'https://scheduled-feed.example/api'},ctx);
    expect(pending).toHaveLength(1);await Promise.all(pending);
    expect(fetcher).toHaveBeenCalledTimes(50);
    const sent=sqlite.prepare('SELECT COUNT(*) AS n FROM subscribers WHERE last_sent_date IS NOT NULL').get()!;
    expect(sent.n).toBe(35);
  } finally {vi.unstubAllGlobals();sqlite.close();}
});
