/** The queue seam: the send port and its failure, and the consumer that decodes and settles a batch. */
export { QueueSendFailed, type IQueueSender } from './lib/sender/port.js';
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
