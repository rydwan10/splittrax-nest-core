import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

describe('PlacesService', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const save = (placeRef: string, user: string = SEED_USERS.me) =>
    h.places.save(SEED_IDS.tripBali, user, {
      placeRef,
      name: 'Ubud Monkey Forest',
      category: 'attractions',
    });

  it('lists the trip picks only', () => {
    const picks = h.places.list(SEED_IDS.tripBali, SEED_USERS.me);
    expect(picks.map((p) => p.name).sort()).toEqual(['Melasti Beach', 'Warung Babi Guling']);
    expect(h.places.list(SEED_IDS.tripBandung, SEED_USERS.me)).toEqual([]);
  });

  it('saves a pick as the caller and logs place_saved', () => {
    const p = save('fake:ubud-monkey-forest', SEED_USERS.alya);
    expect(p).toMatchObject({
      tripId: SEED_IDS.tripBali,
      placeRef: 'fake:ubud-monkey-forest',
      category: 'attractions',
      savedByMemberId: SEED_IDS.memberAlya,
    });
    expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
      type: 'place_saved',
      actorName: 'Alya',
      title: 'Ubud Monkey Forest',
      refExists: true,
    });
  });

  it('keeps a client-provided id', () => {
    const id = '00000000-0000-4000-8000-0000000d0001';
    const p = h.places.save(SEED_IDS.tripBali, SEED_USERS.me, {
      id,
      placeRef: 'x',
      name: 'X',
      category: 'food',
    });
    expect(p.id).toBe(id);
  });

  it('refuses the same place twice in one trip but allows it in another', () => {
    save('fake:ubud-monkey-forest');
    expectApiError(() => save('fake:ubud-monkey-forest'), 409, 'PLACE_ALREADY_SAVED');
    expect(
      h.places.save(SEED_IDS.tripBandung, SEED_USERS.me, {
        placeRef: 'fake:ubud-monkey-forest',
        name: 'Ubud Monkey Forest',
        category: 'attractions',
      }).tripId,
    ).toBe(SEED_IDS.tripBandung);
  });

  it('removes a pick and flips refExists on its activity entry', () => {
    h.places.remove(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.placeWarung);
    expect(h.places.list(SEED_IDS.tripBali, SEED_USERS.me)).toHaveLength(1);
    const entry = h.activity
      .feed(SEED_USERS.me, { limit: 100 })
      .find((a) => a.refId === SEED_IDS.placeWarung);
    expect(entry?.refExists).toBe(false);
  });

  it('404s when removing something that is not there', () => {
    expectApiError(
      () => h.places.remove(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.expenseDinner),
      404,
      'PLACE_NOT_FOUND',
    );
  });

  it('is forbidden for non-members on every operation', () => {
    expectApiError(() => h.places.list(SEED_IDS.tripBali, SEED_USERS.other), 404, 'TRIP_NOT_FOUND');
    expectApiError(() => save('x', SEED_USERS.other), 404, 'TRIP_NOT_FOUND');
    expectApiError(
      () => h.places.remove(SEED_IDS.tripBali, SEED_USERS.other, SEED_IDS.placeWarung),
      404,
      'TRIP_NOT_FOUND',
    );
  });
});
