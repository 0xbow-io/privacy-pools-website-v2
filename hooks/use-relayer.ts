import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Hex } from 'viem';
import { nameRelayerTransportFailure } from '@/services/transfer-outcome';
import type { QuoteNoteCounts } from '@/services/quote-note-counts';

export interface WithdrawalQuote {
  feeAmount: string;
  gasPrice: string;
  txCost: string;
  amountSent: string;
  amountReceived: string;
  feeCommitment: {
    data: Hex;
    asset: Hex;
    expiration: number;
    feeAmount: string;
    signedRelayerCommitment: Hex;
    recipient: Hex;
    amountSent: string;
    amountReceived: string;
    extraGas: boolean;
  };
  relayer: {
    name: string;
    url: string;
    chainId: number;
    chainType: string;
    status: string;
    address: Hex;
    processorAddress: Hex;
  };
}

export function useRelayerQuote() {
  const mutation = useMutation<
    WithdrawalQuote,
    Error,
    { chainId: number; amount: string; asset: Hex; recipient: Hex; extraGas?: boolean; counts?: QuoteNoteCounts; registering?: boolean }
  >({
    mutationFn: async ({ chainId, amount, asset, recipient, extraGas, counts, registering }) => {
      const { createRelayerInteractor } = await import('@/services/sdk-runtime');
      const relayerInteractor = createRelayerInteractor(chainId);
      // Both calls below go to the relayer. A transport failure here IS the
      // relayer being unreachable, so name it: the withdraw modal's outage
      // copy keys on that, and a bare "Failed to fetch" used to reach the user
      // raw (Pack L-a, 2026-08-27).
      let relayer;
      let quote;
      try {
        const relayers = await relayerInteractor.getRelayers();
        relayer = relayers[0];
        if (!relayer) {
          throw new Error('No relayer configured');
        }
        quote = await relayerInteractor.getWithdrawalQuote(relayer, {
          asset,
          commit: true,
          recipient,
          extraGas: extraGas ?? false,
          amount,
          // The relayer prices gas per input and output note (v2-monorepo#539).
          // Left out it prices one input, and a bigger proof is refused.
          ...(counts ?? {}),
          // The relay will also register a keystore key (registerAndRelay). On Citrea
          // the relayer prices those extra bytes only when told, and refuses the
          // relay otherwise (v2-monorepo#538). Other relayers ignore the field.
          ...(registering ? { registering: true } : {}),
        });
      } catch (err) {
        throw nameRelayerTransportFailure(err);
      }
      return {
        feeAmount: quote.feeAmount,
        gasPrice: quote.gasPrice,
        txCost: quote.txCost,
        amountSent: quote.amountSent,
        amountReceived: quote.amountReceived,
        feeCommitment: quote.feeCommitment as WithdrawalQuote['feeCommitment'],
        relayer: {
          name: relayer.name,
          url: relayer.url,
          chainId: relayer.chainId,
          chainType: relayer.chainType,
          status: relayer.status,
          address: relayer.address as Hex,
          processorAddress: relayer.processorAddress as Hex,
        },
      };
    },
  });

  const { mutateAsync } = mutation;
  const getQuote = useCallback(
    (chainId: number, amount: string, asset: Hex, recipient: Hex, extraGas?: boolean, counts?: QuoteNoteCounts, registering?: boolean) =>
      mutateAsync({ chainId, amount, asset, recipient, extraGas, counts, registering }),
    [mutateAsync],
  );

  return {
    getQuote,
    quote: mutation.data ?? null,
    isLoading: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
