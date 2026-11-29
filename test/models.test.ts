import { expect, it } from 'vitest';
import fixture from './fixtures/events.json';
import { parseEvent } from '../src/models';
it('validates the fixture, keeps null categories, ignores unknown fields and rejects missing offsets or fields', () => {
  expect(fixture.events.map(parseEvent).filter(Boolean)).toHaveLength(6);
  expect(parseEvent({ ...fixture.events[0], category: null, extra: 'ignored' })).toMatchObject({ category: null });
  expect(parseEvent({ ...fixture.events[0], extra: 'ignored' })).not.toHaveProperty('extra');
  for (const field of ['start', 'end']) expect(parseEvent({ ...fixture.events[0], [field]: '2026-10-01T09:00:00' })).toBeNull();
  expect(parseEvent({ ...fixture.events[0], title: undefined })).toBeNull();
  expect(parseEvent({ ...fixture.events[0], start: '2026-02-30' })).toBeNull();
});
it('rejects invalid clock values instead of normalizing them to a different date', () => {
  for(const start of ['2026-10-10T24:00:00+05:00','2026-10-10T19:60:00+05:00','2026-10-10T19:00:60+05:00']) expect(parseEvent({...fixture.events[0],start})).toBeNull();
});
