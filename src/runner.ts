import type { RowResult } from './match.ts';

export const TIME_LIMIT_MS = 1000;
const LOAD_ERROR = 'The Ruby engine did not load.';

export type Outcome = RowResult | { error: string } | { timedOut: true } | { cancelled: true };

interface Reply {
  id: number;
  outcome: RowResult | { error: string };
}

interface Pending {
  id: number;
  settle: (outcome: Outcome) => void;
}

// Runs one row at a time in a Worker. A search cannot stop part way, so a row that takes longer than the limit ends the Worker.
export class Runner {
  #worker: Worker | undefined;
  #ready: Promise<void> | undefined;
  #releaseReady: (() => void) | undefined;
  #pending: Pending | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #lastId = 0;
  #epoch = 0;
  #loadFailed = false;

  async run(source: string, flags: string, text: string): Promise<Outcome> {
    const epoch = this.#epoch;
    this.#loadFailed = false;
    const worker = this.#start();
    await this.#ready;
    if (this.#loadFailed) return { error: LOAD_ERROR };
    if (epoch !== this.#epoch || this.#worker !== worker) return { cancelled: true };
    return new Promise((settle) => {
      const id = ++this.#lastId;
      this.#pending = { id, settle };
      this.#timer = setTimeout(() => {
        this.#pending = undefined;
        this.#kill();
        settle({ timedOut: true });
      }, TIME_LIMIT_MS);
      worker.postMessage({ id, source, flags, text });
    });
  }

  // An idle Worker stays alive, so the next row finds the compiled pattern.
  cancel(): void {
    this.#epoch++;
    const pending = this.#pending;
    if (!pending) return;
    this.#pending = undefined;
    this.#kill();
    pending.settle({ cancelled: true });
  }

  #start(): Worker {
    if (this.#worker) return this.#worker;
    const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    this.#worker = worker;
    this.#ready = new Promise((resolve) => (this.#releaseReady = resolve));
    worker.onmessage = (event: MessageEvent<Reply | 'ready' | 'failed'>) => {
      if (event.data === 'ready') return this.#releaseReady?.();
      if (event.data === 'failed') return this.#fail();
      const { id, outcome } = event.data;
      if (this.#pending?.id !== id) return;
      const { settle } = this.#pending;
      this.#pending = undefined;
      clearTimeout(this.#timer);
      settle(outcome);
    };
    worker.onerror = () => this.#fail();
    return worker;
  }

  #fail(): void {
    const pending = this.#pending;
    this.#pending = undefined;
    this.#kill();
    if (pending) pending.settle({ error: LOAD_ERROR });
    else this.#loadFailed = true;
  }

  #kill(): void {
    clearTimeout(this.#timer);
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#releaseReady?.();
    this.#releaseReady = undefined;
    this.#ready = undefined;
  }
}
