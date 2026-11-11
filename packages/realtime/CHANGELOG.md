## 0.2.4 (2026-11-11)

This was a version bump only for @zeroxsolutions/realtime to align it with other projects, there were no code changes.

## 0.2.3 (2026-09-16)

This was a version bump only for @zeroxsolutions/realtime to align it with other projects, there were no code changes.

## 0.2.2 (2026-09-07)

This was a version bump only for @zeroxsolutions/realtime to align it with other projects, there were no code changes.

## 0.2.1 (2026-08-30)

### 🚀 Features

- **realtime:** publish the caller-identity contract from ./server ([4e5f938](https://github.com/zeroxsolutions/zeroxsolutions/commit/4e5f938))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.2.0 (2026-08-29)

### 🚀 Features

- **realtime-client:** add the React binding behind ./react ([5e1eafd](https://github.com/zeroxsolutions/zeroxsolutions/commit/5e1eafd))
- **realtime-client:** add the browser signaling transport ([06df2b1](https://github.com/zeroxsolutions/zeroxsolutions/commit/06df2b1))
- **realtime:** add the Cloudflare provider, room and upgrade hop ([24962f5](https://github.com/zeroxsolutions/zeroxsolutions/commit/24962f5))
- **realtime:** add the room session machine behind ./server ([2ea12ae](https://github.com/zeroxsolutions/zeroxsolutions/commit/2ea12ae))
- **realtime:** add the presence and track reducers ([0d0b602](https://github.com/zeroxsolutions/zeroxsolutions/commit/0d0b602))
- **realtime:** add the signaling wire contract ([63651d3](https://github.com/zeroxsolutions/zeroxsolutions/commit/63651d3))

### 🩹 Fixes

- **realtime:** count one frame in one unit on both transports ([555e50b](https://github.com/zeroxsolutions/zeroxsolutions/commit/555e50b))
- **realtime:** serialize the frames one room handles ([3384e76](https://github.com/zeroxsolutions/zeroxsolutions/commit/3384e76))
- ⚠️ send and accept only the two fields a subscribe needs ([eef5e7a](https://github.com/zeroxsolutions/zeroxsolutions/commit/eef5e7a))
- **realtime:** give the caller id a contract the hop checks ([d4f5f45](https://github.com/zeroxsolutions/zeroxsolutions/commit/d4f5f45))
- **realtime:** bound a signaling frame before it is parsed ([3d352a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/3d352a6))
- **realtime:** refuse every media frame from a socket that never joined ([17cb9f2](https://github.com/zeroxsolutions/zeroxsolutions/commit/17cb9f2))
- **realtime:** bound what one frame carries and what a room advertises ([b939c97](https://github.com/zeroxsolutions/zeroxsolutions/commit/b939c97))
- **realtime:** take only the pair a pull needs from a subscribe ([3fcb390](https://github.com/zeroxsolutions/zeroxsolutions/commit/3fcb390))
- **realtime:** refuse an undeclared key on every client frame ([c197ba4](https://github.com/zeroxsolutions/zeroxsolutions/commit/c197ba4))
- ⚠️ **realtime:** stamp the caller onto the upgrade hop ([9ff4f78](https://github.com/zeroxsolutions/zeroxsolutions/commit/9ff4f78))
- **realtime:** refuse a subscribe the room never advertised ([2b2accf](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b2accf))
- **realtime:** correct README wiring example and entry points ([df792a0](https://github.com/zeroxsolutions/zeroxsolutions/commit/df792a0))

### 💅 Refactors

- ⚠️ **realtime:** publish only the contract each entry documents ([fa56e43](https://github.com/zeroxsolutions/zeroxsolutions/commit/fa56e43))

### ⚠️ Breaking Changes

- send and accept only the two fields a subscribe needs ([eef5e7a](https://github.com/zeroxsolutions/zeroxsolutions/commit/eef5e7a))
  subscribedTrackSchema and localTrackSchema reject undeclared
  keys. A caller passing a whole RemoteTrack to a subscribe frame was accepted and
  trimmed, and is now refused.
- **realtime:** publish only the contract each entry documents ([fa56e43](https://github.com/zeroxsolutions/zeroxsolutions/commit/fa56e43))
  the nine presence reducers and the per-variant frame schemas are
  no longer exported; `./server` publishes `createRealtime` with the machine, presence
  and port types, and the root publishes the wire schemas and their types.
- **realtime:** stamp the caller onto the upgrade hop ([9ff4f78](https://github.com/zeroxsolutions/zeroxsolutions/commit/9ff4f78))
  the `realtimeUpgrade` handler takes `(request, { key, userId })`
  in place of `(request, key)`, and `createRealtime` no longer accepts `identity`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú
