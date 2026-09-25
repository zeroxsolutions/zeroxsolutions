/** The eSMS half: the sender backed by eSMS's REST API, and the reader of its delivery callback. */
export { ESMS_CALLBACK_SOURCE_ADDRESSES, parseEsmsDeliveryReport } from './delivery-report.js';
export { EsmsSmsSender, type EsmsSmsSenderOptions } from './sender.js';
