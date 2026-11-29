import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import fixture from './fixtures/events.json';
import { parseEvent } from '../src/models';
export const events = fixture.events.map(e => parseEvent(e)!);
export const now = new Date('2026-10-08T09:00:00+05:00');
export const origin = 'https://www.ashgabatevents.com';
export function database(path = ':memory:') {
  const sqlite = new DatabaseSync(path);
  if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='subscribers'").get()) sqlite.exec(readFileSync(new NodeURL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  const calls: {sql:string;params:SQLInputValue[]}[] = [];
  function prepare(sql: string, params: SQLInputValue[] = []) {
    return {
      bind: (...values: SQLInputValue[]) => prepare(sql, values),
      run: async () => { calls.push({sql,params}); const result=sqlite.prepare(sql).run(...params); return {success:true,meta:{changes:Number(result.changes)}}; },
      first: async () => { calls.push({sql,params}); return sqlite.prepare(sql).get(...params) ?? null; },
      all: async () => { calls.push({sql,params}); return {success:true,results:sqlite.prepare(sql).all(...params)}; },
    };
  }
  return { db: {prepare} as unknown as D1Database, sqlite, calls };
}
