// Only dapp-kit's unused development burner resolves here. Never create a
// disposable wallet if a future provider configuration enables it by mistake.
export class Ed25519Keypair {
  constructor() {
    throw new Error('The Sui development burner wallet is disabled on web.');
  }
}
