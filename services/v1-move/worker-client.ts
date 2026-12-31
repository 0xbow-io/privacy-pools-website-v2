// The page's side of public/v1-move-worker.js.
import type { V1WorkerErrorCode, V1WorkerRequest, V1WorkerResults } from '@/services/v1-move/types';

export class V1WorkerError extends Error {
  constructor(readonly code: V1WorkerErrorCode) {
    super(`v1 worker: ${code}`);
    this.name = 'V1WorkerError';
  }
}

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

export class V1MoveWorker {
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private calls = 0;

  constructor(create: () => Worker = () => new Worker('/v1-move-worker.js')) {
    this.worker = create();
    this.worker.addEventListener('message', (event: MessageEvent) => {
      const { call, ok, result, code } = event.data as {
        call: number; ok: boolean; result?: unknown; code?: V1WorkerErrorCode;
      };
      const waiting = this.pending.get(call);
      if (!waiting) return;
      this.pending.delete(call);
      if (ok) waiting.resolve(result);
      else waiting.reject(new V1WorkerError(code ?? 'worker'));
    });
    this.worker.addEventListener('error', () => this.failAll());
  }

  call<T extends V1WorkerRequest['type']>(request: Extract<V1WorkerRequest, { type: T }>): Promise<V1WorkerResults[T]> {
    const call = ++this.calls;
    return new Promise((resolve, reject) => {
      this.pending.set(call, { resolve: resolve as (value: unknown) => void, reject });
      this.worker.postMessage({ ...request, call });
    });
  }

  /** Ends the worker, and with it the phrase and every key made from it. */
  close(): void {
    this.worker.terminate();
    this.failAll();
  }

  private failAll() {
    for (const { reject } of this.pending.values()) reject(new V1WorkerError('worker'));
    this.pending.clear();
  }
}
