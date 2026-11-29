import { loadConfig, type Env } from './config';
import { FeedClient, readBody } from './feed';
import { handleUpdate } from './handlers';
import { STRINGS, type Lang } from './i18n';
import { runScheduled } from './digest';
import { Storage } from './storage';
import { TelegramClient, logTelegramError } from './telegram';
let memoSecret: {token:string;value:Promise<string>} | undefined;
export function webhookSecret(token: string): Promise<string> {
  if (memoSecret?.token === token) return memoSecret.value;
  const value = (async () => {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw',encoder.encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('ashgabat-events-webhook')));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  })();
  memoSecret = {token,value}; return value;
}
function dependencies(env: Env, now: Date) {
  const config = loadConfig(env);
  // Share one outbound budget across Telegram and all paginated/language feed requests.
  let requests = 0;
  const fetcher: typeof fetch = (input,init) => {
    if (requests >= 50) throw new Error('Outbound request budget exhausted');
    requests++; return globalThis.fetch(input,init);
  };
  return {config,now,storage:new Storage(config.db),feed:new FeedClient(config.feedUrl,{fetch:fetcher}),tg:new TelegramClient(config.token,config.apiBase,fetcher)};
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let deps;
    try { deps = dependencies(env,new Date()); }
    catch(e) { console.error(e instanceof Error ? e.message : 'Invalid bot configuration'); return new Response('bot is not configured',{status:500}); }
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return new Response('Ashgabat Events bot is running',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
    if (request.method === 'POST' && url.pathname === '/telegram') {
      const secret = await webhookSecret(deps.config.token), supplied = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
      const encoder = new TextEncoder(), a = encoder.encode(secret), b = encoder.encode(supplied);
      if (a.length !== b.length || !crypto.subtle.timingSafeEqual(a,b)) return new Response('Unauthorized',{status:401});
      let body: string;
      try { body = await readBody(request,1024*1024); }
      catch(e) { return new Response(e instanceof RangeError ? 'Body too large' : 'Invalid body',{status:e instanceof RangeError ? 413 : 400}); }
      let update: unknown;
      try { update = JSON.parse(body); } catch { return new Response('Invalid JSON',{status:400}); }
      try { await handleUpdate(update,deps); } catch(e) { logTelegramError('Update processing failed',e); }
      return new Response('OK');
    }
    if (request.method === 'GET' && url.pathname === '/setup') {
      if (url.protocol !== 'https:') return Response.json({ok:false,message:'The webhook needs the deployed https URL'},{status:400});
      try {
        const webhookUrl = `${url.origin}/telegram`, secret = await webhookSecret(deps.config.token);
        const info = await deps.tg.getWebhookInfo();
        // A 401 from our own endpoint means Telegram holds an old secret (e.g. after a token change): re-register.
        const changed = info.url !== webhookUrl || /\b401\b/.test(info.last_error_message ?? '');
        if (changed) {
          await deps.tg.setWebhook({url:webhookUrl,secret_token:secret,allowed_updates:['message','callback_query'],max_connections:10});
          for (const lang of ['ru','tk','en'] as Lang[]) {
            const descriptions = STRINGS[lang].commands;
            await deps.tg.setMyCommands([{command:'start',description:descriptions.start},{command:'stop',description:descriptions.stop}],lang === 'ru' ? undefined : lang);
          }
        }
        return Response.json({ok:true,webhook_url:webhookUrl,changed,pending_update_count:info.pending_update_count,
          last_error_message:info.last_error_message?.replaceAll(deps.config.token,'[redacted]').replaceAll(secret,'[redacted]') ?? null,
          last_error_date:info.last_error_date ?? null,channel_configured:!!deps.config.channelId});
      } catch(e) { logTelegramError('Webhook setup failed',e); return Response.json({ok:false},{status:502}); }
    }
    return new Response('Not found',{status:404});
  },
  scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil((async () => {
      try { const counts = await runScheduled(dependencies(env,new Date(event.scheduledTime))); console.log('Digest tick',counts); }
      catch(e) { logTelegramError('Scheduled digest failed',e); }
    })());
  },
};
