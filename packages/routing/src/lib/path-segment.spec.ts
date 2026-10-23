import { pathSegment } from './path-segment.js';

type TripId = `trip_${string}`;

describe('pathSegment', () => {
  it('escapes a segment that names a path of its own, so it cannot climb out of the route', () => {
    expect(pathSegment('trip_../x')).toBe('trip_..%2Fx');
  });

  it('escapes what would start a query or a fragment, or read as an escape itself', () => {
    expect(pathSegment('trip_a?b#c%d')).toBe('trip_a%3Fb%23c%25d');
  });

  it('leaves a TypeID as it is', () => {
    expect(pathSegment('trip_01h455vb4pex5vsknk084sn02q')).toBe('trip_01h455vb4pex5vsknk084sn02q');
  });

  it("keeps the segment's type, so a typed path param takes it", () => {
    const id: TripId = 'trip_01h455vb4pex5vsknk084sn02q';
    const segment: TripId = pathSegment(id);
    // @ts-expect-error - a plain string is no trip id, before or after escaping
    const word: TripId = pathSegment('new' as string);
    void [segment, word];
  });
});
