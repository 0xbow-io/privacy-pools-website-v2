# Dropdown stacking and interaction

Use `LedgerColumnFilter` in `components/ui/ledger-column-filter.tsx` for ledger filters. It renders an anchored menu on web and a compact utility dialog on native. Use `MenuSurface` and `MenuOption` for other anchored choices. [Design system](design-system.md) · [Utility modals](modal-design-system.md)

## Placement

The menu needs a visible path through its ancestors and a host above competing siblings. Use `<Card overflowVisible>` for a card that hosts an anchored menu. Keep intermediate containers unclipped and elevate the active host when needed. Raising a child’s z-index cannot escape a clipping ancestor. Keep the trigger above its own click-away surface so a second activation closes the menu.

Measure space on both sides of the trigger. Flip the menu when it fits better above, clamp it to the viewport and scroll the option list within the available height. Account for fixed navigation. For a raw DOM portal, use the shared menu surface class and web shadow while retaining the existing positioning and focus refs.

## Selection and focus

Label the trigger, expose its expanded state and associate it with the panel. Use radio semantics for single-choice groups and checkboxes for multiple selections. Single choices commit and close. Multiple choices can stay open.

On web, `useFilterPopoverFocus` moves focus into the opened filter. Escape and selection restore focus to the trigger. Tab can leave the nonmodal menu. Keep the click-away layer outside the tab order and accessibility tree. Test openings near the viewport edges and from adjacent stacked cards.
