import { isLang, type Lang } from './i18n';
export interface Env {
  BOT_TOKEN: string; DB: D1Database; FEED_URL?: string; CHANNEL_ID?: string;
  CHANNEL_LANG?: string; DIGEST_BATCH?: string; TELEGRAM_API_BASE?: string;
}
export interface Config {
  token: string; db: D1Database; feedUrl: string; channelId: string;
  channelLang: Lang; digestBatch: number; apiBase: string;
}
export function loadConfig(env: Env): Config {
  if (typeof env.BOT_TOKEN !== 'string' || !/^\d{5,15}:[A-Za-z0-9_-]{30,64}$/.test(env.BOT_TOKEN)) throw new Error('BOT_TOKEN is missing or invalid');
  if (!env.DB) throw new Error('DB binding is missing');
  const feedUrl = env.FEED_URL ?? 'https://www.ashgabatevents.com/api/public/v1/events';
  try { if (new URL(feedUrl).protocol !== 'https:') throw new Error(); } catch { throw new Error('FEED_URL must be an https URL'); }
  const channelId = env.CHANNEL_ID ?? '';
  if (channelId && !/^(?:-100\d{5,15}|@[A-Za-z][A-Za-z0-9_]{4,31})$/.test(channelId)) throw new Error('CHANNEL_ID is invalid');
  const channelLang = env.CHANNEL_LANG ?? 'ru';
  if (!isLang(channelLang)) throw new Error('CHANNEL_LANG must be ru, tk or en');
  const batch = env.DIGEST_BATCH ?? '30';
  if (!/^-?\d+$/.test(batch) || !Number.isSafeInteger(Number(batch))) throw new Error('DIGEST_BATCH must be an integer');
  const apiBase = env.TELEGRAM_API_BASE ?? 'https://api.telegram.org';
  if (apiBase !== 'https://api.telegram.org') {
    try {
      const u = new URL(apiBase);
      if (!/^http:\/\/(?:127\.0\.0\.1|localhost):/.test(apiBase) || u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname) || u.username || u.password) throw new Error();
    } catch { throw new Error('TELEGRAM_API_BASE must be Telegram or a local test server'); }
  }
  return { token: env.BOT_TOKEN, db: env.DB, feedUrl, channelId, channelLang, digestBatch: Math.max(1, Math.min(40, Number(batch))), apiBase };
}
