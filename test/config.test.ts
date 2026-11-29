import { expect, it } from 'vitest';
import { loadConfig, type Env } from '../src/config';
const env = { BOT_TOKEN: `123456:${'a'.repeat(32)}`, DB: {} as D1Database };
it('validates Worker bindings and vars without leaking secrets and clamps batch sizes', () => {
  expect(loadConfig(env)).toMatchObject({ channelLang: 'ru', digestBatch: 30, feedUrl: 'https://www.ashgabatevents.com/api/public/v1/events' });
  for (const bad of [{BOT_TOKEN: ''}, {BOT_TOKEN:'secret'}, {DB:undefined}, {FEED_URL:'http://example.com'}, {CHANNEL_ID:'1234'}, {CHANNEL_LANG:'fr'}, {DIGEST_BATCH:'1.5'}, {DIGEST_BATCH:''}, {TELEGRAM_API_BASE:'https://evil.example'}]) {
    expect(() => loadConfig({...env, ...bad} as Env)).toThrow();
  }
  for (const channel of ['-1001234567','@valid_channel','']) expect(() => loadConfig({...env,CHANNEL_ID:channel})).not.toThrow();
  expect(loadConfig({...env,DIGEST_BATCH:'100'}).digestBatch).toBe(40);
  expect(loadConfig({...env,DIGEST_BATCH:'0'}).digestBatch).toBe(1);
  for (const base of ['http://localhost:8080','http://127.0.0.1:8080']) expect(loadConfig({...env,TELEGRAM_API_BASE:base}).apiBase).toBe(base);
  try { loadConfig({...env,BOT_TOKEN:'private-test-secret'}); } catch(e) { expect(String(e)).not.toContain('private-test-secret'); }
});
