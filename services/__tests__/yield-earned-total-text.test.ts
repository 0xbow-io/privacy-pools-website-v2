import { expect, test } from 'bun:test';
import { yieldEarnedTotalText } from '../yield-earned';

test('a saved yield total stays until the live one is complete', () => {
  expect(yieldEarnedTotalText({ text: '$8.46+', loading: true }, '$3,302.87')).toBe('$3,302.87');
  expect(yieldEarnedTotalText({ text: null, loading: true }, '$3,302.87')).toBe('$3,302.87');
  expect(yieldEarnedTotalText({ text: '$3,310.02', loading: false }, '$3,302.87')).toBe('$3,310.02');
  // A row that will never resolve leaves a final lower bound.
  expect(yieldEarnedTotalText({ text: '$8.46+', loading: false }, '$3,302.87')).toBe('$8.46+');
});

test('without a saved total the known part shows', () => {
  expect(yieldEarnedTotalText({ text: '$8.46+', loading: true }, null)).toBe('$8.46+');
  expect(yieldEarnedTotalText({ text: null, loading: true }, undefined)).toBeNull();
  expect(yieldEarnedTotalText(null, '$3,302.87')).toBe('$3,302.87');
  expect(yieldEarnedTotalText(null, null)).toBeNull();
});
