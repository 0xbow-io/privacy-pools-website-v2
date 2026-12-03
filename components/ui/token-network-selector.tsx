import { CARD_SURFACE } from '@/components/ui/card';
import { SearchField } from '@/components/ui/form-controls';
import { displayTokenSymbol } from '@/services/share-display';
import React, { useState } from 'react';
import { DialogTitle } from './dialog-typography';
import { DIALOG_HEADER_BOTTOM, DIALOG_HEADER_TOP, ModalCloseButton } from './modal-parts';
import { View, Text, Pressable, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Modal } from './modal';
import { MenuOption } from './menu-controls';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

import { ChainLogo, chainLogoChainFor } from '@/components/ui/chain-logo';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { useBackHandler } from '@/hooks/use-back-handler';

// Shared two-pane "Select token / Select network" selector (CoW-style),
// extracted verbatim from the deposit modal (DEV-222) so the swap modal can
// reuse the exact same picker for its output token + destination network.
// Presentation-only: the owner keeps the token/network lists, the current
// selection, and open/close state; search state lives here and resets on
// every mount (the deposit modal reset it on open, which is equivalent since
// the owner conditionally renders this component).

export interface TokenNetworkSelectorToken {
  symbol: string;
  address: string;
  isNative?: boolean;
  /** Human name shown under the symbol (e.g. "USD Coin"). Falls back to
   * "Native" for native assets, else a truncated address. */
  name?: string;
}

export interface TokenNetworkSelectorNetwork {
  id: number;
  name: string;
}


export function TokenNetworkSelector({
  tokens,
  networks,
  selectedTokenSymbol,
  activeNetworkId,
  onSelectToken,
  onSelectNetwork,
  onClose,
  tokenTitle = 'Select token',
  networkTitle = 'Select network',
}: {
  tokens: TokenNetworkSelectorToken[];
  networks: TokenNetworkSelectorNetwork[];
  selectedTokenSymbol: string;
  activeNetworkId: number;
  onSelectToken: (token: TokenNetworkSelectorToken) => void;
  onSelectNetwork: (networkId: number) => void;
  onClose: () => void;
  tokenTitle?: string;
  networkTitle?: string;
}) {
  // Android back closes the picker instead of leaving the app.
  useBackHandler(true, onClose);
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { width } = useWindowDimensions();
  // Narrow screens (320-390px phones): the fixed 240px network pane would
  // squeeze the token pane into unusability — stack the panes vertically
  // instead, network pane capped so the token list keeps most of the height.
  const stacked = width < 560;
  const [tokenSearch, setTokenSearch] = useState('');
  const [networkSearch, setNetworkSearch] = useState('');


  const picker = (
    <View className="absolute inset-0 z-[1000000] items-center justify-center bg-overlay p-[20px]">
      <Pressable className="absolute inset-0" onPress={onClose} />
      <View role="dialog" accessibilityViewIsModal aria-label={tokenTitle} className={`h-[600px] max-h-[90%] w-full max-w-[760px] overflow-hidden ${CARD_SURFACE} ${stacked ? 'flex-col' : 'flex-row'}`}>
        {/* Left: token list */}
        <View className={`flex-1 px-[16px] pb-[16px] ${DIALOG_HEADER_TOP}`}>
          <View className={`flex-row items-center justify-between ${DIALOG_HEADER_BOTTOM}`}>
            <DialogTitle className="min-w-0 flex-1">{tokenTitle}</DialogTitle>
            <ModalCloseButton onPress={onClose} />
          </View>
          <SearchField
            className="mb-[8px]"
            placeholder="Search name or paste address…"
            // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
            placeholderTextColor={colors.textMuted}
            value={tokenSearch}
            onChangeText={setTokenSearch}
          />
          <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
            {tokens.filter((t) => {
              const q = tokenSearch.trim().toLowerCase();
              return !q
                || t.symbol.toLowerCase().includes(q)
                || t.address.toLowerCase().includes(q)
                || (t.name ?? '').toLowerCase().includes(q);
            }).map((token) => {
              const isSel = token.symbol === selectedTokenSymbol;
              return (
                <MenuOption
                  key={token.symbol}
                  showCheck selected={isSel}
                  onPress={() => onSelectToken(token)}
                >
                  <TokenNetworkIcon symbol={token.symbol} chainId={activeNetworkId} size={28} />
                  <View className="flex-1">
                    <Text className="font-pp-bold text-[15px] text-text">{displayTokenSymbol(token.symbol)}</Text>
                    <Text className="font-pp-regular text-[12px] text-text-muted">
                      {token.name ?? (token.isNative ? 'Native' : `${token.address.slice(0, 6)}…${token.address.slice(-4)}`)}
                    </Text>
                  </View>
                </MenuOption>
              );
            })}
          </ScrollView>
        </View>
        {/* Right: network list (below the tokens when stacked) */}
        <View className={`border-l-border-light border-t-border-light p-[16px] ${stacked ? 'max-h-[190px] w-full border-l-0 border-t' : 'w-[240px] border-l'}`}>
          <DialogTitle className="mb-[10px]">{networkTitle}</DialogTitle>
          <SearchField
            className="mb-[8px]"
            placeholder="Search network"
            // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
            placeholderTextColor={colors.textMuted}
            value={networkSearch}
            onChangeText={setNetworkSearch}
          />
          <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
            {networks.filter((n) => {
              const q = networkSearch.trim().toLowerCase();
              return !q || n.name.toLowerCase().includes(q);
            }).map((net) => {
              const isActive = net.id === activeNetworkId;
              return (
                <MenuOption
                  key={net.id}
                  showCheck selected={isActive}
                  onPress={() => onSelectNetwork(net.id)}
                >
                  <ChainLogo chain={chainLogoChainFor(net.id)} size={24} />
                  <Text className="flex-1 font-pp-regular text-[14px] text-text">{net.name}</Text>
                </MenuOption>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </View>
  );
  // A web modal escapes transforms on the action widget and keeps focus inside the picker.
  return Platform.OS === 'web'
    ? <Modal visible transparent onRequestClose={onClose}>{picker}</Modal>
    : picker;
}
