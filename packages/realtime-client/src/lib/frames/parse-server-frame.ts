import { type ServerMessage, serverMessageSchema } from '@zeroxsolutions/realtime';

/** Parse one inbound WebSocket frame into a typed `ServerMessage`, validated against the shared schema; a malformed frame returns null. */
export function parseServerFrame(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string') {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = serverMessageSchema.safeParse(json);
  return result.success ? result.data : null;
}
