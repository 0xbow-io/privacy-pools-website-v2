# Dropdown stacking and interaction

Use the shared filter components in `components/pools/my-pools-card-layout.tsx` for My Pools column menus. Their spacing, colours, corner radii and selection behavior are defined in [the design system](design-system.md). Other menus should follow the same surface and interaction rules.

## Stacking ownership

The open menu's host must paint above competing sibling content. Elevate the containing card only while a menu is open; a permanently elevated card can hide an upward-opening menu from the following card. Preserve overflow visibility along the menu's ancestor path. An ancestor with clipping cannot be repaired by increasing the child's z-index.

Inspect the actual stacking contexts before adding z-index. Not every ancestor needs an elevated value, and ordinary borders and dividers do not inherently require negative z-index. Existing negative-layer decorative borders solve specific local paint ordering; do not generalize them to every surface.

The shared column filter currently uses a menu/trigger layer of `99999` and a click-away layer of `9998`. The trigger stays above its own backdrop so clicking it again closes the menu. Menus and their hosting column get the active layer; sibling cards return to their normal layer when closed. Keep native elevation and web stacking aligned with the existing shared implementation.

## Surface and placement

Use `MenuSurface` from `components/ui/menu-controls.tsx`; it owns the 12px radius, control border, theme surface and shared shadow. Portaled raw DOM menus use `MENU_SURFACE_CLASS` with `border-solid` and `DROPDOWN_SHADOW_WEB` so they retain their Floating UI refs and focus behavior. The opaque shell supplies the background; rows need fills only for hover, press or selection. Use `rounded-control` on rows and search inputs. Avoid local shadow values, colour literals and duplicated menu shells.

Measure available space using the shared placement logic. Check upward and downward openings, scrolling, narrow screens and neighboring cards. Do not add paint containment or overflow clipping to a menu host as a performance shortcut.

## Keyboard and dismissal

`useFilterPopoverFocus` handles the nonmodal column-filter focus lifecycle. Label the trigger, expose `aria-expanded` and connect it to the panel with `aria-controls`. Give single-choice groups radio semantics and explicit checked state; arrow keys and Home/End move and select within the group. Multi-choice groups use checkboxes.

Focus the selected option or search field on open. Escape and selection return focus to the trigger. Tab leaves a nonmodal menu and closes it without trapping focus. Backdrops are not focusable or announced as buttons. Keep visible keyboard focus in both themes.

Reference implementations: `MyPoolsColumnFilter` in `components/pools/my-pools-card-layout.tsx`, row-action menus in `components/pools/my-privacy-pools.tsx`, and `components/portfolio/all-positions.tsx`.
