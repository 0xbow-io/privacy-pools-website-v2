import { afterEach, describe, expect, test } from 'bun:test';
import { armAutoSignAfterConnect, disarmAutoSignAfterConnect, peekAutoSignArm } from '../auto-sign-after-connect';
import { canOpenShieldFor, hasShieldForIntent, openShieldFor, registerShieldForOpener, setShieldForIntent, statesShieldForIntent } from '../shield-for-intent';

const ADDR = '0xabcdef0000000000000000000000000000000001';
const card = { onShieldTab: true, recipientOpen: true, recipientUnregistered: false, converts: false, nonEvmChain: false };

afterEach(() => { setShieldForIntent(false); disarmAutoSignAfterConnect(); });

describe('shield for someone else: connecting asks for no sign-in', () => {
  test('a connect with the intent stated arms nothing, and drops an older arm', () => {
    armAutoSignAfterConnect(ADDR);
    expect(peekAutoSignArm()?.address).toBe(ADDR);
    setShieldForIntent(true);
    armAutoSignAfterConnect(ADDR);
    expect(peekAutoSignArm()).toBeNull();
  });

  test('any other connect still arms the sign-in', () => {
    expect(hasShieldForIntent()).toBe(false);
    armAutoSignAfterConnect(ADDR);
    expect(peekAutoSignArm()?.address).toBe(ADDR);
  });

  test('only a deposit that stays on the no-sign-in path states it', () => {
    expect(statesShieldForIntent(card)).toBe(true);
    expect(statesShieldForIntent({ ...card, onShieldTab: false })).toBe(false);
    expect(statesShieldForIntent({ ...card, recipientOpen: false })).toBe(false);
    expect(statesShieldForIntent({ ...card, recipientUnregistered: true })).toBe(false);
    expect(statesShieldForIntent({ ...card, converts: true })).toBe(false);
    expect(statesShieldForIntent({ ...card, nonEvmChain: true })).toBe(false);
  });

  test('a card that goes away takes only its own opener with it', () => {
    const opened: string[] = [];
    const closeFirst = registerShieldForOpener(() => opened.push('first'));
    const closeSecond = registerShieldForOpener(() => opened.push('second'));
    closeFirst();
    openShieldFor();
    expect(opened).toEqual(['second']);
    closeSecond();
    expect(canOpenShieldFor()).toBe(false);
  });
});
