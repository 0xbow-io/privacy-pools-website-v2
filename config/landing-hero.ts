const sentences = ['Shield your assets.', 'Swap, earn, and transfer.', 'All privately and self-custodial.'] as const;

export const LANDING_HERO = {
  prefix: 'Privacy for',
  phrases: ['public chains.', 'swapping.', 'earning yield.', 'sending.', 'payroll.', 'agents.', 'DAOs.', 'wallets.', 'enterprises.', 'you.', 'cypherpunks.'],
  sentences,
  body: `${sentences[0]} ${sentences[1]}\n${sentences[2]}`,
};

// Shared by the first-paint document and the rotating web heading.
export const COMPACT_HERO_TYPE = 'font-size:clamp(40px, 12vw, 64px); line-height:1.085; letter-spacing:-0.028em; font-weight:500;';
