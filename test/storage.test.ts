import { expect, it } from 'vitest';
import { Storage } from '../src/storage';
import { database } from './helpers';
import { unlinkSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
it('persists subscriber CRUD, languages, daily eligibility and bulk changes in real SQLite', async () => {
  const {db,sqlite,calls}=database(), s=new Storage(db);
  try {
    expect(await s.getSubscriber(1)).toBeNull();
    await s.subscribe(1,'ru'); await s.subscribe(1,'tk'); await s.subscribe(2,'en'); await s.subscribe(3,'ru');
    expect(await new Storage(db).getSubscriber(1)).toEqual({lang:'tk'});
    await s.setLang(1,'en'); expect(await s.getSubscriber(1)).toEqual({lang:'en'});
    expect(await s.dueForDigest('2026-10-08',2)).toEqual([{chatId:1,lang:'en'},{chatId:2,lang:'en'}]);
    const before=calls.length; await s.markSent([1,2],'2026-10-08'); expect(calls.length-before).toBe(1);
    expect(await s.dueForDigest('2026-10-08',40)).toEqual([{chatId:3,lang:'ru'}]);
    expect(await s.dueForDigest('2026-10-09',40)).toHaveLength(3);
    await s.subscribe(1,'ru'); expect(await s.dueForDigest('2026-10-08',40)).toHaveLength(1);
    expect(await s.unsubscribe(3)).toBe(true); expect(await s.unsubscribe(3)).toBe(false);
    const b=calls.length; await s.unsubscribeMany([1,2]); expect(calls.length-b).toBe(1);
    const c=calls.length; await s.markSent([],'2026-10-08'); await s.unsubscribeMany([]); expect(calls.length).toBe(c);
    expect(await s.getMeta('channel_last_post')).toBeNull(); await s.setMeta('channel_last_post','today'); await s.setMeta('channel_last_post','tomorrow');
    expect(await s.getMeta('channel_last_post')).toBe('tomorrow');
    for(const id of [NaN,1.1,Number.MAX_SAFE_INTEGER+1]) await expect(s.subscribe(id,'ru')).rejects.toThrow();
    await expect(s.subscribe(5,'xx' as 'ru')).rejects.toThrow();
    await expect(s.markSent(Array(100).fill(1),'2026-10-08')).rejects.toThrow();
  } finally { sqlite.close(); }
});
it('keeps subscription and delivery history after reopening the database', async () => {
  mkdirSync('.codex-tmp',{recursive:true});
  const path=`.codex-tmp/storage-${randomUUID()}.sqlite`;
  let active=database(path);
  try {
    await new Storage(active.db).subscribe(42,'tk');await new Storage(active.db).markSent([42],'2026-10-08');
    active.sqlite.close();active=database(path);
    expect(await new Storage(active.db).getSubscriber(42)).toEqual({lang:'tk'});
    expect(await new Storage(active.db).dueForDigest('2026-10-08',40)).toEqual([]);
  } finally {active.sqlite.close();unlinkSync(path);}
});
