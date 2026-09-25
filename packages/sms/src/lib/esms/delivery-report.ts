import { SmsDeliveryReportInvalid } from '../sender/errors.js';
import type { SmsDeliveryReport } from '../sender/port.js';

/**
 * The addresses eSMS documents its callbacks as coming from (developers.esms.vn, "Callback Url").
 * eSMS signs nothing, so a product's callback route checks the caller's address against these and a
 * secret in its own path.
 */
export const ESMS_CALLBACK_SOURCE_ADDRESSES: readonly string[] = Object.freeze([
  '103.29.26.39',
  '103.29.26.80',
  '103.29.27.39',
]);

/** eSMS's `SendStatus` for a message whose sending has finished; `SendSuccess` and `SendFailed` then say how. */
const SENDING_FINISHED = 5;

/** The currency eSMS prices in. It has no minor unit, so a price is already in minor units. */
const PRICE_CURRENCY = 'VND';

/** The number `name` carries; `undefined` where it is absent or empty. Anything else refuses the report. */
function numberIn(query: URLSearchParams, name: string): number | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new SmsDeliveryReportInvalid();
  return value;
}

/**
 * Reads the query eSMS calls `CallbackUrl` with. Throws `SmsDeliveryReportInvalid` for a query with no
 * `SMSID`, or with a `SendStatus`, `SendSuccess`, `SendFailed` or `TotalPrice` that is not a number.
 */
export function parseEsmsDeliveryReport(query: URLSearchParams): SmsDeliveryReport {
  const messageId = query.get('SMSID');
  if (!messageId) throw new SmsDeliveryReportInvalid();

  const status = numberIn(query, 'SendStatus');
  const succeeded = numberIn(query, 'SendSuccess') ?? 0;
  const failed = numberIn(query, 'SendFailed') ?? 0;
  const price = numberIn(query, 'TotalPrice');
  const reference = query.get('RequestId');

  const outcome =
    status === SENDING_FINISHED && succeeded >= 1
      ? 'delivered'
      : status === SENDING_FINISHED && failed >= 1
        ? 'failed'
        : 'pending';

  return {
    messageId,
    ...(reference ? { reference } : {}),
    outcome,
    ...(price === undefined ? {} : { cost: { amount: Math.round(price), currency: PRICE_CURRENCY } }),
  };
}
