# Design system

Use shared components and semantic tokens before adding local styles. Update the owning component and this reference together when a design rule changes. This document defines visual and interaction contracts; component code owns layout calculations, and service code owns financial behavior.

See the [modal design system](modal-design-system.md) for dialog composition and dismissal behavior.

## Shared owners

| Concern | Source |
| --- | --- |
| Colours, fonts and radii | `constants/theme-data.ts` |
| Cards and headings | `components/ui/card.tsx` |
| Action buttons, tabs and amount panels | `components/ui/action-controls.tsx`, `components/ui/action-card-styles.ts` |
| Editable fields and modal search | `components/ui/form-controls.tsx`, `components/ui/form-field.ts` |
| Menu surfaces, options and utility icon buttons | `components/ui/menu-controls.tsx` |
| Modal chrome, titles and review rows | `components/ui/modal-parts.tsx` |
| Utility-dialog actions | `components/ui/dialog-button.tsx` |
| Status-panel material | `components/ui/notice-surface.tsx` |
| Supporting prose | `components/ui/typography.tsx` |
| Asset controls and token picker | `components/ui/asset-selector.tsx`, `components/ui/token-select-sheet.tsx` |
| Asset identities, holdings and financial metrics | `components/ui/asset-ledger.tsx`, `components/pools/stat-display.tsx` |
| Asset and network artwork | `components/ui/token-network-icon.tsx` |
| Progress and transaction receipts | `components/ui/progress-indicator.tsx`, `components/ui/flow-progress.tsx`, `components/ui/operation-summary.tsx`, `components/ui/explorer-privacy-hint.tsx` |
| Personal-card geometry | `components/pools/my-pools-card-layout.tsx` |
| Hover, press and arrow motion | `global.css` |
| Menu shadows and navigation material | `components/ui/web-style-shims.ts` |
| Tooltip surface and positioning | `components/ui/tooltip-surface.ts`, `components/ui/hover-hint.tsx` |
| Icons and account identity | `components/ui/app-icon.tsx`, `components/ui/info-icon.tsx`, `components/ui/account-identicon.tsx` |
| Pagination | `components/ui/page-controls.tsx` |
| Control accessibility state | `components/ui/control-accessibility.ts` |
| Inline text actions | `components/ui/inline-action.tsx` |
| Filter reset | `components/ui/clear-filters-button.tsx` |
| Account prompts, compact card actions and allocation bars | `components/ui/account-empty-row.tsx`, `components/ui/card-action.tsx`, `components/ui/asset-breakdown.tsx` |
| Ledger headings and filters | `components/ui/ledger-header.tsx`, `components/ui/ledger-column-filter.tsx` |

## Foundations

Use `Card` for a framed content section. A custom dialog or settings group that owns its own layout can reuse `CARD_SURFACE` for the same border, corners and background.

Use semantic colours, radii and Geist font aliases from `constants/theme-data.ts`. Regenerate the theme outputs after a token change. Cards use `cardBackground`, editable amount panels use `backgroundSecondary`, and calculated outputs use `outputSurface`. Use `controlBorder` for editable and floating controls. Use `textSecondary` for information needed to interpret a value, and `textMuted` for unavailable or low-priority values. Asset and chain marks keep their own colours.

Use `rounded-card` for card shells, `rounded-inner` for inset panels and menus, and `rounded-control` for buttons, fields and menu rows. Nest a thumb inside its track with enough inset to reveal the track at every edge.

Use `PageContent` and `PAGE_CONTENT_MAX_WIDTH` for the shared page band. Measure the card’s available width before choosing ledger columns. Retain the last positive measurement when a mounted tab becomes hidden. Align the footer with the page gutters and reserve bottom clearance for the phone dock.

### Typography

Use `CardTitle` for the 16/20 medium secondary heading and `CardCount` for its primary count. Use `DialogTitle` for utility dialogs. Use the default `TokenNetworkIcon` for ledger identities, with a 32px asset mark and an 18px chain badge. The badge needs its own circular viewport so the artwork stays centered at smaller sizes.

The standard financial scale uses these roles. `AssetValue dense` keeps the compact ledger scale on desktop as well.

| Role | Below 640 | 640 and wider |
| --- | --- | --- |
| Ledger name, token amount, compact metric | 16/22 | 18/24 |
| Network, equivalent below a compact metric | 13/18 | 14/20 |
| Metric label | 13/20 | 15/20 |
| Standard overview value and supporting value | 22/28 and 16/22 | 26/34 and 18/24 |
| Prominent overview value and supporting value | 32/38 and 16/22 | 40/48 and 20/28 |
| Standard card horizontal inset | 16 | 24 |
| Gap between compact metric grid rows | 12 | 20 |

Use `MetricStack` for heading-to-value spacing and keep the token amount and its fiat equivalent together. Fit long action amounts through `AmountInput` and `AmountValue`. Their maximum font size is 30px in compact mode and 32px otherwise. Preserve the exact editable value while fitting the text.

## Interaction and accessibility

Use the shared interaction classes for actionable elements only:

| Class | Use |
| --- | --- |
| `interaction-surface` | Neutral menus, buttons and rows |
| `interaction-control` | Already-raised selectors and amount presets |
| `interaction-action` | Blue primary actions |
| `interaction-feedback` | Tint over an existing selected, primary or destructive fill |
| `interaction-tab` | Action tabs; feedback confined to the visual thumb area |

Standard action buttons use a 34px minimum height and can grow for wrapped labels. Primary blue actions use a transparent resting border and retain keyboard focus feedback. The Networks trigger uses the action-card label with 12px horizontal padding and a 6px chevron gap. Show more uses the same height and gap.

Use shared focus, hover, pressed, selected and disabled states. Fine-pointer hover can change a fill without changing the dimensions of its target. Keep arrow motion in a fixed slot and respect reduced motion. Expose accessible names and states on native and web. Give icon controls an effective 44px target. Row navigation, status hints, copy buttons and menus need independent focus targets.

Use `ActionTabButton` inside `SegmentedTabGroup` for in-place choices. Put All last. Align a ledger filter track with the outer edge of the column strip. The action widget owns its measured thumb and keeps its form mounted when reselecting a tab. Use `InlineAction` for quiet text controls, `ArrowAction` for directional card CTAs and `NavigationAction` for text destinations. Use `MenuToggle` for binary settings and `ClearFiltersButton` for applied filters.

Use `HoverHint` for supplemental information. Keep the bubble within the viewport on scroll and resize, associate it with its trigger, and allow Escape dismissal. A status or allocation hint must work independently of the enclosing row action. For anchored menus, see [dropdown placement and keyboard behavior](DROPDOWN_ZINDEX_PATTERN.md).

## Navigation and notifications

The header and version selector share segmented navigation styling. On phones, use the labeled icon dock and preserve its safe-area clearance. Keep the selected surface stable across route transitions and honor reduced motion. Generate the account identicon locally from the displayed public address. Notification rows use the same asset identity, amount and status treatment as the transaction feed. Use View activity for the full history.

## Action widget and action modals

Compose the entry form from `AmountPanel`, `AmountPanelHeader`, `AmountInput`, `AmountValue` and `AmountMetadata`. Source panels use the recessed input surface and a visible focus edge. Outputs use the output surface and primary amount text. Keep fiat equivalents and known balances next to their own figures. Token selectors retain their network identity and keyboard focus ring.

Group adjacent input, output and transaction detail panels with their progress indicator in `OperationPanels`. It keeps a 12px gap across entry, review, pending and receipt states, including compact screens. Use the same `OPERATION_PANEL_GAP` at the hub boundary when an inline form renders its output through a portal. Keep titles and action rows on the surrounding layout’s spacing.

Keep recipient editing with the destination panel. `RecipientField` owns its autocomplete bindings and ref. Use `RecipientToggle` in the trailing action slot. Show a pencil beside Edit recipient and leave the background clear until hover or press. Use borderless `AmountPreset` buttons for recommended amounts and max slippage. Choose a fill that contrasts with the surrounding panel or card. Mark the selected slippage with a stronger fill and bold text. Underline the label on keyboard focus. Both uses share hover and press motion. Keep validation beside the input. Invalid amounts disable submission while wallet connection and setup remain available. The form owns parsing and execution. `ActionButton` owns the visible and accessible disabled or busy state.

Use the same widget for landing and signed-in journeys. Retain drafts, selection and focus across tab changes. A handoff from Portfolio carries the selected asset and chain in memory and expires after one use. A URL can carry the action and opaque handoff ID. Amounts, addresses from private form fields and private selections stay out of the URL.

During review, `OperationSummary` displays the frozen quote or receipt. Preserve estimates, minimums, fees, recipient, network, expiry and public fallback where applicable. Use `FlowProgress` for the actual wallet, SDK or relay step, and `FlowSteps` for legs that run after the transaction (a bridge), marked from status the flow already holds. Keep a submitted swap to one `SwapResultSummary` panel, the steps and short supporting text. A signature prompt appears when signing is required. Reduced motion retains status updates. Use `ReceiptExplorerLink` with its independent privacy hint for explorer and bridge tracking links.

## Token picker

Use `PickerSheetFrame` with a flexible `SearchField` beside the network control. Search fields use regular 16px text and a muted placeholder. For multi-network browsing, pair the picker-height field with `NetworkFilter`. Both are 34px tall. For single-chain selection, use the paired-chevron `SelectorTrigger` and its chain menu.

Explore Pools, Portfolio All positions and multi-network pickers share `NetworkFilter`. Its outlined trigger is transparent for **All networks** and uses a raised fill for a subset. Only **All networks** is checked when the list is unrestricted. Tapping a network narrows the list immediately. Further taps add or remove networks with the menu open. Selecting every network, removing the last one or tapping **All networks** restores the unrestricted list. Network filtering and asset search work independently.

Inset the asset list 16px from each modal edge, matching the header/search inset. Each row has a further 12px horizontal content inset inside its hover/selected surface; align column headings and empty states to that same content edge. Preserve these insets on mobile.

Use one continuous supported-asset list, funded assets first, without wallet/pool section headings. When balances are relevant and results exist, show **Asset** aligned with the token icons and **Wallet balance** or **Shielded balance** aligned with the figures. Both use 14px/20px secondary text, with 16px clearance below search and 12px before the first row. Empty or balance-free pickers omit these headings and keep a 12px search-to-list gap.

Rows use the shared 32px asset marks and the typography scale above. Prefer two lines, with identity on the left and values on the right:

| Mode | Supporting identity | Values |
| --- | --- | --- |
| Wallet payment source | Chain; when filtered to one chain, shortened contract address for non-native assets | Wallet quantity, then known USD value |
| Shielded source | Asset/network identity | Private holding and its independent share-count hint |
| Destination / balance-free | Asset/network identity | No unrelated wallet balance; relevant yield/availability information may inform selection |

Only payment-source pickers opt into configured public-wallet balance reads. Private-source and destination pickers must not trigger these reads. Wallet pickers omit yield and private holdings. Native assets never show sentinel addresses or repeat the symbol as a subtitle. Unknown quantities/prices remain blank; known zero remains explicit. Keep unverified and unavailable warnings. A payment asset with an active yield-deposit route must not display a legacy deposit-closed label.

Selected asset rows use a recessed surface and accessible selected state without a trailing checkmark. Use the shared picker row target for pointer and touch feedback, and sibling controls for independent hints. Align an open chain menu below the measured filter row, including safe-area and font-size changes.

## Balances, positions and transactions

Use `LedgerHeadingRow` for the title band and `LedgerHeader` for the recessed column strip. `LedgerHeadingCell` and the corresponding value share their column width and alignment. Use `LedgerColumnFilter` for interactive headings. Ledger filters pair a 16px Geist Select chevron with a 5px label gap and a 28px minimum trigger height. Show more and card disclosures use the same 16px glyph, pointing up when expanded. Stateful chevrons and the wallet dropdown arrow share a 90ms half-turn. Reduced motion applies the new orientation immediately. Keep Status on one line. Separate rows through alignment and spacing. The whole disclosure header toggles, while its chevron has its own hover feedback.

**My Pools.** Place the ledger inside a single `Card`. Use `BalanceHeaderActions` for the trailing balance controls. Use `PrivateBalanceTotal` for the 30/38 compact or 36/44 wide total. Show the five largest known holdings by unrounded USD value. Present registration-gated and pending quantities separately from spendable funds. Keep the register action with its affected assets. Use `CardDisclosureHeader` on the supporting Chain registration and Payment requests cards.

**Portfolio.** Balance, yield earned and pending use a 28/34 figure. Reserve the same line box while loading. Put Shield and eligible Withdraw actions beside the balance when they fit. The Asset breakdown tile and position rows share `AllocationBar`, token colours and allocation hints. Give position percentages a right-aligned label column so neutral tracks have equal widths across rows. A positive position gets a minimum 4px colour mark on the neutral track. The empty breakdown shows a neutral track with “No assets yet”. All positions filters by chains present in the holdings. Its wide ledger starts at 896px of measured card width. Group metrics under the asset on compact cards. Position actions open the eligible form for that row’s chain and asset.

**Transaction ledgers.** Use `myPoolsCardPadding` for the card inset and `myPoolsLedgerColumns` for matching header and row tracks. The summary layout starts below 688px of inner width. From 1040px, Status can include text and Network gets its own column. Keep the privacy route below the transaction name. Amounts, swap legs and timestamps use `LedgerAmount`, `LedgerSwapPair` and `LedgerTimestamp`. Row selection opens details. A token mark opens its chain-specific pool. Keep the menu, pagination and keyboard focus reachable at narrow widths. Use the same action labels in the feed, details and accounting export. [Activity labels](activity-labels.md)

### Account states

On web, a confirmed wallet or account-key session opens My Pools. After sign-out, keep the same layout with the disconnected prompts below, including across navigation. Remember this only in memory until reload. A fresh visit or failed restore shows the landing page without personal cards. The logo opens this landing page when disconnected and My Pools when connected. The My Pools tab (Shield on phones) opens the workspace in either state.

| State | Personal cards |
| --- | --- |
| Wallet disconnected | Use “No wallet connected”, a short description specific to the card and one neutral Connect wallet CTA for the page’s personal content. Supporting ledgers retain their headings. |
| Wallet connected, awaiting first signature | Use a centered `AccountEmptyRow` with Sign in in the main personal card. Supporting ledgers use `LedgerMessage`. |
| Returning account awaiting sync | Keep available same-account figures. Place `CardSignInButton` in the View portfolio slot on My Pools, the Shield slot on Portfolio or the selector header on pool detail. Only show a timestamp when known. |
| Signed in, confirmed no deposits | My Pools shows the zero balance, first Shield action and onboarding steps. Portfolio shows Shield in its balance tile and empty ledgers below. Pool detail scopes the prompt to the selected asset and chain and respects deposit availability. |

On pool detail, keep public statistics and history available in every account state. The Transactions selector reads Mine, All. Default to All while personal activity is unavailable or empty. Default to Mine for signed-in accounts with activity in the pool. Preserve an explicit choice during refresh. Explore and Ecosystem show global or static content.

### Loading and data integrity

Use `Skeleton` for an unresolved figure and `LedgerPlaceholder` for an unavailable table value. Confirmed zero is numeric. Wait for holdings and activity discovery before showing first-deposit copy. Preserve settled same-account values on refresh. A failed read needs an unavailable or retry state. Keep the card title, measured tracks, icon space and known figures visible as other reads settle.

A share’s underlying amount is a display conversion. Preserve exact token and share units for balances, MAX, quotes and transaction submission. Use the original pool symbol and chain for links. Pending amounts stay outside spendable balances and allocation. Keep transaction ownership, fee reconciliation and request scheduling in the data and operation layers. [Privacy request discipline](privacy-request-discipline.md)

## Explore, pool statistics and charts

Explore uses `FinancialMetric` for numeric columns and `LedgerFilterDisclosure` on narrow cards. Keep public APY, TVL and activity separate from personal holdings. Pool statistics and asset links use the selected asset and chain. Keep unsupported and unpriced values distinguishable from zero.

Use the shared pool chart for pool TVL and Portfolio history. Use the token’s chart colour for pool TVL and the action colour for portfolio and protocol totals. Range changes preserve the chart’s height, including its gap legend. Clamp inspection labels to the plot. On narrow plots the value and range selector share a row below the title.

Pool and protocol TVL history starts at available coverage on or after the v2 launch on October 20, 2026 UTC. Portfolio history starts at the first owned deposit. Prefer device observations over reconstructed estimates. Use dated notes, historical prices and applicable vault rates for reconstruction. Carry the opening balance to the history boundary and label dates in UTC. Match historical prices to the underlying currency and conversion rates to the specific chain and vault. Preserve gaps in coverage. A current price or incomplete event window cannot establish a historical total.

## Verification

Check affected consumers in both themes at phone and desktop widths, including inside a split page. Exercise keyboard, touch, reduced motion, interrupted navigation and loading-to-settled transitions. Verify production data paths alongside fixture states when changing shared components.
