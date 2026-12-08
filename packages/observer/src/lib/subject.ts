/** The GoF Observer's Subject: the one place a change is announced and its reactions are attached. */

/** One reaction to a change. A promise it returns is not awaited; its rejection is reported. */
export type Observer<TChange> = ({ change }: { change: TChange }) => void;

/** What an observer that threw or rejected leaves: its error and the change it was handed. */
export type ObserverFailure<TChange> = { error: unknown; change: TChange };

/** Where an observer's failure goes, such as an error tracker; the other observers have still run. */
export type ObserverFailureReporter<TChange> = (failure: ObserverFailure<TChange>) => void;

/**
 * Hands every attached observer each change it is notified of. An observer that throws or rejects stops neither
 * the observers after it nor the caller of `notify`; its failure goes to the reporter the Subject was built with.
 */
export class Subject<TChange> {
  // each attach is its own registration, so one caller's detach never undoes another's attach
  readonly #registrations = new Map<Observer<TChange>, Set<symbol>>();
  readonly #report: ObserverFailureReporter<TChange>;

  constructor({ report }: { report: ObserverFailureReporter<TChange> }) {
    this.#report = report;
  }

  /**
   * Attaches the observer and answers the call that undoes this attach alone. An observer handed in by several
   * callers is notified once per change, until every one of them has detached.
   */
  attach({ observer }: { observer: Observer<TChange> }): () => void {
    const registration = Symbol('attach');
    const registrations = this.#registrations.get(observer) ?? new Set<symbol>();
    registrations.add(registration);
    this.#registrations.set(observer, registrations);
    return () => {
      const current = this.#registrations.get(observer);
      if (current?.delete(registration) && current.size === 0) {
        this.#registrations.delete(observer);
      }
    };
  }

  /** Detaches the observer for every caller that attached it. */
  detach({ observer }: { observer: Observer<TChange> }): void {
    this.#registrations.delete(observer);
  }

  /** Notifies the observers attached when it is called, in the order they were attached, and never throws. */
  notify({ change }: { change: TChange }): void {
    // a copy, so an observer that attaches or detaches changes the next notify and not this one
    for (const observer of Array.from(this.#registrations.keys())) {
      try {
        const settled: unknown = observer({ change });
        if (settled instanceof Promise) {
          settled.catch((error: unknown) => this.#fail({ error, change }));
        }
      } catch (error) {
        this.#fail({ error, change });
      }
    }
  }

  #fail(failure: ObserverFailure<TChange>): void {
    try {
      this.#report(failure);
    } catch (reporterError) {
      // a reporter that throws is a bug of its own; it is raised where nothing waits on it
      queueMicrotask(() => {
        throw reporterError;
      });
    }
  }
}
