import type { LocalTrack } from '@zeroxsolutions/realtime';

/** Describe the local media tracks a publish offer carries, for each transceiver with a negotiated `mid` and outgoing track. Pure. */
export function describeLocalTracks(transceivers: readonly RTCRtpTransceiver[]): LocalTrack[] {
  const tracks: LocalTrack[] = [];
  for (const transceiver of transceivers) {
    const track = transceiver.sender.track;
    if (track === null || transceiver.mid === null) {
      continue;
    }
    tracks.push({
      mid: transceiver.mid,
      trackName: track.id,
      kind: track.kind === 'video' ? 'video' : 'audio',
    });
  }
  return tracks;
}
