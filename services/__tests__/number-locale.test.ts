import { afterEach, describe, expect, test } from 'bun:test';

import { displayNumberLocale, localizeFigures, readTypedAmount, setDisplayNumberLocaleForTests } from '@/services/number-locale';
import { amountInputDisplay, typedAmountDisplay } from '@/services/token-format';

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

  test('en-IN groups in lakhs like the browser does (Matthew on #152)', () => {
    setDisplayNumberLocaleForTests('en-IN');
    expect(localizeFigures('1234567.50 USDC')).toBe('12,34,567.50 USDC');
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

describe('readTypedAmount (Matthew on #152: "12,50" typed in de-DE must not become 1250)', () => {
  test('en-US: commas are thousands, as before', () => {
    setDisplayNumberLocaleForTests('en-US');
    expect(readTypedAmount('4,526.50')).toBe('4526.50');
    expect(readTypedAmount('12.50')).toBe('12.50');
  });

  test('de-DE: the comma is the decimal mark', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(readTypedAmount('12,50')).toBe('12.50');
    expect(readTypedAmount('1.250,50')).toBe('1250.50');
    expect(readTypedAmount('12.368,19')).toBe('12368.19');
    expect(readTypedAmount('1.000.000')).toBe('1000000');
  });

  test('de-DE: a pasted English figure keeps its value, a lone dot is a decimal', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(readTypedAmount('1,250.50')).toBe('1250.50');
    expect(readTypedAmount('0.5')).toBe('0.5');
    expect(readTypedAmount('1.250')).toBe('1.250');
  });

  test('fr-FR: spaces between thousands are dropped', () => {
    setDisplayNumberLocaleForTests('fr-FR');
    expect(readTypedAmount('12 368,19')).toBe('12368.19');
    expect(readTypedAmount('12 368,19')).toBe('12368.19');
  });

  test('canonical text from code reads back unchanged in every locale', () => {
    for (const locale of ['en-US', 'de-DE', 'fr-FR']) {
      setDisplayNumberLocaleForTests(locale);
      for (const canonical of ['0', '12.5', '1.234', '0.000001', '4526.']) expect(readTypedAmount(canonical)).toBe(canonical);
    }
  });
});

describe('amountInputDisplay', () => {
  test('shows the resting value in the reader format and keeps a trailing mark', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(amountInputDisplay('4526.5', false)).toBe('4.526,5');
    expect(amountInputDisplay('4526.', false)).toBe('4.526,');
    expect(amountInputDisplay('4526.5', true)).toBe('4526,5');
    setDisplayNumberLocaleForTests('en-US');
    expect(amountInputDisplay('4526.', false)).toBe('4,526.');
  });
});

describe('editing an amount never mixes the two marks (Zeeshan on #152)', () => {
  test('de-DE: the focused field shows a decimal comma, and a stray mark is not a new decimal', () => {
    setDisplayNumberLocaleForTests('de-DE');
    expect(typedAmountDisplay('4526.5')).toBe('4526,5');
    expect(amountInputDisplay('4526.5', true)).toBe('4526,5');
    // a second comma typed after "4526,5" is a stray keystroke: never 45265
    expect(readTypedAmount('4526,5,')).toBe('4526.5');
    // the old canonical field text plus a comma: drop the trailing comma
    expect(readTypedAmount('4526.5,')).toBe('4526.5');
    expect(readTypedAmount('1,2,3')).toBe('1.23');
    expect(readTypedAmount('1,250,000')).toBe('1250000');
  });

  test('en-US: the focused field is unchanged', () => {
    setDisplayNumberLocaleForTests('en-US');
    expect(typedAmountDisplay('4526.5')).toBe('4526.5');
    expect(amountInputDisplay('4526.5', true)).toBe('4526.5');
  });
});

describe('a resting whole amount reads back as itself (Matthew on #152)', () => {
  test('de-DE: 1250 rests as 1.250,00, and pasting that back is 1250', () => {
    setDisplayNumberLocaleForTests('de-DE');
    const shown = amountInputDisplay('1250', false);
    expect(shown).toBe('1.250,00');
    expect(readTypedAmount(shown)).toBe('1250.00');
    expect(amountInputDisplay('450', false)).toBe('450');
    expect(readTypedAmount(amountInputDisplay('1250.5', false))).toBe('1250.5');
  });

  test('en-US: unchanged', () => {
    setDisplayNumberLocaleForTests('en-US');
    expect(amountInputDisplay('1250', false)).toBe('1,250');
    expect(readTypedAmount('1,250')).toBe('1250');
  });
});
