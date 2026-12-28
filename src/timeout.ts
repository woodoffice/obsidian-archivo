export const REQUEST_TIMEOUT_MS = 6500;

export interface TimerHost {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, host: TimerHost = window): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = host.setTimeout(() => {
      reject(new Error(`Request timed out after ${ms} ms`));
    }, ms);
    promise.then(
      value => {
        host.clearTimeout(timer);
        resolve(value);
      },
      err => {
        host.clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}
