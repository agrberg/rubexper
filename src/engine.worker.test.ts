import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { load } from 'ruby-onigmo-wasm';
import { compilePattern, matchRow } from './match.ts';

vi.mock('ruby-onigmo-wasm', () => ({ load: vi.fn() }));
vi.mock('./match.ts', () => ({ compilePattern: vi.fn(), matchRow: vi.fn() }));

type Handler = (event: { data: { id: number; source: string; flags: string; text: string } }) => Promise<void>;

const scope = { onmessage: null as Handler | null, postMessage: vi.fn() };

async function startWorker(): Promise<void> {
  vi.resetModules();
  await import('./engine.worker.ts');
}

beforeEach(() => {
  scope.onmessage = null;
  scope.postMessage.mockReset();
  vi.stubGlobal('self', scope);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('engine worker', () => {
  it('says ready once the engine has loaded', async () => {
    vi.mocked(load).mockResolvedValue({} as Awaited<ReturnType<typeof load>>);
    await startWorker();
    await vi.waitFor(() => expect(scope.postMessage).toHaveBeenCalledWith('ready'));
  });

  it('says failed when the engine does not load', async () => {
    vi.mocked(load).mockRejectedValue(new Error('wasm fetch failed'));
    await startWorker();
    await vi.waitFor(() => expect(scope.postMessage).toHaveBeenCalledWith('failed'));
    expect(scope.postMessage).not.toHaveBeenCalledWith('ready');
  });

  it('replies with the error message when matching throws', async () => {
    vi.mocked(load).mockResolvedValue({} as Awaited<ReturnType<typeof load>>);
    vi.mocked(compilePattern).mockReturnValue({ regex: {} as never });
    vi.mocked(matchRow).mockImplementation(() => {
      throw new Error('search failed');
    });
    await startWorker();
    await scope.onmessage!({ data: { id: 7, source: 'a', flags: '', text: 'a' } });
    expect(scope.postMessage).toHaveBeenCalledWith({ id: 7, outcome: { error: 'search failed' } });
  });
});
