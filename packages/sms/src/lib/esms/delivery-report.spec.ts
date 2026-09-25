import { SmsDeliveryReportInvalid } from '../sender/errors.js';
import { ESMS_CALLBACK_SOURCE_ADDRESSES, parseEsmsDeliveryReport } from './delivery-report.js';

/** The query string of a callback, as eSMS calls `CallbackUrl` with it. */
function callback(query: string): URLSearchParams {
  return new URLSearchParams(query);
}

describe('parseEsmsDeliveryReport', () => {
  it('reads a delivered message, its reference and its price', () => {
    // eSMS's own Viber sample (developers.esms.vn, "Callback Url"), with a RequestId set.
    const report = parseEsmsDeliveryReport(
      callback(
        'SMSID=849fe08c19294b02857cf91687021a50250&SendFailed=0&SendStatus=5&SendSuccess=1&TotalPrice=470.0000&TotalReceiver=1&TotalSent=1&RequestId=msg_01j9&TypeId=23&telcoid=2&phonenumber=0901888484',
      ),
    );

    expect(report).toEqual({
      messageId: '849fe08c19294b02857cf91687021a50250',
      reference: 'msg_01j9',
      outcome: 'delivered',
      cost: { amount: 470, currency: 'VND' },
    });
  });

  it('reads a failed customer-care message, and no reference when RequestId is empty', () => {
    // eSMS's own customer-care sample, as printed.
    const report = parseEsmsDeliveryReport(
      callback(
        'SMSID=dc712784-9c5f-4c69-b9a8-ea69d56adc9a87&SendFailed=2&SendStatus=5&SendSuccess=0&TotalPrice=0.0000&TotalReceiver=2&TotalSent=2&RequestId=&TypeId=2&telcoid=1&phonenumber=0901888484&switchsmsid=',
      ),
    );

    expect(report).toEqual({
      messageId: 'dc712784-9c5f-4c69-b9a8-ea69d56adc9a87',
      outcome: 'failed',
      cost: { amount: 0, currency: 'VND' },
    });
  });

  it('carries no phone number, though the callback does', () => {
    const report = parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=5&SendSuccess=1&phonenumber=0901888484'));

    expect(JSON.stringify(report)).not.toContain('0901888484');
  });

  it('reads a message still being sent as pending', () => {
    expect(parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=7')).outcome).toBe('pending');
  });

  it('reads a finished message with no count as pending', () => {
    // Neither count says what happened, so the report does not guess delivered.
    expect(parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=5&SendSuccess=0&SendFailed=0')).outcome).toBe(
      'pending',
    );
  });

  it('refuses a callback with no message id', () => {
    expect(() => parseEsmsDeliveryReport(callback('SendStatus=5&SendSuccess=1'))).toThrow(SmsDeliveryReportInvalid);
  });

  it.each(['SendStatus', 'SendSuccess', 'SendFailed', 'TotalPrice'])(
    'refuses a callback whose %s is not a number',
    (field) => {
      expect(() => parseEsmsDeliveryReport(callback(`SMSID=sms-1&${field}=abc`))).toThrow(SmsDeliveryReportInvalid);
    },
  );
});

describe('ESMS_CALLBACK_SOURCE_ADDRESSES', () => {
  it('lists the three addresses eSMS documents its callbacks as coming from', () => {
    expect(ESMS_CALLBACK_SOURCE_ADDRESSES).toEqual(['103.29.26.39', '103.29.26.80', '103.29.27.39']);
  });

  it('is frozen, so a caller cannot mutate the shared array', () => {
    const mutable = ESMS_CALLBACK_SOURCE_ADDRESSES as unknown as string[];

    expect(() => mutable.push('9.9.9.9')).toThrow(TypeError);
  });
});
