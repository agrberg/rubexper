import { load } from 'ruby-onigmo-wasm';
import { compilePattern, matchRow } from './match.ts';

interface EngineRequest {
  id: number;
  source: string;
  flags: string;
  text: string;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<EngineRequest>) => void) | null;
  postMessage(message: unknown): void;
};

const engine = load();
let current: { key: string; compiled: ReturnType<typeof compilePattern> } | undefined;

scope.onmessage = async ({ data: { id, source, flags, text } }) => {
  try {
    const oni = await engine;
    const key = `${flags}/${source}`;
    if (current?.key !== key) {
      if (current && 'regex' in current.compiled) current.compiled.regex.free();
      current = { key, compiled: compilePattern(oni, source, flags) };
    }
    const { compiled } = current;
    scope.postMessage({ id, outcome: 'regex' in compiled ? matchRow(compiled.regex, text) : compiled });
  } catch (error) {
    scope.postMessage({ id, outcome: { error: error instanceof Error ? error.message : String(error) } });
  }
};

// A rejected promise in a Worker does not reach the page's `onerror`, so a failed load is reported by message.
void engine.then(
  () => scope.postMessage('ready'),
  () => scope.postMessage('failed'),
);
