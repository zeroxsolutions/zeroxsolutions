import { describeLocalTracks } from './local-tracks.js';

/** One transceiver as the peer connection reports it: the negotiated `mid`, over the outgoing track its sender carries. */
function transceiver(mid: string | null, track: { id: string; kind: string } | null): RTCRtpTransceiver {
  return { mid, sender: { track } } as unknown as RTCRtpTransceiver;
}

describe('describeLocalTracks', () => {
  it('describes each outgoing track by its mid, the track id and the kind', () => {
    const described = describeLocalTracks([
      transceiver('0', { id: 'mic', kind: 'audio' }),
      transceiver('1', { id: 'cam', kind: 'video' }),
    ]);

    expect(described).toEqual([
      { mid: '0', trackName: 'mic', kind: 'audio' },
      { mid: '1', trackName: 'cam', kind: 'video' },
    ]);
  });

  it('skips a transceiver whose sender carries no track', () => {
    const described = describeLocalTracks([transceiver('0', null), transceiver('1', { id: 'cam', kind: 'video' })]);

    expect(described).toEqual([{ mid: '1', trackName: 'cam', kind: 'video' }]);
  });

  it('skips a transceiver the offer has not assigned a mid to', () => {
    // A mid is assigned as part of setLocalDescription, so a transceiver added since the last offer has none
    // and the SFU has no way to route it.
    const described = describeLocalTracks([transceiver(null, { id: 'cam', kind: 'video' })]);

    expect(described).toEqual([]);
  });
});
