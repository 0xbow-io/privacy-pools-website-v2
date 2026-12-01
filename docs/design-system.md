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
| Progress and transaction receipts | `components/ui/progress-indicator.tsx`, `components/ui/operation-summary.tsx`, `components/ui/explorer-privacy-hint.tsx` |
| Personal-card geometry | `components/pools/my-pools-card-layout.tsx` |
| Hover, press and arrow motion | `global.css` |
| Menu shadows and navigation material | `components/ui/web-style-shims.ts` |
| Tooltip surface and positioning | `components/ui/tooltip-surface.ts`, `components/ui/hover-hint.tsx` |
| Icons and account identity | `components/ui/app-icon.tsx`, `components/ui/info-icon.tsx`, `components/ui/account-identicon.tsx` |
| Pagination | `components/ui/page-controls.tsx` |
| Control accessibility state | `components/ui/control-accessibility.ts` |
| Inline text actions | `components/ui/inline-action.tsx` |
| Filter reset | `components/ui/clear-filters-button.tsx` |

## Foundations

### Colour and surfaces

Light and dark share one token system. Change `theme-data.ts` and regenerate outputs; never edit generated theme regions directly. Use semantic tokens rather than copying hex values into components.

- Primary names and amounts use `text`; essential supporting information uses `textSecondary`. Reserve muted text for low-priority or unavailable information.
- Dark page and recessed input surfaces share `#181818`; cards use `#212121`, output/menu surfaces `#313131`, selected thumbs `#373737` and raised controls `#3A3A3A`. These values belong only in theme tokens.
- Cards use `cardBackground`. Editable amount panels use `backgroundSecondary`; derived output panels use `outputSurface`. In light mode, white cards contain a deeper neutral editable panel and a lighter neutral output panel. Selection uses a solid neutral thumb in both themes. Controls must remain distinct from their immediate parent.
- Use `controlBorder` for editable boundaries and floating surfaces. Structural `border`/`borderLight` is too quiet for input boundaries.
- Action-entry, confirmation and completion buttons use `buttonAction` with white text. Disabled states use the disabled tokens and the same condition that disables submission. General navigation retains neutral surfaces.
- Brand accents use the CTA blue hue, with a lighter dark-mode text accent (`#4DA6FF`) for comparable perceived brightness: `accent`/`BrandColors`, with `YieldColors` as the yield alias. Success/completion and deposit-direction indicators retain green `PositiveColors`; pending transaction statuses and caution retain warning tokens. Personal financial values use primary `text`, with secondary labels; they are financial values, not brand highlights. Home shows APY only; yield earned belongs in Portfolio. Pending balance amounts use primary text with a secondary Pending label. Action-widget net APY and utility arrows remain neutral. The activity ledger uses a leading icon for completion, review and fund availability.
- Asset logos and chain branding retain their own colours. Persistent navigation uses shared glass; data cards stay opaque.

### Typography

Prefer fewer details at a readable size over shrinking text. Use weighted Geist aliases without adding synthetic bold. Sizes below are CSS pixels, not screenshot pixels.

| Role | Weight | Size / line height |
| --- | --- | --- |
| Card and token-picker title | Medium, secondary | 16 / 20 |
| Inline card count | Regular, primary | 16 / 20 |
| Token-picker asset and balance | Medium, primary | 18 / 24 |
| Token-picker supporting text and column labels | Regular, secondary | 14 / 20 |
| Modal search and placeholder | Regular | 16 / 24 |
| Action input/output label | Medium, secondary | 14 / 20 |
| Amount fiat equivalent and balance | Regular secondary; medium primary value | 14 / 20 |
| Action amount, desktop / compact | Medium | 40 / 48 or 36 / 44 |
| Primary action label | Semibold | 16 / 20 |
| Transaction date, time and details metadata | Regular, secondary or muted | 13 / 19 |
| Ledger metric label | Regular / Medium | 15 / 20 |
| Ledger filter label | Regular | 14 / 20 |

Use `CardTitle` and `CardCount`, including for the token-picker title. Card titles use sentence case and semantic headings; set the heading level for nested sections. Other page titles, totals and asset labels have separate roles.

In asset rows and token pickers, use the default `TokenNetworkIcon` size from My transactions, with a 32px asset mark with an 18px chain badge extending 3px past the bottom-right corner. Compact inline controls and larger detail views can set the asset size. Use the shared `ChainBadge` for the overlay. It centers the chain artwork on a white disc with the same whole-unit inset on all four sides (1px at the default size). The artwork diameter is the disc diameter minus twice that inset. The testnet label sits outside the disc.

### Radii

Use `rounded-card` (16px) for outer cards/modal shells, `rounded-inner` (12px) for inset panels and menus, and `rounded-control` (8px) for controls and selected thumbs. Application controls do not use capsule radii.

For closely nested surfaces, derive the inner radius from the outer radius minus the inset: a 12px track with 4px padding uses an 8px thumb. Do not apply this subtraction to independent panels separated by content. The compact version selector uses 8px outer / 3px inset / 5px inner geometry. Circular asset marks, avatars, progress indicators and sheet handles retain their functional shapes.

## Interaction and accessibility

Use the shared interaction classes for actionable elements only:

| Class | Use |
| --- | --- |
| `interaction-surface` | Neutral menus, buttons and rows |
| `interaction-control` | Already-raised selectors and amount presets |
| `interaction-action` | Blue primary actions |
| `interaction-feedback` | Tint over an existing selected, primary or destructive fill |
| `interaction-tab` | Action tabs; feedback confined to the visual thumb area |

Mouse hover uses a surface fill. Keyboard focus uses the shared neutral focus ring. Opening the transaction menu by mouse or touch focuses the menu container, while keyboard activation focuses its first action. Hover and keyboard focus brighten neutral control labels and icons to `text` (white in dark mode, near-black in light mode). Active selection keeps its persistent thumb/fill; hover never changes font weight. Disabled controls, semantic status colors, asset marks, primary-button contrast and row supporting copy retain their colors.

Hover changes fill over 120ms, only on devices with a fine pointer and hover support. It must not move, resize or add borders to controls. Preserve selected states and native/touch pressed feedback. Disabled controls and static surfaces remain inert. Reduced motion removes transitions and transforms, not state feedback.

Raised and recessed selectors and icon buttons share the `interaction-control` hover fill. Check hover against the control’s resting fill in both themes, including selectors inside output panels.

Dense filter tabs use the full rounded surface for selection and hover. `ActionTabButton` supplies 10px horizontal padding, or 14px for the roomy chart-range tabs. Hovering the selected thumb adds a subtle tint. Segmented tabs and ledger column filters share the raised-control hover fill. The light navbar uses the same white track and quiet outline as the version selector. Action-widget tabs retain their measured thumb geometry.

- Use `InlineAction` for quiet text actions such as **View activity**, **Edit recipient** and **Clear filters**: 12px horizontal / 6px vertical padding, 32px minimum height, 8px corners, and a 13px/18px medium label. Use 9px horizontal padding for compact ledger actions. Optional trailing glyphs sit 4px from the label. Keep this padding inside the hover surface; hit slop is not a substitute for visible spacing.
- Keep visible keyboard focus, descriptive action labels and expanded/selected/disabled states.
- Use 44px effective targets for primary and icon actions; compact controls can retain smaller visible geometry with appropriate hit slop.
- Never nest buttons. Row-selection actions and tooltip, copy or edit actions must be siblings.
- Account/chain arrows rotate 180° over 160ms in fixed slots. Filter arrows use the same motion at their smaller scale. Reduced motion and native use immediate changes.
- Action-tab clicks switch in place at full opacity. Horizontal swipes follow the gesture. Reserve the new card height once. Animating height during a tab switch forces the browser to lay out the form and page on each frame.
- Recommended amounts use the compact 28px preset face with 8px hit slop. Reserve the standard action-button face for the main action. Press to 90% over 80ms, release over 180ms; no transform with reduced motion.
- Copy feedback crossfades in both directions over 160ms in a fixed slot, with a 1500ms confirmation. Never shift the address.

Use `AppIcon` for general SVG icons. Approved directional arrows in navigation disclosures, pagination and transaction routes use Geist glyphs in fixed slots. Brand marks remain separate. Decorative icons are hidden from assistive technology; the parent control owns its accessible name.

## Menus and tooltips

Floating menus use the shared dropdown shadow, a visible control border and 12px radius. Position them 8px beyond the trigger, clamp to the viewport, flip when needed and scroll within available space. In light mode, cards use a 1px offset, 4px blur and 2% black shadow. Floating menus, hints and toasts use 3px, 12px and 6%. Navigation uses 2px, 10px and 7%. Keep focus indicators and control borders independent of these shadows. Tooltip surfaces use `TOOLTIP_SURFACE` with an 8px radius, primary text and the same restrained shadow/border.

- Use `MenuSurface` for material and shadow; keep positioning, scrolling and focus behavior with the menu. DOM portals share `MENU_SURFACE_CLASS` with an explicit solid border and web shadow.
- Account and filter options share `menuOptionClass`; put `MenuDivider` between groups, never a bottom border on a rounded option.
- Options use 8px radii and filled selection/hover states, not bright outlines. Keep focus rings inside scrollable bounds.
- Use inset, softened section dividers (`menu-section-divider` or the filter equivalent), aligned with option surfaces. Separate groups, not individual options or notification rows.
- Omit redundant single-group headings. Compact filter menus use 13px/18px secondary group labels and 10px horizontal / 8px vertical option padding.
- Single-choice selections apply and close; multi-select menus remain open. Support outside dismissal and Escape/back. Keyboard focus should move into the panel and return to the trigger on selection or Escape without overriding deliberate Tab navigation.
- Hints stay concise, wrap and render above their owning modal. Use an 8px trigger gap and viewport clamping; omit decorative tails. Opening a hint must not activate its parent row.

Utility dialogs use `DialogButton` for their blue primary and raised neutral secondary actions: 32px minimum visual height and 14px/20px semibold labels through 540px, then 38px and 16px/20px, and a single disabled state for interaction, accessibility and 50% opacity. Keep callbacks and operation locks in the caller; use the `leading` slot for the shared `ProgressIndicator`. Widget, Portfolio and dialog action buttons share the same label and height tokens.

Use `NoticeSurface` for neutral guidance and danger, warning or success panels. Neutral instructions must not imply that an operation has already succeeded. It owns the 8px corners, border and semantic surface colors; callers own padding, copy, layout and announcement behavior. A panel's presence alone must not turn it into an interrupting screen-reader alert.

## Navigation and notifications

Header order is network → sync → notifications → account → theme. Utility controls are 32px rounded squares with 20px glyphs and 6px hit slop. The account control shares their neutral raised surface and hover treatment. Light-mode header controls use the shared quiet inset border.

The account identicon is 20px and generated locally from the displayed public address; it is not anonymous or a substitute for checking the address. Its menu starts with **Copy current address**, with compact top padding and section spacing. Submenu Back rows use a secondary label and leading arrow without a divider. **Testnet mode** uses a single accessible `MenuToggle` row and the existing environment reload; the explicit staging-mainnet override is labelled **Staging mode**. Leading menu icons are 16px; trailing chevrons/external-link icons are 18px in 20px slots. Account arrows are 18px Geist in a 20px slot.

The version selector has 32px segments and a 3px track inset; the current version is a label, not a redundant action. On narrow screens, preserve account utilities and use the bottom navigation for destinations. Bottom tabs are text-only, with 44px targets and shared glass material. Use the navigation clearance helpers whenever changing dock geometry or safe-area spacing.

Notifications show account-owned updates, not protocol activity. Place **View activity** beside the title; omit a footer tray, Mine/Pool tabs and row dividers. Ownership and status come from the same rules as My transactions.

## Action widget and action modals

Shield is the visual reference for Shield, Withdraw, Send, Swap and Request. Use `ActionButton` for entry, review and result actions: its `disabled`/`busy` state owns interaction, accessible state and label styling. Use `AmountPanel` with `compact`, `output`, `invalid` and focus state, plus its header/label components. Use `AmountInput`/`AmountValue` for amount typography; measured fitting is the default for inputs and numeric outputs. Use `AmountFigure` to group an optional currency prefix with its input. Use `AmountMetadata` for fiat equivalents and balance labels/values at 14px/20px in both panels; `primary` changes emphasis without changing size. Use `AmountPreset`, `RecipientToggle` and `SecondaryButton` for their shared interaction states and targets. Use compact numeric labels for token presets (for example, `0.1` or `1k`). The field identifies the asset. Retain the approximation mark when the share rate is pending and the dollar sign in fiat mode. Render inline validation with `FieldFeedback` at 14px/20px. Place balance and minimum warnings inside the amount panel beneath its controls, with content-height spacing. Keep amount parsing, validation and transaction handlers in the form. `RecipientField` preserves autocomplete bindings and refs; `FieldSurface` with an embedded `RecipientField` supports recipients with adjacent controls and exposes invalid state on the input. `ModalTitle` owns the review heading. Group itemized fees and receipt details in `SummaryDetails` with `SummaryRow` for each label and value. Callers supply financial values and disclosure text.

- Input and output headings share the same inset. Place recipient actions in the trailing slot of `AmountPanelHeader` so their touch area does not push the label or amount down.
- Input and output amounts share typography, spacing and measured font fitting. Long values shrink using the same width-based rule in both fields, preserving every digit instead of ellipsizing outputs. Fiat prefixes sit 2px from the editable figure; keep the separate 8px gap to the asset selector. A derived amount is not disabled text. Align dollar values left and relevant balances right; wrap before truncating amounts.
- Source panels use an inset surface and a soft control-border focus edge. Outputs use an intermediate surface without a visible outline. Both use the shared 16px horizontal inset. Standard panels use 14px vertical padding and 10px row gaps. Compact panels use 12px vertical padding and 8px row gaps.
- Asset selectors use the shared 32px control, 24px token mark and 15px label. The action widget uses borderless selectors with a visible keyboard focus ring. Output selectors use the output control surface in both themes, including before a token is selected.
- Shield labels are **You shield** and **You receive privately**, or **Recipient receives privately** for an alternate recipient. Keep network identity in the selector.
- Keep recipient editing with the destination: explicit **Edit recipient** and **Use my wallet** actions, not a clickable heading or ambiguous chevron. Recipient inputs use `RecipientField`. Recipient actions use a 32px minimum surface with 12px horizontal and 6px vertical padding, matching the breathing room of filter controls. Use surface hover feedback without underlining the label; retain the visible keyboard-focus edge.
- Presets sit below amount metadata, with a trailing filled 16px info icon and no caption. Shield has no decorative connector; Swap retains its actionable reverse control.
- Yield is supporting information: neutral primary rate, secondary description and one filled info control. Align the description near the outer left edge of the paired cards, not their internal text inset.
- Entry tooltips can explain variable rates and estimates. Review must expose applicable fees, approvals, output guarantees, expiry and public/private consequences. Unknown estimates stay unknown.
- Empty or invalid amounts disable submission; wallet-connect/setup actions remain available. Request shows its summary and Done action after creation.

Action tabs stay within the widget, with 44px targets and 32px visual thumbs. Selected and hover surfaces share a 2px horizontal inset within each target, leaving 4px of visible separation between adjacent surfaces without reducing hit targets. Preserve complete labels. Modal content must scroll within the viewport and use the same controls as the widget rather than a separate visual variant.

## Personal balances and transactions

Use `myPoolsCardInset` and `MY_POOLS_COLUMNS`; embedded rows, dividers and footers must not add a second horizontal inset. Balances and transactions remain visible together, stacking below the widget on narrow layouts.

Measure the card, not just the window. At 600px and above, keep Time → Transaction → Amount → Details columns. Below 600px, use Transaction/Amount summaries with expandable details and a Filters disclosure. Swap legs stay within the Amount cell and adapt to its measured width. Never shrink text or introduce horizontal table scrolling to force desktop columns onto phones. Balance yield/pending metrics move into separate labeled slots when the measured ledger is narrower than 444px; use the shared geometry helpers for thresholds and widths.

Transaction filter bars have 32px controls with 4px vertical padding (40px total), 12px horizontal inset and 8px corners. Their paired selector chevrons sit in 16px slots. Inactive/open triggers stay transparent; applied filters use a subtle fill. Align labels with the row columns. The Details menu aligns to its trigger’s trailing edge; other column menus align to their starts.

Use `ClearFiltersButton` beside the card title only when filters are applied, reserving its space so the title does not move. It is a 13px text action with a 32px target and no resting fill. The Details search matches addresses; chain selection remains separate.

Transaction date/time, recipient labels, addresses and route details use default `SupportingText` (13px/19px), including expanded mobile rows. Use color to distinguish labels from values; do not shrink details with the small variant.

Personal histories show 10 rows per page. Use one neutral pagination surface with 44px arrow targets on either side of a single 13px medium Geist “N of M” label. Use tabular numerals, ordinary word spacing, and no extra column gaps. Keep disabled arrows visible and let the page count stand alone in the footer. Filters/scope changes reset pagination; shrinking results clamp the page.

Addresses with known full values use `CopyIconButton`; copy the full address. Private/unknown counterparties have no copy action. Status labels and transaction direction colours come from existing semantic helpers; visual edits must not infer new transaction states.

## Token picker

Use `CardTitle`, a flexible `SearchField` with 16px input text, and a chain dropdown to its right. The search field keeps its 38px height and the trigger uses the shared responsive button height. The trigger uses 15px medium text and the shared paired selector chevrons. Long names truncate in the trigger but remain complete in the menu. **All chains** resets the chain filter; search is independent. There is no separate Clear filters action.

Inset the asset list 16px from each modal edge, matching the header/search inset. Each row has a further 12px horizontal content inset inside its hover/selected surface; align column headings and empty states to that same content edge. Preserve these insets on mobile.

Use one continuous supported-asset list, funded assets first, without wallet/pool section headings. When balances are relevant and results exist, show **Asset** aligned with the token icons and **Wallet balance** or **Shielded balance** aligned with the figures. Both use 14px/20px secondary text, with 16px clearance below search and 12px before the first row. Empty or balance-free pickers omit these headings and keep a 12px search-to-list gap.

Rows use the shared 32px asset marks and the typography scale above. Prefer two lines, with identity on the left and values on the right:

| Mode | Supporting identity | Values |
| --- | --- | --- |
| Wallet payment source | Chain; when filtered to one chain, shortened contract address for non-native assets | Wallet quantity, then known USD value |
| Shielded source | Asset/network identity | Private holding and its independent share-count hint |
| Destination / balance-free | Asset/network identity | No unrelated wallet balance; relevant yield/availability information may inform selection |

Wallet pickers omit yield and private holdings. Native assets never show sentinel addresses or repeat the symbol as a subtitle. Unknown quantities/prices remain blank; known zero remains explicit. Keep unverified and unavailable warnings. A payment asset with an active yield-deposit route must not display a legacy deposit-closed label.

Selection uses a recessed surface and accessible selected state without a trailing checkmark. Use the shared picker row target for pointer and touch feedback, and sibling controls for independent hints. Align an open chain menu below the measured filter row, including safe-area and font-size changes.

## Data boundaries and verification

Presentation changes must preserve accounting, quote, submission and request-scheduling behavior. Configured payment-asset balances remain supported; address-based portfolio discovery is disabled, and wider holdings scans require an explicit custom RPC. Do not add public-wallet balance reads to private-source pickers.

Use live data for the app preview. See [privacy request discipline](privacy-request-discipline.md) for request and privacy rules.

New features must start from the shared owners above. Extend an owner when a reusable pattern is missing; do not copy its classes into a flow. Keep one-off financial behavior in the caller.

For a shared-rule change, check related consumers, both themes, 320px and desktop layouts, relevant breakpoints, keyboard/touch behavior and reduced motion. Verify empty, filled, invalid and result states where affected. Run typecheck and applicable geometry/theme tests; use `bun run theme:vars:check` for generated-token agreement. Native visual behavior needs a simulator/device pass before release.

## Asset ledgers and financial overviews

`components/ui/asset-ledger.tsx` owns `AssetIdentity`, `AssetValue` and `FinancialMetric`. Use these on personal balances, Portfolio, Explore and pool detail pages. Asset identity pairs a 32px chain-badged mark with the ledger name and network type roles below. Never replace the chain with APY, a venue, or a quantity. Token quantity uses the name role with its USD equivalent in the network role; preserve loading figures. Available and pending shielded balance rows show the figures directly. Keep rate provenance with APY and transaction-specific details with the receipt. Home aligns asset identity, APY, yield earned and balance in shared columns. Below 444px, identity and balance stay on one line, with applicable yield figures below. The Pending section lists every pool with a pending quantity, including pools outside the ranked holdings. Pending-only assets appear once in that section. Use the provider’s per-chain, per-share earnings and preserve loading indicators and lower-bound qualifiers.

Home places the total above the full-width ledger at every breakpoint. It lists the five largest known holdings by unrounded USD value, and provides an explicit View portfolio action. Unknown values follow known values; the total covers all holdings. Portfolio retains the complete holdings view and its existing account gates. Its measured card width selects full columns at 928px; compact cards keep identity and balance at opposite edges, with wrapping names, a separate metric grid and independent actions below. Do not shrink asset typography to force a single row. Never parse abbreviated currency strings to sort money.

### Responsive financial scale

Use these shared roles for screen text in CSS pixels or native layout points. Card columns still respond to the measured card width. Use the same roles on iOS, Android and mobile web.

| Role | Below 640 | 640 and wider |
| --- | --- | --- |
| Ledger name, token amount, compact metric | 16/22 | 18/24 |
| Network, equivalent below a compact metric | 13/18 | 14/20 |
| Metric label | 13/20 | 15/20 |
| Standard overview value and supporting value | 22/28 and 16/22 | 26/34 and 18/24 |
| Prominent overview value and supporting value | 32/38 and 16/22 | 40/48 and 20/28 |
| Standard card horizontal inset | 16 | 24 |
| Gap between compact metric grid rows | 12 | 20 |

Use `CARD_CONTENT_INSET` for custom card headers and their ledgers. Preserve larger hit areas around compact controls. Keep the full amount available when text wraps or the amount field fits a long input. Action-widget fields use a 38px input height, measured at the outside border. Token amounts start at 30px in compact layouts and 32px in wider layouts, then shrink to fit long values.

Financial overviews use the responsive metric roles below. `StatGrid` in `components/pools/stat-display.tsx` wraps metrics into available space rather than shrinking typography. Pool statistics occupy a full-width card below the pool balance. Use semantic card surfaces, the shared card content inset, and no decorative nested cards for each statistic. On narrow screens wrap identity/value rows and metrics; do not squeeze text to preserve desktop columns. Preserve scope, unknown/loading states, rate provenance, and operation handlers.

Use the shared neutral control face (`NEUTRAL_CONTROL_FACE`) and `ACTION_CARD_LABEL_TYPE` for View portfolio, Consolidate notes and card sign-in actions. These controls use a filled surface, the responsive button height, 12px horizontal padding and a 14px medium label with 20px line height. View portfolio adds a directional arrow.

For a text-style destination, use `NavigationAction` with 16px/24px medium primary text, a 20px medium Geist → glyph in a fixed 20px slot, 32px minimum face and 12px/3px horizontal/vertical padding. It shares `directional-action` arrow motion with the landing CTA: 4px horizontal travel over 220ms using cubic-bezier(.22,1,.36,1), fine-pointer hover only, with no movement under reduced motion. Quiet utilities such as Edit recipient and View activity retain InlineAction.

The private-balance summary uses a 30px/38px semibold total below 640px and 36px/44px above that breakpoint. Leave 16px between the summary and ledger. Keep the amount on the leading edge below its heading.

For a trailing card destination, use `NavigationAction alignEnd`: the resting arrow aligns with the amount column’s right edge, while the control extends its 12px padding and 1px focus border into the card inset. Do not remove hover padding to align the visible content.

Card titles use the 16px medium, 20px line-height treatment from `CardTitle`. Align the top of that line 20px inside the card, using My private balance as the reference. Allow 16px from the title line to the next section. A value or subtitle paired with its title stays in the same group and uses the metric or subtitle spacing. A single-line disclosure header is 44px tall with 12px above and below its title in both states. Holding the title in place lets the body open beneath it. The full header toggles by pointer or keyboard. Only hovering directly over the 28px chevron highlights it. Keep keyboard focus visible on the header. Toggle the body immediately, with no height, opacity or chevron transition. `LedgerHeadingRow` centers the title in a 32px minimum row and owns these insets for ledgers and disclosures. Let the row grow when text or controls wrap. Keep 8px between the action widget and its supporting disclosure cards, and 24px between full data cards. In Chain registration, the shared header supplies the full gap to the introductory text. Dividers start at the chain rows. Chain rows have a 40px minimum height. Payment request status and transaction scope use SegmentedTabGroup with a selected thumb. Payment requests use compact secondary buttons for Export and Import and separate ledger rows with spacing. ReceiptExplorerLink uses the shared hover fill and moves its external arrow diagonally by 2px on fine pointers when motion is enabled.

My transactions keeps the privacy route below the operation name. A separate icon and label describe approval or funds availability. A completed outgoing transaction does not imply spendable funds.

My transactions uses spacing and column alignment to separate rows, without horizontal row dividers or a rule above expanded mobile details. Preserve the 16px row padding and 12px detail spacing. Sparse dropdown group separators retain their existing treatment.

Private-balance cards use 20px top and 8px bottom padding. The footer adds no extra top padding: NavigationAction already provides its own vertical breathing room. This balances the visible header/footer spacing without increasing card height or reducing the button’s hit area.

Use `InfoHint` for a labeled information trigger. Native taps present the explanation in a platform alert. Filled information icons resolve through `AppIcon` to `InfoIcon`: a filled circle with a larger bold Geist “i” and contrasting theme-background ink, retaining the caller’s icon size and HoverHint’s hit area. Do not add local serif/SVG info glyphs. Pending hints sit beside their column labels (and beside the corresponding labels in compact layouts), never inside a row-navigation button. APY reuses `NET_APY_HINT` from the action-widget explanation; Pending reuses `PENDING_BALANCE_HINT` in `services/funds-state.ts`, with no promised approval duration.

### Extending the bold overview system

- `MetricLabel` owns the responsive metric label and optional independent `InfoHint`. `FinancialMetric compact` uses the ledger value role. Default and prominent metrics use the overview roles below. Do not invent a fourth financial scale or use APY as an identity subtitle.
- Portfolio measures its card: at 928px it uses Asset, APY, Yield earned, Balance and action columns with 20px gutters. Below that width, keep identity/quantity together and disclose the same yield information in separately labeled groups. My private balance and All positions share an Awaiting approval section below the active assets. Pending-only holdings appear there once. Yield earned must remain available on phones. Use spacing, not row separators; keep chart expansion and actions independent.
- Pool pages keep the pool-specific balance above protocol statistics. A single-asset balance leads with token quantity and its USD equivalent below. Personal activity uses compact metrics without a nested decorative card. Compact pool action preparation reuses ActionTabButton, AmountPanel, AmountInput, AmountMetadata, AmountPreset, AssetSelector and ActionButton; it preserves the exact share-denominated handoff into the existing modal. Do not duplicate its actions in another button bar.
- Explore uses the same identity, quantity/USD hierarchy and compact metrics. `YieldMetric`/`LiveYieldMetric` display neutral APY with the shared explanation. Unknown rates render no invented figure. Keep scope and source attribution visible.
- Menus on these pages use MenuSurface/MenuOption/UtilityIconButton, including selected fills and keyboard feedback. Empty and signed-out states use Card and ActionButton. Preserve unavailable/disabled semantics rather than substituting false zeroes.

`PageControls` owns the polished pagination used by personal and public activity and Explore: 44px arrow targets, 16px Geist arrows and a single 13px page label. Callers retain one-based/zero-based conversion, filter resets, page sizing and clamping. Do not recreate Prev/Next button styles per table.

Shared controls forward native `accessibilityState` and explicit web ARIA state through `controlAriaState`; RN-web does not infer all fields from the native state object. Disclosure and selected controls must expose both. HoverHint connects its visible bubble with `aria-describedby` and Escape dismisses hover-only as well as focused hints.

`ActionTabButton staticThumb` provides the same 2px horizontal / 4px vertical selected inset for compact tab groups without an external animated thumb. The polished action widget keeps its existing measured thumb; never add a second one there.

### Overview refinements

- Portfolio allocation is a peer of total balance, earned yield and pending at wide widths, wrapping below only when needed. Allocation hints show token/network identity, token quantity and USD value in a 316px maximum structured tooltip through HoverHint; do not change the reference explanatory bubbles globally.
- Portfolio identities navigate to their pool. Each active position has a separate Actions SelectorTrigger with the shared responsive face and Geist down arrow. It opens an end-aligned menu beside the trigger on phones and desktop. The choices are Shield, Send, Withdraw, Swap and Request. Available actions return to My Pools with the asset selected via the existing one-shot, chain-bound in-memory handoff. URLs carry only the action and opaque handoff ID. Portfolio balance amounts omit share-count tooltips; transaction forms retain their existing disclosures.
- SelectorTrigger owns raised overview navigation/chain-selector material and displays paired chevrons for filters or the Geist down arrow for navigation. Use MenuSurface/MenuOption with focus management and viewport bounds. Back controls use the same raised surface without a down arrow.
- Pool identity, APY and private token balance share the top band; token quantity precedes USD. My activity follows directly. Pool statistics must use the matching asset and chain, never protocol-wide counts as a fallback. Token/USD pairs must come from the same source.
- Explore rows keep APY and TVL in aligned independent columns; all published secondary statistics remain visible in the same wrapping metric row, without disclosure controls. Numeric columns use FinancialMetric align="end" (including label, value and dollar equivalent), consistent 20px gutters and the compact financial value scale. Pool rows use 12px vertical padding; their card heading uses the shared 20px title inset and 16px clearance. Show more uses NavigationAction aligned to the content edge. Standalone figures and repeated rows follow the responsive financial scale. On phones, give the asset and chain their own header above a left-aligned three-column grid. Put column filters behind the shared `LedgerFilterDisclosure` on narrow cards. The trigger shows the number of applied column filters. Scope and source freshness use readable 14px/20px secondary copy.
- Transactions activityCard reuses the polished row/filter/pagination presentation independently of ownership scope. Pool pages allow Mine/All with shared tab controls; Explore uses fixedScope="all" without a toggle. Keep asset-and-chain filtering on every relevant swap leg and preserve private ownership derivation.
- Do not synthesize price or TVL history from current prices, private balance history, or incomplete event windows. Add charts only when a complete, truthful historical series is already available through the approved shared public cadence. No holding-specific or route-triggered chart requests.

Pool TVL lines, fills and inspection markers use swatches sampled from the displayed token artwork. Yield shares follow their displayed underlying mark. Bright lines on white use a thin contrasting edge. Portfolio and Protocol TVL use the action CTA blue.

Portfolio uses the same 26px/34px value scale for private balance, yield earned and pending. Each row uses the shared Actions selector. PoolPageHeader places an inline BackNavigationButton beside an inline SelectorTrigger. Both have transparent resting surfaces, shared hover feedback, keyboard focus indicators and separate targets at least 44px high. The selector groups the chain-badged asset identity and Geist down arrow. Balance, APY and personal activity follow in one row with 24px gutters on wide cards. Compact summaries place the same metrics in equal-width cells with 12px column gutters and 20px row spacing. There is no separate My activity title row. Transactions activity cards use the shared toolbar title alignment and 8px bottom inset; scope tabs use ActionTabButton roomy for 16px horizontal hover padding. Single-page pagination is omitted; multi-page controls retain disabled boundary targets.

MetricStack sets the heading-to-value gap for FinancialMetric and custom metrics. Use 2px below 640px viewport width, 4px from 640px through 1023px, and 6px at desktop widths. Home balance cards use the same spacing wherever the title stacks above the total. Group the token amount and USD equivalent with a 2px gap. Do not apply the heading gap between those related values. Numeric ledger columns align headings and both value lines to the right; descriptive identities stay left aligned. Allocation hints use one horizontal identity/value row (asset over chain, quantity over USD), capped at 316px and constrained to the viewport.

Header selection motion must remain running across route changes. Transfer elapsed time between route-owned headers; never pause a Web Animation and expect assigning startTime to resume it. Verify navigation through all four primary destinations.

AssetSelector and the pool picker use the Geist down arrow. FilterIndicator provides paired chevrons for ledger and chain filters. MetricStack owns heading spacing for custom metric content; use it instead of local label/value gaps.

Explore pool rows omit pending balances. Keep pending information in personal balances and the pool-specific detail view; the protocol directory prioritizes APY, TVL and published activity totals.

Repeated pool statistics use one LedgerHeader strip when the measured card fits all columns. Header and rows share the same column minima and 20px gutters; never independently wrap a data row under a single-line heading. Reuse LedgerHeader for the recessed My transactions/Pools header surface. Narrow layouts keep local labels so wrapped figures retain their meaning; do not force a horizontally scrolling table. APY help belongs in the shared heading, not on every desktop row.

Explore uses BlockchainFilter closeOnSelect: selecting a chain or All chains commits the selection and closes the menu, restoring focus to its trigger. Header reset actions size to their full label plus shared control padding; never constrain Clear filters to a stale fixed text width. Allow the header to wrap as a unit when space is limited.

PageContent owns the 1240px desktop content maximum shared with My Pools via PAGE_CONTENT_MAX_WIDTH. Portfolio, Explore, Ecosystem and full-page transactions use it with 20px outer gutters. Keep narrower widths only for focused forms or reading content inside the page, not an unrelated page-wide cap. Navigation selection animates transform on the compositor immediately on press and shares the document timeline across route headers.

Full app page bands use `PAGE_CONTENT_MAX_WIDTH` (1240px total, including both columns and their gap) from `services/page-layout.ts`. Do not give individual routes narrower caps. Card pages use `PAGE_CONTENT_TOP_GAP` (28px) below navigation; fixed headers add their occupied height separately. Balance summaries reserve a 32px gutter before the asset ledger; ledger columns share compact geometry between headings and rows.

Ledger filters use `LedgerColumnFilter`: 14px/20px labels and paired selector chevrons, shared menu/focus/selection behavior. Explore opens with ten pools; filters retain missing-data semantics and monetary ranges state USD explicitly. APY explanation remains available in its filter menu. Portfolio row hover spans identity and financial columns, ending before the independent Actions selector. Cards at least 896px wide use four equal 152px trailing columns with 20px gutters. At 440–895px the selector sits alongside the yield metrics. Below 440px it has its own right-aligned line.

## Utility dialogs and payroll

`UtilityDialog` owns the bounded utility shell: a left-aligned 20px/26px semibold heading, shared close button, 16px phone-sheet or 24px desktop insets, scrolling body and optional wrapping footer. It uses 520px by default, with 440px compact and 640px wide variants. Both cap height to the current window, including short landscape windows. Caller-owned transaction locks, privacy disclosures and recovery state must survive presentation migrations. Preserve specialized pinned-footer shells where content requires them; do not wrap scroll views twice.

Primary and secondary action buttons use a 32px minimum height through 540px and 38px above it, with 16px horizontal padding on standard actions and 14px on compact actions. Dense segmented filters and ledger column controls use 28px visible surfaces. The 2px inset makes a segmented track 32px tall. Page navigation retains its 32px thumb. Page navigation leaves 4px of track around the selection. Paired action amounts sit 8px apart. Same-asset reviews and receipts use one primary amount, with gross debits, fees and recipient details retained as supporting information. Swap reviews show both quoted assets. The modal close control keeps a 44px target, a centered 32px hover surface and a 16px X. Utility dialog titles and close buttons share a row, with descriptions beneath.

`DialogButton` owns blue primary, raised secondary and semantic danger utility actions. Payroll adapters compose it with shared `TextField`, `ActionTabButton`, `Pill`, `UtilityIconButton`, `PageControls` and `FinancialMetric`; they are not a separate design kit. Payroll uses `PageContent` and keeps all five destinations in one outlined tab rail. Payroll action buttons use the compact 32px height on desktop and mobile. Mobile Payroll inputs match that height and retain 16px text. Secondary buttons use the same soft border token as the navbar and cards. On mobile, the outflow plot spans the card and the paid total and monthly average align at its right edge below the plot. Payroll uses the shared TVL grid and blue series color. Center one separate bar on each paid month, with the shared blue gradient and a blue top edge that fades down both sides to the baseline. Leave zero months at the baseline and expose their values through the same hover, touch and keyboard inspection as paid months.

`useReducedMotion` is the live web/native preference owner. Shared Modal disables entrance animation under reduced motion; native Modal reserves both system insets. BottomSheet stops its entrance on preference change or cleanup. Native operation overlays use Modal rather than web-only fixed positioning. Web operation overlays keep their established stacking order. Financial data and external-request schedules remain in their existing owners.

Accounting does not assemble its export ledger or parse stored per-chain note exports while closed. Opening recomputes from the current account and history; ownership and history-ready export gates remain unchanged.

Navbar selection uses an in-place 120ms opacity settle (0.94 → 1), without sliding or stretching. Initial layout and reduced motion are immediate. Home balance rows use a full-width hover target with 12px horizontal and 10px vertical breathing room; inline hints and consolidation remain independent controls.

`PoolTvlChart` sits below pool Statistics. Asset series use a single stroke in colors sampled from the displayed token artwork. Protocol TVL and Portfolio use `buttonAction`. The 1D/1W/1M/All windows are local views of the already-scheduled public ASP event snapshot. Values are exact base-unit cumulative deposits minus transact outflows and ragequits, converted to chart numbers only for display. Show underlying asset amounts using sampled historical conversion rates, never raw yield-token counts or today’s rate applied to history. Limit the visible history to rate coverage. This can differ from accepted TVL above. Unknown, partial, inconsistent or unsupported history stays unavailable. No chart interaction schedules a request.

The Portfolio allocation bar and asset charts share the asset palette in `constants/theme-data.ts`. TVL charts use round 1/2/5 axis steps and subtle horizontal/vertical grid lines. The range tabs use ActionTabButton’s dense 28px option inside a 2px inset track, matching filters. Attribution at the bottom matches Explore: “0xbow.io figures as of …”. Static chart geometry is memoized; pointer inspection uses binary search and at most one update per animation frame.

The hover date follows the inspected point along the bottom, clamped within the plot and styled like the resting muted date legend. It temporarily replaces the end labels. Grid lines are thin solid strokes with enough contrast against both themes. The vertical scale leaves only 4% headroom above the largest observation, with round axis labels. Protocol TVL uses the same renderer below Explore statistics: all configured mainnet event balances are valued at the ASP's daily historical prices. A price can be shared across chains only for a known matching underlying currency; vault conversion rates remain specific to the chain and asset. Known stablecoins without a price sample use a $1 peg; available historical prices take priority. Missing non-stable prices or conversions cannot produce a partial protocol total.

In asset picker chain menus, show unsupported swap routes as disabled rows with the subtitle “No swap route yet”. All action tabs use the same copy and secondary text style. Asset-specific restrictions and temporary quote failures keep their own descriptions.

Use the shared `Skeleton` for private data and inline figures (Skullet’s public `SkeletonBox` on web, with the same 2.4-second pulse on native and a still box under reduced motion). Protocol statistics uses the same labelled metric slots on every platform. Reserve space for both headline amounts and optional counts on first load. Show count labels only when the feed supplies their values. In compact layouts, keep the two amounts together above the count row. Group decorative boxes for one pending read under a single accessible label. A supporting dollar value from an independent source stays visible while the token amount resolves. Never use zero, a dash, or empty-state copy while the underlying data is still loading. An empty or zero amount input shows 0 received and $0.00 before any quote. Omit optional equivalents when a price is unavailable. Confirmed zero remains numeric; failed reads show unavailable copy. When an amount has a supporting dollar line, place a placeholder on each line until its value is known. Use `InlineFigureSkeleton` inside text so the placeholder shares its line height. A standalone loading figure includes its currency or token unit in the placeholder. Keep the card title and available figures visible. Use a shorter placeholder for the supporting dollar line. When both the private balance and holdings are unknown during discovery, present the card body as one loading region with the geometry of the total and an asset row. Reveal available same-account holdings or a cached total as soon as either is useful. A pending yield or conversion only owns its value lines. When private data requires a wallet signature, place the neutral Sign in to sync action at the trailing edge of the card title row. Center the button on the title line with `CardSignInButton` so its height preserves the usual title inset. Keep same-account cached values and the rest of the page visible. Omit unresolved totals, counts and empty ledger controls until a read can proceed. Use Retry for a failed key initialization. Leave inapplicable yield cells empty. Use the action progress tiles beside a known My private balance during sync, with 16px of horizontal space. Other pending financial metrics use the whole-value placeholder. Optional sections appear once data establishes that they belong on screen. Keep transaction and wallet-approval progress labels meaningful.

Loading and empty states share the same rules in cards, dropdowns, sheets, and modals:
- First read: use `Skeleton` for figures. In a ledger with an unknown number of rows, keep the toolbar visible and use the count slot for loading. Use the actual row layout when the initial inventory is known. `FigureText` and `FinancialMetric` delegate pending figures to this shared renderer. Never render a count of zero before its source settles.
- Refresh: retain known content while it remains valid for the current account and scope. Do not replace known rows with placeholders merely because a refresh is running.
- Settled empty: use `constants/empty-state-copy.ts` for shared messages. Use “No transactions yet.” for an empty feed, “No transaction updates yet.” for notifications, and “No [items] match your filters.” for filtered lists. Keep account, network, and device scope explicit when needed; do not imply unavailable data is empty. Use sentence case for “Reset filters”.
- Failed read: explain what could not load and provide Retry where supported; do not keep a perpetual skeleton. A locked account requests sign-in instead of asserting emptiness.
- Reserve icon and avatar dimensions with an empty decorative slot while loading. Show skeletons for the adjacent text and figures.
- Active operations (wallet connection, signing, proof generation, camera permission checks, submission) keep meaningful progress labels and existing progress indicators. They are not data placeholders.
- Keep the last positive card width when a retained tab reports zero width while hidden. Its first visible frame should use the same grid as its last visible frame.
- For a public directory with a configured inventory, reserve up to its first page of rows inside the ledger. Fill unknown figures in the existing cells. For private history with unknown membership, use the count slot until discovery completes.
- Preserve the settled component's geometry. Shared placeholders constrain their width to the parent, expose a loading accessibility label, and honor reduced motion. Do not add local shimmer animations or one-off skeleton styles.

The pool detail top card labels its balance “My pool balance”. On phones, yield-bearing pools group Balance, APY and Yield earned above the three activity counts. Pool and Portfolio use the same earned amount for each asset and chain. Balance, pending funds, APY and personal activity are scoped to that route’s asset and chain; private figures stay skeletons during account hydration.

FinancialMetric pairs each primary figure with its supporting size from the responsive financial scale. Statistics inherit these sizes instead of independently styling their dollar equivalent. Compact thousands use lowercase `k`; millions and billions retain `M` and `B`.

On phone pool cards, place Pool TVL, Deposited and APY in the first metric row, with Deposits, Withdrawals and Transfers aligned below. Use 15px balance, APY and count values with 6px column gutters. Keep the chain selector in the card header. On narrow portfolio rows, place Actions on the right of the asset header. Show Balance, APY and Yield earned below, with the yield label and amount aligned to the right edge of Actions. Mobile payroll keeps all five tabs, including Settings, on one line with a 28px thumb.

Explore’s pool expansion control stays visible after expanding and switches to “Show less”. Use the shared SelectorArrow (down when collapsed, flipped up when expanded) and its existing dropdown motion; collapsing returns to the initial rows and resets pagination.

Pool and protocol TVL charts begin no earlier than the v2 launch, October 20, 2026 at 00:00 UTC. All ranges share this cutoff; retain earlier events for accounting and carry the opening balance to the boundary. Date legends use UTC so launch never reads as October 19 locally. Pools with later available coverage start at that coverage.

TVL range tabs sit at the top-right beside the title/value block, preserving the dense thumb styling. The header wraps on narrow cards without squeezing labels; the bottom contains only dates and source attribution.

Pool Statistics uses two rows of three on wide cards: Pool TVL, Total funds accepted, Average deposit; then Deposits, Withdrawals, Transfers. On narrow cards preserve that order in the compact list. Average deposit uses the ASP’s pool-specific approved-deposit average in base units, converted through the pool’s own share rate to an underlying token headline, with USD below. Missing average/rate data remains unavailable/loading instead of deriving an average from unrelated totals.

## Utility-dialog hierarchy and density

[Utility modal rules](modal-design-system.md) define compact (440px), standard (520px), and wide (640px) widths, content-sized height, pinned actions, and concise notices. `DialogButton` primary actions use blue. `DialogNotice` uses the approved B treatment: a stronger semantic fill, no outline, primary body text and an unboxed icon. Supply `title` for the D treatment on longer notices, with a semibold heading and secondary details. Informational dialogs can omit a footer. Task dialogs place one primary action last, with a neutral Cancel before it.

Utility dialogs use `DialogTitle` (20/26 semibold), `DialogText` (14/20, semantic tone and weight), and `DialogButton` (responsive shared button label and height, wrapping labels and 6px hit slop). Keep content in a shrinkable scroll region; short landscape windows must still reach every action. `UtilityDialog` owns the shell and forwards dismissal lifecycle and operation locks. Specialized portals retain their focus/stacking owner but share these visual roles. Form inputs use `TextField comfortable` at 16/24 to avoid mobile browser focus zoom; multiline data remains selectable and top-aligned. Never reduce text or hide disclosures to fit a dialog.

Home uses dense asset typography at 16/22 primary and 13/18 secondary. Standard ledgers use 18/24 primary and 14/20 secondary. Both use the same 32px asset mark and 18px badge. On compact balance rows, the asset name and network can wrap within the identity column. Balances share a right edge across holdings. The home total is 36/44 and previews the five largest holdings. Allocation legend labels and More use the card surface at rest and shared hover feedback. Allocation tooltips share 14/20 primary and 12/18 secondary for assets and More. These are named density roles, not page-local overrides.

Shared receipt and verification links open in `ShareLinkDialog` above the app. Full-page wallet settings use `UtilityPage` with the app header and back navigation: a shared 560px single-column form width, 24px gutters, 32px top inset, and bottom padding derived from `useTabBarClearance`. Dashboard routes retain `PageContent` at 1240px. These are reusable layout roles, not route-specific width overrides. `SelectionChip` owns multi-select filter material, 44px targets and checkbox semantics; Accounting supplies only labels, counts and selection state. Loading counts use FigureText.

Both personal ledgers show earned yield as a token amount above its dollar equivalent using AssetValue. Portfolio places the shared Pool history chart between All positions and My transactions. Its full range begins at the first owned deposit. Device observations take precedence over indexed daily estimates. Reconstruct estimates locally with chain-specific historical prices, vault rates and dated owned notes. Leave unpriced days blank and close each contiguous area separately. At 1040px of measured ledger width, show status text with its mark and give Network its own column and filter. Keep aligned swap legs within a 360px track. Smaller ledgers keep network filtering under Details.

Use sibling sections for Registration required and Awaiting approval. On mobile, label the approval section Pending and use 14/20 medium for both section headings. Standard single-line fields and buttons share a 32px mobile height. In the Pool overview, reserve 80px for the middle track so Withdrawals fits on one line. Mobile position metrics use 12px gutters, increasing to 16px from 390px. Cards narrower than 300px place Balance above APY and Yield earned. Show each only when it has holdings or a registration recovery action. Center one neutral Register to spend text action in the registration header. Show each affected asset and chain opposite its registration-gated quantity and fiat value. When deposits also await approval, group them separately. Pending-only holdings stay visible in Portfolio in the shared Awaiting approval section beneath the active rows. They never enter active balance or allocation. Below 500px of plot width, Pool, Portfolio and Protocol charts place the title above a single row with the value on the left and compact range tabs on the right. Large pool quantities use the pool list’s compact token format.

Wrapping metric columns give their flex basis the same value as their minimum width. Yoga must measure the wrapped line at that width before allocating its height; a zero flex basis can make native rows overlap. AssetIdentity grows horizontally inside row containers, not vertically inside a width-only column.

Receipt sharing uses `ReceiptQr` and `ReceiptCopy`: a 172px high-contrast QR with 12px quiet space, a readable three-line payload preview, and a 48px minimum copy target with explicit feedback. Payloads longer than 1,500 ASCII characters fall back to the complete copyable link, never a failing QR. Copy previews may truncate encoded data; copying must retain every byte. Never truncate explanatory disclosures. Leave confirmations retain their topmost overlay owner but use DialogTitle, DialogText, DialogButton and bounded scrolling. UtilityDialog's close lock applies to Escape/system back as well as its close and backdrop controls.

Source credits beneath graphs and statistics use `AttributionLink`. Preserve the inline typography, underline and secondary resting color; hover, keyboard focus and press use the primary text color. Do not add padding, backgrounds or font-weight changes that shift the attribution line. Web links keep new-tab behavior and a visible keyboard focus indicator; native links retain platform URL opening.

Modal close controls use a 44px target with a transparent resting surface. Hover reveals a centered 32px surface. Keyboard focus uses the menu focus indicator.

Transaction details use the shared utility shell with the action as title and date below. Render both swap legs with `LedgerSwapPair` and `LedgerAmount`, using the same chain-badged assets, figures and direction as the history row. Stack the labeled legs in narrow receipts. Follow the amounts with compact metadata rows. Combine the routing provider and explorer link when they refer to the same service. Preserve private amounts, loading figures, fee reconciliation, source and destination networks, delivery and ASP statuses, and explorer privacy hints.

### Transaction review, progress and receipts

Lead with the amount and unit from the operation’s frozen quote or receipt. Keep estimate and minimum qualifiers with the figure. Use `OperationSummary` for the same tinted surface, responsive amount typography and left-aligned supporting label as the entry form. In widget reviews, place the quoted input and output in adjacent panels before fees and routing details for swaps. A plain withdrawal leads with the net amount and its fiat value, followed by the recipient and fee details. A send review shows the recipient amount, recipient, chain and fee. Use `PairOutput` for an 8px gap in entry and review. The widget uses plain separation. To restore the directional control, enable `showArrow` on the shared component. Its 20px Geist arrow sits in a 30px tile with a 3px rim and a 44px target for swap reversal. Use the input surface for the debit and the output surface for the recipient amount. Keep labels close to the figures without reserving space for entry controls. Standalone dialogs retain a title. Group receipt details with the figure and use the widget’s filled primary button for the next action. Remove entry controls from the active operation when the provider owns the amount. Preserve the recipient, fees, chain, expiry, public fallback, claim-link and recovery decisions wherever they apply.

Show estimates in the amount label or accompanying hint. Omit approximation glyphs from the figure and retain minimum and less-than signs. Request receipts display the frozen asset and amount. The editable asset selector belongs to the draft.

Use `FlowProgress` beneath the summary. Three tiles take turns sliding into an empty corner beside one live status sentence. Each tile keeps a distinct tone, using the foreground at 100%, 65%, and 34% opacity. Standalone busy indicators use the same `ProgressIndicator` tiles. Drive transaction copy from the active wallet, SDK or relay step. Creating a payment request stays on the form until the link is ready; show a signature prompt only when signing. Reduced motion keeps a static mark and the same status updates. A measured batch may also show its actual progress. Show decision controls while waiting for consent. Use `ReceiptExplorerLink` for receipt and bridge tracking links. Its 18px Geist ↗ sits in a 20px slot next to the label, followed by an independent 16px privacy warning. Keep the link and its privacy warning aligned to the leading edge. Use the receipt headline for the actual outcome, including source confirmation while a bridge is still pending.

Phone navigation uses the same labeled 18px icons and neutral selected surface on native and web. Each tab owns its entire equal-width hit target. Native also exposes Card. Preserve bottom safe-area clearance when changing the dock.

### Secondary dashboard cards

Place Chain registration and Payment requests directly below the home action widget. Use `Card` and `CardDisclosureHeader` for both. Lead with the title, place a count or actionable status beside it, and reserve the trailing chevron for expansion. An expanded registration lists network identities and setup actions. Request success puts the pay link first. Group the scrollable payload and export actions under a Backup and export disclosure. Request rows share `LedgerTimestamp` and `LedgerAmount` with My transactions. Group the network-badged token mark with the amount and USD value, and align the status and link action at the trailing edge. Home shows five requests per page, and the dedicated tracker shows ten.

Use `MenuSurface` and `MenuOption` for chain filter menus. Use the shared selected fill and `MenuOption showCheck` for selected choices. Pressing uses the `controlPressed` token on touch, mouse and native. A selected choice retains its checkmark during a press. Disabled options keep their reason readable at full opacity and use muted text for their name. Token and pool pickers share the same row target and selected fill. Use `interaction-surface` for rows and `interaction-control` for control faces so both themes distinguish hover from the surrounding card, menu and selected fill.

Use `MenuToggle` for binary settings in menus. Its 44px row owns pointer and keyboard interaction. The unchecked track has a visible outline and a contrasting thumb, and the checked thumb moves to the other end of the accent-colored track.

### Transaction history

Keep the transaction type and privacy route on two lines. Use the shared TransactionStatusMark in its own leading slot. Use the same filled green check for approved and completed transactions. The status label retains the distinction. Use a clock for pending approval. Keep the status mark interactive at every ledger width so hovering, focusing or tapping it reveals the status. The checkmark with paired selector chevrons filters status. Align it with the row marks and align the separate Transaction filter with the type text. On phones from 375px through 540px use 15px for token amounts and 13px for fiat in the summary column. Keep 14px and 12px on narrower phones. Center the token mark on the primary amount line. Mobile rows share a leading edge for every asset mark. On phones, inset the asset group 4px from its column start and left-align the token and fiat figures 8px from the mark. Measure the row inside the card padding. Both mobile ledgers use 14px horizontal insets on cards narrower than 320px and 22px above that. Align the 20px status slot optically with the title by starting the identity group 6px before the content edge. Leave 16px between the slot and transaction text on every summary row. Keep the transaction text and amount on their column guides. Reserve 28px for the always-visible transaction actions menu, with 12px extra separation from the amount and a 6px trailing inset. Below 320px of content width use 8px and 4px respectively. Tapping a summary row opens transaction details directly. View Details is also the first menu action. Below 440px of content width the asset column uses the shared ledger sizing rule, with a 126px minimum on narrow rows to fit a marked token amount. Give the remaining space to the transaction identity and its trailing actions menu. Use 8px between columns, reduced to 4px below 320px. Below 264px put the amount on its own line. Keep the timestamp visible below the route in summary rows. Show Time unavailable when the source has no reliable date. Pools use two rows of three metrics with consistent column starts. Verify personal and public ledgers at 320, 360, 390 and 430px, including an incoming transfer, a swap and an open actions menu. Smaller swap marks let both legs share the amount column. On narrow phones the pair uses the width below the transaction identity.

The transaction row opens View Details. Asset marks use `PoolAssetLink` and open the pool for that leg’s chain and asset. Keep the row target, asset links, disclosure and menu independently focusable. Use the same hover surface as the balance ledger.

The landing page mounts the shared action widget. Keep amount entry, token and network selection, recipient fields and advanced settings in the same owners as the connected forms. A visitor can prepare a draft and connect at its action button. Offer Swap only where the configured provider can accept a source from the hub’s eligible pools.

### Interaction ownership

Use `MenuOption` for list choices, `ChoiceButton` for presets and `FilterPill` for compact category filters. Pass selection and availability to the control so its visual and accessibility states agree. Dialog and action buttons share their disabled surface and foreground through `buttonSurface` and `buttonInk`. Keep supporting explanations readable when their action is unavailable. For custom interactive content, use the shared interaction classes in `global.css`. Reserve opacity feedback for artwork.

The header version switch and page navigation use the shared navbar segment styles for the track, thumb, label and interaction states. Both tracks have a 4px inset. Page navigation uses a 32px thumb in a 40px track. The version switch uses the compact track with a 24px thumb so its 32px outer face aligns with the account and theme controls. Connection Settings uses the same 32px utility button and 20px glyph as the theme toggle.

The landing page and app pages share the grouped footer. Place it after the page body inside the scroll view, aligned to the shared page width and gutters. Short pages reserve the first viewport for content.

Withdraw, Send and Swap show the USD equivalent of the receive figure beneath it. Tapping a priced equivalent switches the units shown. On receive panels this changes only the readout. Keep its size stable and use the same text control for token and dollar values. Price the net output in its destination units using existing data. Empty amounts show $0.00. Shield alone pairs the output equivalent with the shielded balance. Amount input digits and the zero placeholder use the primary text color in each theme.
