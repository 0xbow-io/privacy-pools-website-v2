# Utility modals

## Shell and sizing

Use `UtilityDialog` for a task dialog. Choose a width by the content that needs to fit.

| Preset | Maximum width | Typical use |
| --- | --- | --- |
| `compact` | 440px | Code, confirmation or short decision |
| `standard` | 520px | Import, export, keys or a short form |
| `wide` | 640px | Request list or multi-column review |

Height follows the content up to the viewport limit. At phone widths the surface becomes a bottom sheet. Keep the header and action footer outside the shrinking scroll region. Reserve native safe-area space once and keep the close control and actions reachable with the keyboard open or in landscape.

Use `DialogTitle` for the left-aligned 20/26 semibold heading and `DialogText` for 14/20 supporting copy. The header spacing in `modal-parts` aligns the title with card headings beside the 44px close target. Custom dialog and picker headers reuse `ModalCloseButton`. Keep descriptions task-specific, persist field labels during entry, and place copy controls next to the values they copy.

## Actions and notices

Use `DialogActions` for a pinned footer. Place Cancel before the primary task action. Buttons use intrinsic widths on desktop. On phone sheets at least 540px tall they stack at full width in the same order. Short windows keep the compact row. A self-contained entry form can end at its submit button. Informational dialogs can close from the header.

`DialogButton` supplies the blue primary action, neutral secondary action and destructive treatment. Standard buttons share the app’s responsive minimum height and label size: 32px and 14/20 through 540px, then 38px and 16/20. Compact dialog buttons keep the 32px face. Use `OperationActions` for transaction steps shared between a dialog and the action widget. Callers own validation, eligibility and operation locks.

Use `DialogNotice` for a consequence or status that needs emphasis. The icon and semantic fill convey the tone. Supply a title for a longer notice. Use ordinary supporting text for prerequisites, field instructions and empty states. Describe essential privacy and recovery consequences once. Keep actionable errors with the field or operation.

Action-widget flows use `ActionNotice` and `ActionNoticeText`. A titled notice puts the icon beside the title and lets the body and actions use the full width below. Use a compact secondary `DialogButton` for an alternative or recovery action. Keep amount and recipient errors next to their fields.

## Dismissal and focus

Keep Close, Cancel, Escape and system back consistent with the active operation’s dismissal policy. A web dialog owns focus while open and returns it on dismissal. In a stack, the frontmost dialog handles Escape, including during its entrance. Web pickers using `PickerSheetFrame` accept Escape from their first visible frame. Ledger column filters use a compact utility dialog on native and an anchored menu on web. Both presentations share the options and selection handlers. [Dropdown interaction](DROPDOWN_ZINDEX_PATTERN.md)

Retain the last visible content and keyboard inset during the exit transition so the cleared form cannot flash. Clear sensitive operation state as soon as the flow requires. Honor reduced motion. Use the shared overlay token for the scrim.

## Task content

- **Wallet selection.** The header and the landing widget share `WalletPickerBody` and `WalletChoice`. Use the announced wallet image and discovery state. Closing the widget picker restores the selected action.
- **Export.** Before generation, offer Generate backup. Once a payload exists, make Download or Share primary and Copy secondary. Keep encoded data selectable and bounded. An empty export has no download action. Accounting export keeps date range, activity types, optional counterparty and matching count together. Disable export for invalid dates or an empty selection.
- **Send entry.** Use the shared title and close control on one row. Leave 24px below the CTA on desktop and 16px on phone sheets. Reserve the space below the amount panel for field feedback.
- **Transaction details.** Use the action as title. Keep wrapped explanations right-aligned with their first line on the label baseline and show the full text. Show date and time in the detail rows below the amounts. Render both swap legs with `LedgerSwapPair`, stacking them in narrow receipts. Preserve private amounts, fees, source and destination networks, delivery and approval status, and explorer privacy hints. A feed’s asset mark links to the original pool symbol and chain.
- **Claims and shared links.** Distinguish the estimated shielded amount from confirmed credit. Show the gas top-up once below the relayer fee. Use the anchored share dialog for verification, payment and claim links, with a scrollable result and reachable return action.

Verify focus return, keyboard and touch dismissal, scrolling with the keyboard open, reduced motion, and operation locks. See the [WAI modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) for keyboard and focus behavior.
