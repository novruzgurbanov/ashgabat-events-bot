import { isLang, type Lang } from './i18n';
function chatId(id: number): number {
  if (!Number.isSafeInteger(id)) throw new Error('chat_id must be a safe integer');
  return id;
}
function checkLang(lang: Lang): Lang { if (!isLang(lang)) throw new Error('Invalid lang'); return lang; }
function batchIds(ids: number[]): number[] {
  if (ids.length > 40) throw new Error('Subscriber batch exceeds 40');
  return ids.map(chatId);
}
export class Storage {
  constructor(private readonly db: D1Database) {}
  async getSubscriber(id: number): Promise<{lang:Lang} | null> {
    return this.db.prepare('SELECT lang FROM subscribers WHERE chat_id = ?').bind(chatId(id)).first<{lang:Lang}>();
  }
  async subscribe(id: number, lang: Lang): Promise<void> {
    await this.db.prepare('INSERT INTO subscribers(chat_id,lang) VALUES (?,?) ON CONFLICT(chat_id) DO UPDATE SET lang=excluded.lang').bind(chatId(id),checkLang(lang)).run();
  }
  async unsubscribe(id: number): Promise<boolean> {
    const result = await this.db.prepare('DELETE FROM subscribers WHERE chat_id=?').bind(chatId(id)).run();
    return result.meta.changes > 0;
  }
  async setLang(id: number, lang: Lang): Promise<void> {
    await this.db.prepare('UPDATE subscribers SET lang=? WHERE chat_id=?').bind(checkLang(lang),chatId(id)).run();
  }
  async dueForDigest(today: string, limit: number): Promise<{chatId:number;lang:Lang}[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 40) throw new Error('Invalid digest limit');
    const result = await this.db.prepare('SELECT chat_id AS chatId, lang FROM subscribers WHERE last_sent_date IS NULL OR last_sent_date < ? ORDER BY chat_id LIMIT ?').bind(today,limit).all<{chatId:number;lang:Lang}>();
    return result.results;
  }
  async markSent(ids: number[], today: string): Promise<void> {
    if (!ids.length) return;
    const checked = batchIds(ids);
    await this.db.prepare(`UPDATE subscribers SET last_sent_date=? WHERE chat_id IN (${checked.map(()=>'?').join(',')})`).bind(today,...checked).run();
  }
  async unsubscribeMany(ids: number[]): Promise<void> {
    if (!ids.length) return;
    const checked = batchIds(ids);
    await this.db.prepare(`DELETE FROM subscribers WHERE chat_id IN (${checked.map(()=>'?').join(',')})`).bind(...checked).run();
  }
  async getMeta(key: string): Promise<string | null> {
    return (await this.db.prepare('SELECT value FROM meta WHERE key=?').bind(key).first<{value:string}>())?.value ?? null;
  }
  async setMeta(key: string, value: string): Promise<void> {
    await this.db.prepare('INSERT INTO meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,value).run();
  }
}
