export const HEADER_CONTROL_HEIGHT = 'h-[32px]';
export const HEADER_CONTROL_FACE = `${HEADER_CONTROL_HEIGHT} header-touch-target flex-row items-center justify-center rounded-control navbar-control bg-menu-background`;

/** Shared by the page navigation and the V1/V2 header switch. */
export const NAV_SEGMENT_TRACK = 'navbar-control flex-row items-center gap-[4px] rounded-inner bg-menu-background dark:bg-background-secondary p-[4px]';
const SEGMENT_CONTENT = 'flex-row items-center justify-center rounded-control';
export const NAV_SEGMENT_FACE = `${HEADER_CONTROL_HEIGHT} ${SEGMENT_CONTENT}`;
export const COMPACT_NAV_TRACK = `${NAV_SEGMENT_TRACK} ${HEADER_CONTROL_HEIGHT}`;
export const COMPACT_NAV_FACE = `self-stretch ${SEGMENT_CONTENT}`;
export const NAV_SEGMENT_THUMB = 'rounded-control bg-selection-surface';
export const NAV_SEGMENT_INTERACTION = 'interaction-tab interaction-tab-flush menu-option-focus';
export const NAV_SEGMENT_LABEL = 'font-pp-sans-medium text-[14px]';
