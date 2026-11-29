import { expect, it, vi } from 'vitest';
import fixture from './fixtures/events.json';
import { FeedClient, FeedUnavailable, firstOfSeries } from '../src/feed';
import { parseEvent } from '../src/models';
let serial = 0;
const url = () => `https://feed${++serial}.example/api`;
it('paginates in canonical order, deduplicates series and stops repeated cursors', async () => {
  const seen: URL[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input)); seen.push(u);
    expect(init?.redirect).toBe('follow'); expect(init?.signal).toBeDefined();
    expect(new Headers(init?.headers).get('accept')).toBe('application/json');
    return Response.json({events: seen.length === 1 ? fixture.events.slice(0,3) : fixture.events.slice(3), next_cursor: seen.length === 1 ? 'abc' : null});
  });
  const client = new FeedClient(url(), {fetch:fetcher});
  const result = await client.getEvents({when:'week',category:'education',lang:'ru'});
  expect(result.events).toHaveLength(5);
  expect([...seen[0].searchParams.keys()]).toEqual(['when','category','lang','limit']);
  expect([...seen[1].searchParams.keys()]).toEqual(['when','category','lang','limit','cursor']);
  expect(seen[1].searchParams.get('cursor')).toBe('abc');
  expect(firstOfSeries(fixture.events.map(e => parseEvent(e)!))).toHaveLength(5);
  const loop = vi.fn(async () => Response.json({events:[],next_cursor:'same'}));
  await new FeedClient(url(),{fetch:loop,maxPages:50}).getEvents({lang:'ru'});
  expect(loop).toHaveBeenCalledTimes(2);
  const endless = vi.fn(async () => Response.json({events:[],next_cursor:String(Math.random())}));
  await new FeedClient(url(),{fetch:endless,maxPages:50}).getEvents({lang:'ru'});
  expect(endless).toHaveBeenCalledTimes(5);
});
it('shares fresh cache across clients, deduplicates in flight, expires TTL and serves stale on failures', async () => {
  let time=0,fail=false;
  const fetcher=vi.fn(async()=>{if(fail) throw new Error('offline'); return Response.json(fixture);});
  const endpoint=url(), client=new FeedClient(endpoint,{fetch:fetcher,now:()=>time});
  const q={when:'today',lang:'ru' as const};
  const both=await Promise.all([client.getEvents(q),client.getEvents(q)]);
  expect(both[0]).toEqual(both[1]);expect(fetcher).toHaveBeenCalledTimes(1);
  time=299999; await new FeedClient(endpoint,{fetch:fetcher,now:()=>time}).getEvents(q);expect(fetcher).toHaveBeenCalledTimes(1);
  time=300000;fail=true;
  expect((await client.getEvents(q)).stale).toBe(true);
  await expect(client.getEvents({when:'tomorrow',lang:'ru'})).rejects.toBeInstanceOf(FeedUnavailable);
  fail=false; expect((await client.getEvents(q)).stale).toBe(false);expect(fetcher).toHaveBeenCalledTimes(4);
});
it.each([429,503])('honours %s Retry-After across query keys without treating an outage as empty', async status => {
  let time=0,down=true;
  const fetcher=vi.fn(async()=>down?new Response('',{status,headers:{'Retry-After':'120'}}):Response.json(fixture));
  const client=new FeedClient(url(),{fetch:fetcher,now:()=>time});
  await expect(client.getEvents({when:'today',lang:'ru'})).rejects.toBeInstanceOf(FeedUnavailable);
  time=119999;await expect(client.getEvents({when:'week',lang:'en'})).rejects.toBeInstanceOf(FeedUnavailable);
  expect(fetcher).toHaveBeenCalledTimes(1);
  time=120000;down=false;expect((await client.getEvents({lang:'en'})).stale).toBe(false);expect(fetcher).toHaveBeenCalledTimes(2);
});
it('defaults and caps Retry-After and serves stale cached events while cooling down', async () => {
  for(const [header,seconds] of [[null,60],['invalid',60],['9999',600]] as const) {
    let time=0,down=false;
    const fetcher=vi.fn(async()=>down?new Response('',{status:429,headers:header?{'Retry-After':header}:{}}):Response.json(fixture));
    const client=new FeedClient(url(),{fetch:fetcher,now:()=>time,ttlMs:1000});
    await client.getEvents({lang:'ru'});time=1000;down=true;
    expect((await client.getEvents({lang:'ru'})).stale).toBe(true);
    time+=seconds*1000-1;expect((await client.getEvents({lang:'ru'})).stale).toBe(true);expect(fetcher).toHaveBeenCalledTimes(2);
    time++;down=false;expect((await client.getEvents({lang:'ru'})).stale).toBe(false);expect(fetcher).toHaveBeenCalledTimes(3);
  }
});
it('rejects malformed inputs before making network requests', async () => {
  const fetcher=vi.fn(async()=>Response.json(fixture)),client=new FeedClient(url(),{fetch:fetcher});
  for(const category of ['','../x','UPPER','a b','a/b','a.b','x'.repeat(41),123]) await expect(client.getEvents({lang:'ru',category:category as string})).rejects.toThrow();
  await expect(client.getEvents({lang:'xx' as 'ru'})).rejects.toThrow();
  await expect(client.getEvents({lang:'ru',when:'yesterday'})).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  expect(()=>new FeedClient('ftp://example.com')).toThrow();
});
it('rejects cross-origin redirects, non-2xx, wrong JSON shapes and oversized streamed bodies', async () => {
  const redirected=Response.json(fixture);Object.defineProperty(redirected,'url',{value:'https://evil.example/api'});
  const responses=[redirected,new Response('',{status:308}),new Response('',{status:500}),Response.json({items:[]}),Response.json({events:[],error:{code:'unavailable'}}),new Response('not-json'),
    new Response('{}',{headers:{'Content-Length':String(6*1024*1024)}}),
    new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(5*1024*1024+1));controller.close();}}))];
  for(const response of responses) await expect(new FeedClient(url(),{fetch:async()=>response}).getEvents({lang:'ru'})).rejects.toBeInstanceOf(FeedUnavailable);
  const same=Response.json(fixture),endpoint=url();Object.defineProperty(same,'url',{value:`${new URL(endpoint).origin}/redirected`});
  expect((await new FeedClient(endpoint,{fetch:async()=>same}).getEvents({lang:'ru'})).events).toHaveLength(5);
});
it('evicts oldest cache entries and logs only ids of malformed events', async () => {
  const fetcher=vi.fn(async()=>Response.json(fixture)),client=new FeedClient(url(),{fetch:fetcher,maxCacheEntries:2});
  await client.getEvents({lang:'ru'});await client.getEvents({lang:'tk'});await client.getEvents({lang:'ru'});await client.getEvents({lang:'en'});await client.getEvents({lang:'ru'});
  expect(fetcher).toHaveBeenCalledTimes(4);
  const log=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    const bad={...fixture.events[0],start:'2026-10-01T12:00:00',title:'must not be logged'};
    const result=await new FeedClient(url(),{fetch:async()=>Response.json({...fixture,events:[bad,...fixture.events.slice(1)],next_cursor:{page:2}})}).getEvents({lang:'ru'});
    expect(result.events).toHaveLength(4);expect(log).toHaveBeenCalledExactlyOnceWith('Invalid event id',bad.id);
  } finally {log.mockRestore();}
});
