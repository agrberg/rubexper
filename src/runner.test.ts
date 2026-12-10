import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Runner, TIME_LIMIT_MS } from './runner.ts';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  sent: { id: number }[] = [];

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: { id: number }): void {
    this.sent.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(data: unknown): void {
    this.onmessage?.({ data });
  }
}

async function started(worker: FakeWorker): Promise<number> {
  worker.emit('ready');
  await vi.waitFor(() => expect(worker.sent).toHaveLength(1));
  return worker.sent[0]!.id;
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Runner', () => {
  it('returns the Worker’s outcome for a row', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    const id = await started(FakeWorker.instances[0]!);
    FakeWorker.instances[0]!.emit({ id, outcome: { matched: false } });
    expect(await run).toEqual({ matched: false });
  });

  it('reports an error when the Worker fails to load', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    FakeWorker.instances[0]!.onerror?.();
    expect(await run).toEqual({ error: 'The Ruby engine did not load.' });
  });

  it('reports an error when the Worker says the engine failed to load', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    FakeWorker.instances[0]!.emit('failed');
    expect(await run).toEqual({ error: 'The Ruby engine did not load.' });
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
  });

  it('starts a new Worker and answers the next row after the engine failed to load', async () => {
    const runner = new Runner();
    const first = runner.run('a', '', 'a');
    FakeWorker.instances[0]!.emit('failed');
    expect(await first).toEqual({ error: 'The Ruby engine did not load.' });

    const second = runner.run('a', '', 'a');
    expect(FakeWorker.instances).toHaveLength(2);
    const id = await started(FakeWorker.instances[1]!);
    FakeWorker.instances[1]!.emit({ id, outcome: { matched: false } });
    expect(await second).toEqual({ matched: false });
  });

  it('reports an error when the Worker fails during a row', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    await started(FakeWorker.instances[0]!);
    FakeWorker.instances[0]!.onerror?.();
    expect(await run).toEqual({ error: 'The Ruby engine did not load.' });
  });

  it('ends the Worker when a row takes longer than the limit, and starts a new one for the next row', async () => {
    vi.useFakeTimers();
    const runner = new Runner();
    const first = runner.run('a', '', 'a');
    await started(FakeWorker.instances[0]!);
    vi.advanceTimersByTime(TIME_LIMIT_MS);
    expect(await first).toEqual({ timedOut: true });
    expect(FakeWorker.instances[0]!.terminated).toBe(true);

    void runner.run('a', '', 'b');
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('keeps the Worker when a row answers inside the limit', async () => {
    vi.useFakeTimers();
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    const id = await started(FakeWorker.instances[0]!);
    vi.advanceTimersByTime(TIME_LIMIT_MS / 2);
    FakeWorker.instances[0]!.emit({ id, outcome: { matched: false } });
    await run;
    vi.advanceTimersByTime(TIME_LIMIT_MS * 2);
    expect(FakeWorker.instances[0]!.terminated).toBe(false);
  });

  it('keeps an idle Worker on cancel, so the next row finds the compiled pattern', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    const id = await started(FakeWorker.instances[0]!);
    FakeWorker.instances[0]!.emit({ id, outcome: { matched: false } });
    await run;

    runner.cancel();
    void runner.run('a', '', 'b');
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0]!.terminated).toBe(false);
  });

  it('ends the Worker when it cancels a row in progress', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    await started(FakeWorker.instances[0]!);
    runner.cancel();
    expect(await run).toEqual({ cancelled: true });
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
  });

  it('drops a row that was cancelled before the Worker was ready', async () => {
    const runner = new Runner();
    const run = runner.run('a', '', 'a');
    runner.cancel();
    FakeWorker.instances[0]!.emit('ready');
    expect(await run).toEqual({ cancelled: true });
    expect(FakeWorker.instances[0]!.sent).toHaveLength(0);
  });
});
