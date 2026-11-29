import { expect, it } from 'vitest';
import fixture from './fixtures/events.json';
import { parseEvent } from '../src/models';
import { sortForDisplay, collectCategories } from '../src/ordering';
const events = fixture.events.map(e => parseEvent(e)!);
it('keeps Python ordering and category ranking, including unknown times and null categories', () => {
  expect(sortForDisplay([...events].reverse(), '2026-10-08').map(e => e.id)).toEqual([1,2,3,4,5,0].map(i => events[i].id));
  const timed = events[2], unknown = { ...timed, id: 'u', start: '2026-10-09', start_time_known: false };
  const morning = { ...timed, id: 'm', start: '2026-10-09T09:00:00+05:00' };
  expect(sortForDisplay([unknown, timed, morning], '2026-10-09')).toEqual([morning, timed, unknown]);
  const shorter = { ...events[0], end: '2026-10-20' };
  expect(sortForDisplay([events[0], shorter], '2026-10-08')).toEqual([shorter, events[0]]);
  expect(collectCategories([...events, { ...timed, category: null }]).map(c => c.slug)).toEqual(['education','workshops','community']);
  expect(collectCategories(events, 1)).toHaveLength(1);
});
