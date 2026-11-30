# Utility modals

Utility modals use the same bold type, recessed inputs, rounded controls, and blue task actions as the app. The action widget, My Pools, asset picker, and wallet controls remain visual references.

## Size by task

`UtilityDialog` owns these width presets. Height follows the content, bounded by the viewport. A single fixed height would leave short forms sparse and long forms cramped.

| Preset | Maximum width | Use |
| --- | --- | --- |
| `compact` | 440px | A code, confirmation, or short decision |
| `standard` | 520px | Import, export, accounting, keys, and short forms |
| `wide` | 640px | Request lists and multi-column review |

At 540px and below, the dialog becomes a full-width bottom sheet. It reserves safe-area space and keeps a visible close control. Headers and action footers stay outside the shrinking body scroll region. Short landscape windows and open keyboards must leave actions reachable. Connection settings retains its specialized scrolling shell and uses the shared width presets.

## Establish the hierarchy

Align the top of the title line 20px inside the surface, matching the standard card title inset. Headers with a 26px title centered beside a 44px close target use `DIALOG_HEADER_TOP` from `modal-parts` on dialogs and sheets. Use `DIALOG_HEADER_BOTTOM` below the header. Its 6px padding plus the space inside the close target gives a 15px gap between a single-line title and the first body item. Body and footer section gaps start inside the content area. Phone sheets use 16px sides, bottom padding and section gaps, with 12px between body items. Native modal hosts reserve the safe area once. Wider dialogs use 24px insets and section gaps with 20px between body items. Across both sizes, related fields use 12px to 16px, and labels sit 8px above their inputs. `DialogTitle` owns the left-aligned 20px/26px Geist semibold heading for utility and transaction dialogs and sheets. `DialogText` owns readable 14px/20px supporting text. Use persistent field labels when a placeholder disappears during entry.

Keep the title task-specific. Add a description only when it tells the user something the title does not. Put account and network context in a quiet metadata row. Encoded backups use a bounded, selectable monospace field. Explanations must remain readable and scrollable.

## Give each step one primary action

`DialogButton` uses blue for the primary action, a raised neutral secondary action, and danger styling for destructive actions. Utility buttons use a 38px minimum visual height, 16px/20px semibold labels, and 6px hit slop. Secondary actions use the reference control surface and its visible border. `DialogActions` owns the pinned footer. Use the shell’s section spacing between the body and actions. Use row padding for list items and transaction details. Put the primary action last, at the right edge on wide screens. Use intrinsic button widths on desktop, including single actions. On phone sheets with at least 540px of height, actions stack at full width in the same order. Short windows retain the compact row to leave the body accessible. Payment fulfillment puts Pay via Wallet first and Pay via Private Transfer last. Show the network as a Chain row alongside the transaction details.

For a collection such as Contacts, put the saved count in the title. Place Export in the shared header action slot using the 38px secondary dialog button. Search or the first list item follows the header directly.

Wallet sign-in, registration, connection settings, and exit confirmations follow the same footer rule. A custom modal host uses `DialogActions` for its action group. Keep field-specific copy controls, wallet choices, and explorer links beside their content. The landing widget and the header’s Connect Wallet modal share `WalletPickerBody`. Use shared `WalletChoice` rows with the provider’s announced brand image and an Installed indicator for detected browser extensions, a left-aligned dialog title and the shared EIP-6963 discovery list. Both use the standard top-right close control. In the widget, closing restores the selected action. Back to wallets returns from an account-key or pairing step.

Task forms provide Cancel followed by an action such as Import notes, Generate backup, or Save. The top-right close button uses the same dismissal policy as Cancel, Escape, and system back. Preserve operation locks. Informational dialogs can use the close button alone. Do not add a prominent Done button beside an unfinished export.

An export has two steps. Before generation, Generate backup is primary. After generation, Download backup or Share backup is primary, and Copy is secondary. Empty exports show an empty message without a payload or download action. File loading belongs beside the input it fills.

## Keep notices specific

Use `DialogNotice` for one task-relevant warning or status. Use the approved B treatment: a stronger semantic fill, no outline, primary body text and an unboxed semantic icon. For longer or detailed notices, use the D treatment by supplying `title`: a semibold primary heading and secondary body copy, with a 4px gap. The notice owns its padding and text defaults. A warning explains a consequence, such as private-key disclosure. A failure appears beside the field or operation that needs correction. Instructions, prerequisites, and empty states use ordinary text.

Combine repeated warnings. Keep essential privacy facts, scope, irreversible consequences, and recovery limits. Account keys grant spending access. A private viewing key reads past and future notes and cannot be rotated here. Backups remain private. Do not turn these facts into multiple colored panels.

Pending data uses the shared Skeleton in the settled value or status line. Confirmed empty, unavailable, and locked states have distinct messages. Preserve known data during refresh when it belongs to the active account.

## Verify the result

Inspect populated, empty, loading, failed, disabled, and completed states in the browser and iOS simulator. Include both themes, narrow phones, desktop, short landscape, keyboard entry, and reduced motion. Compare the polished reference before and after shared changes.

The [WAI modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) informs focus containment, Escape dismissal, accessible naming, and focus return. The width presets, spacing, and blue actions above are this app's design choices. Interface Craft's review method informs hierarchy, visual weight, and removal of redundant copy.

## Dismissal and backdrop

The shared modal retains its last visible content through dismissal. ModalKeyboardAvoidingView also retains its keyboard inset during exit so the form stays in place. Callers can cancel operations and clear sensitive state immediately without showing the reset form during the fade. Reduced motion removes the transition. Web dialogs use a 140ms platform fade. Native dialogs use the platform fade. Focus activation and dismissal follow the actual animation completion. All modal scrims use the overlay token, black at 60% opacity in either theme. Navigation drawers retain their drag interaction.

## Accounting export

Accounting starts with an always-visible date range, followed by an activity checklist and optional counterparty address. All activity types start selected. A summary shows the number of matching transactions. Pending history uses Skullet, and invalid dates or an empty selection disable export. The main action downloads the filtered CSV in the browser and opens the native share sheet with CSV text on mobile. The CSV retains its existing ownership, fee, share-conversion and proof-link rules.

Transaction steps rendered both in the hub and in a modal use `OperationActions`. Inside a modal its primary and secondary buttons use the 38px dialog treatment. In the inline action widget, full-width transaction actions use a 38px minimum visual height. Compact action-widget buttons use the same height with tighter horizontal padding. These buttons share the same control radius and semantic surfaces. SelectionMark owns the 20px filled square and bold check stroke used by utility checkboxes.

Custom picker and debug dialog headers also use `DialogTitle` and `ModalCloseButton`. Close uses a 16px X with a 3-unit stroke on the icon’s 24-unit grid. The transparent 44px square target centers a 32px hover surface and uses shared hover and focus feedback. Pointer focus has no outline. Keyboard focus uses a neutral inset indicator, matching menu options, instead of the browser blue ring.

Transaction details use the shared utility shell with the action as title and a compact gap before the amounts. Use the prominent AssetValue for both swap legs, with direction above each amount. Date, time, and network belong in the metadata rows. Keep transaction, delivery, and ASP statuses in labeled metadata rows. A clickable token mark in a feed uses PoolAssetLink with the original pool symbol and chain ID. Preserve private amounts, loading figures, fee reconciliation, source and destination networks, delivery and ASP statuses, and explorer privacy hints.


The Shield entry form puts its full-width submit action directly below the amount controls. Pending validation appears on the action. Actionable errors stay beside the amount. A self-contained form can end at its submit action without a divided footer.

Claim dialogs show the payment amount, chain and owner. Name the current state once, using the action, progress indicator or next-step notice. Label the quoted net amount “Estimated shielded amount” and the confirmed credit “Added to shielded balance”. Keep the shielded amount on one row. Show the gas top-up once beneath the relayer fee.

Externally shared verification links, including legacy audit links, use the same anchored dialog as payment and claim links. Show verification results in its scrollable body and keep Back to Privacy Pools accessible in its footer. Wallet funding uses the same dialog with the shared QR and copy control. Full-page wallet settings use the app header and back navigation.

On web, a closed dialog allocates its portal when first opened and releases it after dismissal. Escape works during the entrance fade as well as after the focus trap activates. In a stack, the frontmost dialog owns that dismissal.

Ledger column filters use the anchored menu on web and UtilityDialog on native. Both presentations share the same option groups, checked state, and selection handlers. Native dialogs keep long option lists reachable outside the bounds of their originating card.
