import { describe, expect, test } from 'bun:test';

import {
  canExitDeclinedLink,
  classifyLinkApproval,
  declinedExitLabel,
  DECLINED_LINK_EXIT_COPY,
  isBlockedApproval,
  LINK_APPROVAL_COPY,
  LinkNotApprovedError,
  rejectedNoteIndexes,
} from '../link-approval-rules';

const H = (b: string) => `0x${b.repeat(32)}`;
const decisions = (rejected: string[] = [], poiRequired: string[] = []) => ({
  rejected: new Set(rejected),
  poiRequired: new Set(poiRequired),
});

describe('classifyLinkApproval', () => {
  test('a label in the association set with no decision is approved', () => {
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved: new Set([H('aa')]), decisions: decisions() })).toBe('approved');
  });

  test('a label outside the association set is pending', () => {
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved: new Set([H('bb')]), decisions: decisions() })).toBe('pending');
  });

  test('a decision vetoes membership', () => {
    const approved = new Set([H('aa')]);
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved, decisions: decisions([H('aa')]) })).toBe('rejected');
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved, decisions: decisions([], [H('aa')]) })).toBe('poi_required');
  });

  test('without the decision snapshot a member label is unknown, a non-member still pending', () => {
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved: new Set([H('aa')]), decisions: null })).toBe('unknown');
    expect(classifyLinkApproval({ labelHashes: [H('aa')], approved: new Set(), decisions: null })).toBe('pending');
  });

  test('the most blocking note decides the whole link', () => {
    const approved = new Set([H('aa'), H('cc')]);
    expect(classifyLinkApproval({ labelHashes: [H('aa'), H('bb')], approved, decisions: decisions() })).toBe('pending');
    expect(classifyLinkApproval({ labelHashes: [H('bb'), H('cc')], approved, decisions: decisions([H('cc')]) })).toBe('rejected');
  });

  test('matches hashes case-insensitively and treats an empty link as unknown', () => {
    expect(classifyLinkApproval({ labelHashes: [H('AA')], approved: new Set([H('aa')]), decisions: decisions() })).toBe('approved');
    expect(classifyLinkApproval({ labelHashes: [], approved: new Set(), decisions: decisions() })).toBe('unknown');
  });
});

describe('claim refusal copy', () => {
  test('only pending, poi_required and rejected block a claim', () => {
    expect(isBlockedApproval('pending')).toBe(true);
    expect(isBlockedApproval('poi_required')).toBe(true);
    expect(isBlockedApproval('rejected')).toBe(true);
    expect(isBlockedApproval('approved')).toBe(false);
    expect(isBlockedApproval('unknown')).toBe(false);
    expect(isBlockedApproval(null)).toBe(false);
  });

  test('refusals never carry a hex value', () => {
    for (const approval of ['pending', 'poi_required', 'rejected'] as const) {
      const err = new LinkNotApprovedError(approval);
      expect(err.approval).toBe(approval);
      expect(err.message).toBe(LINK_APPROVAL_COPY[approval].refusal);
      expect(err.message).not.toMatch(/0x[0-9a-f]/i);
    }
  });
});

describe('canExitDeclinedLink', () => {
  const owner = { approval: 'rejected', ownerMatches: true, keysReady: true, identityMode: 'wallet', chainMismatch: false } as const;

  test("the owner's signed-in wallet can exit a declined link", () => {
    expect(canExitDeclinedLink(owner)).toBe(true);
  });

  test('only a declined link offers exit', () => {
    for (const approval of ['approved', 'pending', 'poi_required', 'unknown', null, undefined] as const) {
      expect(canExitDeclinedLink({ ...owner, approval })).toBe(false);
    }
  });

  test('a wallet that is not the owner gets no exit, the chain would refuse it', () => {
    expect(canExitDeclinedLink({ ...owner, ownerMatches: false })).toBe(false);
  });

  test('needs keys, a wallet session and the receipt chain', () => {
    expect(canExitDeclinedLink({ ...owner, keysReady: false })).toBe(false);
    expect(canExitDeclinedLink({ ...owner, identityMode: 'key' })).toBe(false);
    expect(canExitDeclinedLink({ ...owner, identityMode: null })).toBe(false);
    expect(canExitDeclinedLink({ ...owner, chainMismatch: true })).toBe(false);
  });

  test('copy says Exit, never ragequit, and has no em dash', () => {
    const all = [...Object.values(DECLINED_LINK_EXIT_COPY), ...Object.values(LINK_APPROVAL_COPY.rejected)].join(' ');
    expect(DECLINED_LINK_EXIT_COPY.button).toBe('Exit');
    expect(all).not.toMatch(/ragequit|rage quit/i);
    expect(all).not.toContain('—');
  });
});

describe('declined exit picks a declined note', () => {
  test('a link with an approved note and a declined note exits only the declined one', () => {
    const hashes = [H('a'), H('b')];
    const idx = rejectedNoteIndexes({ labelHashes: hashes, decisions: decisions([H('b')]) });
    expect(idx).toEqual([1]);
    expect(declinedExitLabel({ labels: ['0x01', '0x02'], rejectedIndexes: idx, finishedLabels: new Set() })).toBe('0x02');
  });

  test('skips declined notes already exited on this device, then offers nothing', () => {
    const idx = rejectedNoteIndexes({ labelHashes: [H('a'), H('b')], decisions: decisions([H('a'), H('b')]) });
    expect(declinedExitLabel({ labels: ['0xAA', '0xbb'], rejectedIndexes: idx, finishedLabels: new Set(['0xaa']) })).toBe('0xbb');
    expect(declinedExitLabel({ labels: ['0xAA', '0xbb'], rejectedIndexes: idx, finishedLabels: new Set(['0xaa', '0xbb']) })).toBeNull();
  });

  test('no decision snapshot means no declined note to exit', () => {
    expect(rejectedNoteIndexes({ labelHashes: [H('a')], decisions: null })).toEqual([]);
    expect(declinedExitLabel({ labels: ['0x01'], rejectedIndexes: [], finishedLabels: new Set() })).toBeNull();
  });
});
