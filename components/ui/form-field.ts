import { CONTROL_HEIGHT } from './action-card-styles';

/** Shared editable-field surface. Append !border-danger for invalid fields, otherwise border-control-border. */
const FIELD_SURFACE_CLASS = 'rounded-control border bg-background-secondary focus:border-text-secondary';
export const ACTION_FIELD_CLASS = `${CONTROL_HEIGHT} ${FIELD_SURFACE_CLASS}`;
export const FORM_FIELD_CLASS = `min-h-[32px] min-[541px]:min-h-[48px] ${FIELD_SURFACE_CLASS}`;

/** Full-width modal search: readable input and placeholder at phone and desktop sizes. */
export const SEARCH_FIELD_CLASS = `${FIELD_SURFACE_CLASS} min-h-[32px] py-[3px] min-[541px]:min-h-[38px] min-[541px]:py-[6px] border-control-border px-[14px] font-pp-regular text-[16px] leading-[24px] text-text`;

/** Compact dropdown search retains menu density with a visible neutral boundary. */
export const COMPACT_SEARCH_FIELD_CLASS = `${FIELD_SURFACE_CLASS} min-h-[32px] min-[541px]:min-h-[36px] border-control-border px-[10px] py-[6px] min-[541px]:py-[8px] font-pp-sans text-[13px] leading-[18px] text-text`;
