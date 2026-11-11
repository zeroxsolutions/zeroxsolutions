/** The Cloudflare runtime half: the send port backed by a worker's Queues producer binding, and the system's span value. */
export { CloudflareQueueSender } from './queue-sender.js';

/**
 * `messaging.system.name` for Cloudflare Queues. The conventions list no well-known value for it and
 * allow a custom one, so every app takes this one rather than spelling its own.
 */
export const CLOUDFLARE_QUEUES_SYSTEM = 'cloudflare_queues';
