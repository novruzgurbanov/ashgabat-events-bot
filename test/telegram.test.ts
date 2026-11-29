import { expect, it, vi } from 'vitest';
import { TelegramClient, TelegramError } from '../src/telegram';
it('uses the Bot API safely, disables previews, and reports API, HTTP and network failures without secrets', async () => {
  const token=`123456:${'x'.repeat(32)}`, requests: {method:string;body:Record<string,unknown>}[]=[];
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const u=String(input); expect(u).toContain(`/bot${token}/`); expect(init?.method).toBe('POST'); expect(init?.signal).toBeDefined();
    requests.push({method:u.split('/').pop()!,body:JSON.parse(init!.body as string)});
    return Response.json({ok:true,result:{message_id:1}});
  });
  const tg=new TelegramClient(token,'http://localhost:8080',fetcher);
  await tg.sendMessage(1,'<b>test</b>'); await tg.editMessageText(1,2,'text'); await tg.answerCallbackQuery('x','ok',true);
  await tg.getWebhookInfo(); await tg.setWebhook({url:'https://worker.example/telegram',secret_token:'secret',allowed_updates:['message','callback_query'],max_connections:10});
  await tg.setMyCommands([{command:'start',description:'Start'}],'en');
  expect(requests.map(r=>r.method)).toEqual(['sendMessage','editMessageText','answerCallbackQuery','getWebhookInfo','setWebhook','setMyCommands']);
  expect(requests[0].body).toMatchObject({parse_mode:'HTML',link_preview_options:{is_disabled:true}});
  expect(requests[5].body.language_code).toBe('en');
  const fail=new TelegramClient(token,undefined,async()=>Response.json({ok:false,error_code:429,description:'Too many requests',parameters:{retry_after:30}}));
  await expect(fail.callApi('sendMessage',{})).rejects.toMatchObject({code:429,retryAfter:30});
  const network=new TelegramClient(token,undefined,async()=>{throw new Error(`https://api.telegram.org/bot${token}/sendMessage`);});
  await expect(network.callApi('sendMessage',{})).rejects.toBeInstanceOf(TelegramError);
  try { await network.callApi('sendMessage',{}); } catch(e) { expect(String(e)).not.toContain(token); expect(String(e)).not.toContain('https:'); }
});
it('redacts webhook secrets and tokens from Telegram error descriptions', async () => {
  const token=`123456:${'z'.repeat(32)}`,secret='webhook-secret-for-test';
  const tg=new TelegramClient(token,undefined,async()=>Response.json({ok:false,error_code:400,description:`Invalid ${secret} ${token} https://example.com/${secret}`}));
  try { await tg.setWebhook({url:'https://worker.example/telegram',secret_token:secret,allowed_updates:['message'],max_connections:10});throw new Error('Expected API rejection'); }
  catch(e) {expect(e).toBeInstanceOf(TelegramError);expect(String(e)).not.toContain(token);expect(String(e)).not.toContain(secret);expect(String(e)).not.toContain('https://');}
});
