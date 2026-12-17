import { describe, expect, it } from 'vitest';
import { conditionLabel } from './labels.ts';

describe('conditionLabel', () => {
  it('names a numbered group by its number', () => {
    expect(conditionLabel('(1)')).toBe('if group 1 matched');
  });

  it('names a named group by its name, in either quote style', () => {
    expect(conditionLabel('(<q>)')).toBe('if group “q” matched');
    expect(conditionLabel("('q')")).toBe('if group “q” matched');
  });
});
