import type { Config } from './config';
import type { Feed } from './feed';
import { STRINGS, type Lang } from './i18n';
import { channelKb, pagerKb } from './keyboards';
import { sortForDisplay, todayIn } from './ordering';
import { renderDigest, renderPage } from './render';
import type { Storage } from './storage';
import { TelegramError, logTelegramError, type TelegramClient } from './telegram';
export const DIGEST_START_HOUR = 9, DIGEST_WINDOW_HOURS = 3;
export interface DigestDeps {
  config: Pick<Config,'channelId'|'channelLang'|'digestBatch'>;
  tg: Pick<TelegramClient,'sendMessage'>; feed: Feed; storage: Storage; now: Date;
}
export async function runScheduled({config,tg,feed,storage,now}: DigestDeps) {
  const counts = {sent:0,unsubscribed:0,marked:0,channelPosted:0,attempted:0};
  // Morning window in Ashgabat time (UTC+5). Keep it in step with `crons` in wrangler.toml;
  // it stops a mistyped cron from sending the digest at night.
  const hour = (now.getUTCHours()+5)%24;
  if (hour < DIGEST_START_HOUR || hour >= DIGEST_START_HOUR + DIGEST_WINDOW_HOURS) return counts;
  const today = todayIn(now), {channelId,channelLang,digestBatch} = config;
  if (channelId && await storage.getMeta('channel_last_post') !== today) {
    try {
      const result = await feed.getEvents({when:'today',lang:channelLang});
      if (!result.stale) {
        const events = sortForDisplay(result.events,today);
        if (events.length) {
          const text = renderDigest(events,{title:STRINGS[channelLang].digestTitle,lang:channelLang,now,origin:feed.origin,stale:false});
          counts.attempted++;
          await tg.sendMessage(channelId,text,channelKb(feed.origin,channelLang)); counts.channelPosted++;
        }
        await storage.setMeta('channel_last_post',today);
      }
    } catch(e) {
      if (e instanceof TelegramError && e.code === 429) return counts;
      logTelegramError('Channel digest skipped',e);
    }
  }
  const remaining = digestBatch-counts.attempted;
  if (remaining <= 0) return counts;
  const due = await storage.dueForDigest(today,remaining), groups = new Map<Lang,number[]>();
  for (const {chatId,lang} of due) { const group = groups.get(lang) ?? []; group.push(chatId); groups.set(lang,group); }
  const sent: number[] = [], removed: number[] = [];
  try {
    sending: for (const [lang,ids] of groups) {
      let result;
      try { result = await feed.getEvents({when:'today',lang}); }
      catch { console.warn('Subscriber digest feed unavailable'); continue; }
      if (result.stale) continue;
      const events = sortForDisplay(result.events,today);
      if (!events.length) { sent.push(...ids); continue; }
      const page = renderPage(events,{title:STRINGS[lang].digestTitle,lang,now,origin:feed.origin});
      const markup = pagerKb(lang,'w.today',page);
      for (const id of ids) {
        if (counts.attempted >= digestBatch) break sending;
        counts.attempted++;
        try { await tg.sendMessage(id,page.text,markup); sent.push(id); counts.sent++; }
        catch(e) {
          if (e instanceof TelegramError) {
            if (e.code === 429) break sending;
            if (e.code === 403 || (e.code === 400 && /chat not found/i.test(e.description))) { removed.push(id); continue; }
          }
          logTelegramError('Subscriber digest delivery failed',e);
        }
      }
    }
  } finally {
    try { await storage.markSent(sent,today); }
    finally { await storage.unsubscribeMany(removed); }
  }
  counts.marked = sent.length; counts.unsubscribed = removed.length;
  return counts;
}
