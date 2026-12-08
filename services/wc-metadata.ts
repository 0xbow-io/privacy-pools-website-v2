// WalletConnect dapp metadata, shown by the wallet on the connection request.
// `url` must be the page origin: the WalletConnect verify check compares it with
// the origin the request came from, and a mismatch shows the dapp as unverified.
// The icon is a static file on this origin, fetched by the wallet.

export type WalletConnectMetadata = {
  name: string;
  description: string;
  url: string;
  icons: string[];
};

/** Undefined outside a browser (static export): the connector then derives it. */
export function walletConnectMetadata(origin: string | undefined): WalletConnectMetadata | undefined {
  if (!origin || !/^https?:\/\//.test(origin)) return undefined;
  const base = origin.replace(/\/+$/, '');
  return {
    name: 'Privacy Pools',
    description: 'Shield your assets. Use them privately.',
    url: base,
    icons: [`${base}/og-image-square.png`],
  };
}
