import { Subject, type ObserverFailure } from './subject.js';

type OrderCompleted = { orderId: string };

const COMPLETED: OrderCompleted = { orderId: 'order_1' };

function subjectReportingTo(failures: ObserverFailure<OrderCompleted>[]): Subject<OrderCompleted> {
  return new Subject<OrderCompleted>({ report: (failure) => failures.push(failure) });
}

describe('Subject', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hands every attached observer the change, in the order they were attached', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    subject.attach({ observer: ({ change }) => seen.push(`track ${change.orderId}`) });
    subject.attach({ observer: ({ change }) => seen.push(`clear ${change.orderId}`) });

    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['track order_1', 'clear order_1']);
  });

  it('stops notifying an observer once the detach attach answered is called', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const detach = subject.attach({ observer: ({ change }) => seen.push(`gone ${change.orderId}`) });
    subject.attach({ observer: ({ change }) => seen.push(`kept ${change.orderId}`) });

    detach();
    detach();
    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['kept order_1']);
  });

  it('keeps an observer two callers attached until both detach, each detach undoing only its own attach', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const observer = ({ change }: { change: OrderCompleted }): void => {
      seen.push(change.orderId);
    };
    const detachFirst = subject.attach({ observer });
    const detachSecond = subject.attach({ observer });

    detachFirst();
    detachFirst();
    subject.notify({ change: COMPLETED });
    detachSecond();
    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['order_1']);
  });

  it('leaves a later attach in place when a detach from an earlier one is called late', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const observer = ({ change }: { change: OrderCompleted }): void => {
      seen.push(change.orderId);
    };
    const staleDetach = subject.attach({ observer });
    subject.detach({ observer });
    subject.attach({ observer });

    staleDetach();
    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['order_1']);
  });

  it('stops notifying an observer handed to detach', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const observer = ({ change }: { change: OrderCompleted }): void => {
      seen.push(change.orderId);
    };
    subject.attach({ observer });

    subject.detach({ observer });
    subject.notify({ change: COMPLETED });

    expect(seen).toEqual([]);
  });

  it('notifies an observer attached twice once', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const observer = ({ change }: { change: OrderCompleted }): void => {
      seen.push(change.orderId);
    };
    subject.attach({ observer });
    subject.attach({ observer });

    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['order_1']);
  });

  it('runs the other observers and returns to the caller when one throws, and reports that one once', () => {
    const seen: string[] = [];
    const failures: ObserverFailure<OrderCompleted>[] = [];
    const subject = subjectReportingTo(failures);
    const refused = new Error('popup refused');
    subject.attach({ observer: () => seen.push('track') });
    subject.attach({
      observer: () => {
        throw refused;
      },
    });
    subject.attach({ observer: () => seen.push('remember') });

    expect(() => subject.notify({ change: COMPLETED })).not.toThrow();

    expect(seen).toEqual(['track', 'remember']);
    expect(failures).toEqual([{ error: refused, change: COMPLETED }]);
  });

  it('reports an observer whose promise rejects, without the caller awaiting it', async () => {
    const failures: ObserverFailure<OrderCompleted>[] = [];
    const subject = subjectReportingTo(failures);
    const offline = new Error('offline');
    subject.attach({ observer: () => Promise.reject(offline) });

    subject.notify({ change: COMPLETED });
    await new Promise((resolve) => setTimeout(resolve));

    expect(failures).toEqual([{ error: offline, change: COMPLETED }]);
  });

  it('notifies the observers attached when notify began, whatever an observer attaches or detaches', () => {
    const seen: string[] = [];
    const subject = subjectReportingTo([]);
    const late = (): void => {
      seen.push('late');
    };
    let detachSecond = (): void => undefined;
    subject.attach({
      observer: () => {
        seen.push('first');
        subject.attach({ observer: late });
        detachSecond();
      },
    });
    detachSecond = subject.attach({ observer: () => seen.push('second') });

    subject.notify({ change: COMPLETED });
    subject.notify({ change: COMPLETED });

    expect(seen).toEqual(['first', 'second', 'first', 'late']);
  });

  it('keeps notifying the rest when the reporter itself throws, and rethrows its error outside notify', () => {
    const seen: string[] = [];
    const reporterDown = new Error('reporter down');
    const deferred: (() => void)[] = [];
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => deferred.push(callback));
    const subject = new Subject<OrderCompleted>({
      report: (): never => {
        throw reporterDown;
      },
    });
    subject.attach({
      observer: () => {
        throw new Error('popup refused');
      },
    });
    subject.attach({ observer: () => seen.push('remember') });

    expect(() => subject.notify({ change: COMPLETED })).not.toThrow();
    expect(seen).toEqual(['remember']);
    expect(deferred).toHaveLength(1);
    expect(() => deferred[0]?.()).toThrow(reporterDown);
  });
});
