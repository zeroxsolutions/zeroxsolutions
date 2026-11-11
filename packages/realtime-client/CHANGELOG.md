## 0.1.6 (2026-11-11)

This was a version bump only for @zeroxsolutions/realtime-client to align it with other projects, there were no code changes.

## 0.1.5 (2026-09-16)

This was a version bump only for @zeroxsolutions/realtime-client to align it with other projects, there were no code changes.

## 0.1.4 (2026-09-07)

This was a version bump only for @zeroxsolutions/realtime-client to align it with other projects, there were no code changes.

## 0.1.3 (2026-08-30)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/realtime to 0.2.1

## 0.1.2 (2026-08-30)

### 🩹 Fixes

- **realtime-client:** keep the room error when the socket closes ([861aeeb](https://github.com/zeroxsolutions/zeroxsolutions/commit/861aeeb))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.1.1 (2026-08-30)

This was a version bump only for @zeroxsolutions/realtime-client to align it with other projects, there were no code changes.

## 0.1.0 (2026-08-29)

### 🚀 Features

- **realtime-client:** add the React binding behind ./react ([5e1eafd](https://github.com/zeroxsolutions/zeroxsolutions/commit/5e1eafd))
- **realtime-client:** add the browser signaling transport ([06df2b1](https://github.com/zeroxsolutions/zeroxsolutions/commit/06df2b1))

### 🩹 Fixes

- **realtime-client:** refuse an outbound frame the room would refuse ([6e80fbe](https://github.com/zeroxsolutions/zeroxsolutions/commit/6e80fbe))
- **realtime-client:** clear the whole room on every exit from one ([851fb79](https://github.com/zeroxsolutions/zeroxsolutions/commit/851fb79))
- ⚠️ send and accept only the two fields a subscribe needs ([eef5e7a](https://github.com/zeroxsolutions/zeroxsolutions/commit/eef5e7a))
- **realtime-client:** rebuild a participant stream per track ([f678a1f](https://github.com/zeroxsolutions/zeroxsolutions/commit/f678a1f))
- **realtime-client:** clear the room a leave leaves behind ([c138512](https://github.com/zeroxsolutions/zeroxsolutions/commit/c138512))
- **realtime-client:** scope the connect cancellation to one run ([3df7b16](https://github.com/zeroxsolutions/zeroxsolutions/commit/3df7b16))
- **realtime-client:** keep the room open on a server error frame ([335856d](https://github.com/zeroxsolutions/zeroxsolutions/commit/335856d))
- **realtime-client:** treat a renegotiate answer as an ack ([6fd5b26](https://github.com/zeroxsolutions/zeroxsolutions/commit/6fd5b26))
- **realtime-client:** own every publish/subscribe/answer rejection ([532e950](https://github.com/zeroxsolutions/zeroxsolutions/commit/532e950))
- **realtime-client:** guard publish() and applyAnswer() against leave-during-negotiation ([a58382a](https://github.com/zeroxsolutions/zeroxsolutions/commit/a58382a))
- **realtime-client:** close the react binding's leave-during-connect race ([f78db19](https://github.com/zeroxsolutions/zeroxsolutions/commit/f78db19))

### 💅 Refactors

- ⚠️ **realtime:** publish only the contract each entry documents ([a8627c1](https://github.com/zeroxsolutions/zeroxsolutions/commit/a8627c1))

### ⚠️ Breaking Changes

- send and accept only the two fields a subscribe needs ([eef5e7a](https://github.com/zeroxsolutions/zeroxsolutions/commit/eef5e7a))
  subscribedTrackSchema and localTrackSchema reject undeclared
  keys. A caller passing a whole RemoteTrack to a subscribe frame was accepted and
  trimmed, and is now refused.
- **realtime:** publish only the contract each entry documents ([a8627c1](https://github.com/zeroxsolutions/zeroxsolutions/commit/a8627c1))
  the nine presence reducers and the per-variant frame schemas are
  no longer exported; `./server` publishes `createRealtime` with the machine, presence
  and port types, and the root publishes the wire schemas and their types.

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/realtime to 0.2.0

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú
