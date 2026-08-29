import * as entry from './index.js';

describe('the root entry', () => {
  it('publishes the wire contract and nothing else', () => {
    expect(Object.keys(entry).sort()).toEqual([
      'clientMessageSchema',
      'localTrackSchema',
      'negotiationContextSchema',
      'participantSchema',
      'remoteTrackSchema',
      'serverMessageSchema',
      'subscribedTrackSchema',
    ]);
  });
});
