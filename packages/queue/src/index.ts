/**
 * The queue seam: the send port and its failure, the consumer that decodes and settles a batch, and the
 * span over one message sent or processed.
 */
export { QueueSendFailed, type IQueueSender } from './lib/sender/port.js';
export { TracedQueueSender } from './lib/sender/traced-queue-sender.js';
export type {
  IQueueDecoder,
  IQueueHandler,
  QueueDecodeIssue,
  QueueDecoding,
  QueueFailure,
  QueueMessage,
  QueueRejection,
} from './lib/consumer/port.js';
export { QueueConsumer } from './lib/consumer/queue-consumer.js';
export { SchemaQueueDecoder } from './lib/consumer/schema-queue-decoder.js';
export {
  recordMessageProcessSpan,
  recordMessageSendSpan,
  type EnterSpan,
  type MessageSpan,
  type MessagingTarget,
} from './lib/tracing/message-span.js';
