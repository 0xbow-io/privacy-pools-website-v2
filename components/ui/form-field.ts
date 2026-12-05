import { CONTROL_HEIGHT } from './action-card-styles';

/** Shared editable-field surface. Append !border-danger for invalid fields, otherwise border-control-border. */
const FIELD_SURFACE_CLASS = 'rounded-control border bg-background-secondary focus:border-text-secondary';
export const ACTION_FIELD_CLASS = `${CONTROL_HEIGHT} ${FIELD_SURFACE_CLASS}`;
export const FORM_FIELD_CLASS = `min-h-[32px] min-[541px]:min-h-[48px] ${FIELD_SURFACE_CLASS}`;

const SEARCH_FIELD_BASE = `${FIELD_SURFACE_CLASS} border-control-border font-pp-regular text-[16px] leading-[24px] text-text`;

/** Match the height of the adjacent Networks trigger. */
export const PICKER_SEARCH_FIELD_CLASS = `${SEARCH_FIELD_BASE} ${CONTROL_HEIGHT} py-0 px-[14px]`;
export const SEARCH_FIELD_CLASS = `${SEARCH_FIELD_BASE} min-h-[32px] py-[3px] min-[541px]:min-h-[38px] min-[541px]:py-[6px] px-[14px]`;

/** Compact dropdown search retains menu density with a visible neutral boundary. */
export const COMPACT_SEARCH_FIELD_CLASS = `${SEARCH_FIELD_BASE} min-h-[32px] min-[541px]:min-h-[36px] px-[10px] py-0`;
