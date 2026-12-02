import { afterEach, describe, expect, test } from 'bun:test';

import { displayNumberLocale, localizeFigures, setDisplayNumberLocaleForTests } from '@/services/number-locale';

afterEach(() => setDisplayNumberLocaleForTests(undefined));

describe('localizeFigures', () => {
  test('groups an ungrouped balance (Pat, 2026-12-02: "12368.19" should read "12,368.19")', () => {
    setDisplayNumberLocaleForTests('en-US');
    expect(localizeFigures('12368.19 USDC')).toBe('12,368.19 USDC');
    expect(localizeFigures('1234567.00001 ETH')).toBe('1,234,567.00001 ETH');
  });

  test('en-US leaves canonical text that is already right untouched', () => {
    setDisplayNumberLocaleForTests('en-US');
    for (const text of ['$12,368.19', '+16.01 USDC', '<0.01 USDC', '3.08%', '$10.82k', '0.0006 ETH', '1,000', '…', 'Unavailable']) {
      expect(localizeFigures(text)).toBe(text);
    }
  });

  test('German: dot between thousands, comma before decimals', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(localizeFigures('12368.19 USDC')).toBe('12.368,19 USDC');
    expect(localizeFigures('$12,368.19')).toBe('$12.368,19');
    expect(localizeFigures('3.08%')).toBe('3,08%');
    expect(localizeFigures('$10.82k')).toBe('$10,82k');
    expect(localizeFigures('+16.01 USDC')).toBe('+16,01 USDC');
    expect(localizeFigures('<0.01 USDC')).toBe('<0,01 USDC');
    expect(localizeFigures('1,000 deposits')).toBe('1.000 deposits');
  });

  test('French groups with its own space and a decimal comma', () => {
    setDisplayNumberLocaleForTests('fr-FR');
    const group = new Intl.NumberFormat('fr-FR').formatToParts(12345).find((p) => p.type === 'group')!.value;
    expect(localizeFigures('12368.19 USDC')).toBe(`12${group}368,19 USDC`);
  });

  test('a year, a short count, hex, an id and a version are left alone', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(localizeFigures('Dec 2, 2026')).toBe('Dec 2, 2026');
    expect(localizeFigures('42 notes')).toBe('42 notes');
    expect(localizeFigures('0x7f457946582943595Ee3fc48cdE47C50C451BfFf')).toBe('0x7f457946582943595Ee3fc48cdE47C50C451BfFf');
    expect(localizeFigures('v1.8.0')).toBe('v1.8.0');
    expect(localizeFigures('PR #151')).toBe('PR #151');
  });

  test('the tail of a shortened hash is never grouped (claude review on #152)', () => {
    for (const locale of ['en-US', 'de-DE']) {
      setDisplayNumberLocaleForTests(locale);
      expect(localizeFigures('0xabcdef12…12345abc')).toBe('0xabcdef12…12345abc');
      expect(localizeFigures('12345abc')).toBe('12345abc');
      expect(localizeFigures('12345Bf')).toBe('12345Bf');
    }
    setDisplayNumberLocaleForTests('de-DE');
    expect(localizeFigures('$1.5M')).toBe('$1,5M');
  });

  test('a locale with its own digits keeps Latin separators', () => {
    setDisplayNumberLocaleForTests('ar-EG');
    expect(localizeFigures('1,234.5 USDC')).toBe('1,234.5 USDC');
  });

  test('a sentence-ending dot is not read as decimals', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(localizeFigures('You can shield up to 1,250.00 USDC.')).toBe('You can shield up to 1.250,00 USDC.');
  });

  test('no browser (tests, server render) draws en-US', () => {
    setDisplayNumberLocaleForTests(null);
    expect(displayNumberLocale()).toBe('en-US');
    expect(localizeFigures('12368.19')).toBe('12,368.19');
  });

  test('a malformed locale falls back to en-US separators', () => {
    setDisplayNumberLocaleForTests('not a locale!!');
    expect(localizeFigures('12368.19')).toBe('12,368.19');
  });
});
