/** Shared input/output card rhythm; surfaces may differ, typography and spacing do not. */
// The hub input and an inline provider output can be separated by a portal.
export const OPERATION_PANEL_GAP = 'gap-[12px]';
export const ACTION_CARD_LABEL_TYPE = 'font-pp-sans-medium text-[14px] leading-[20px]';
export const ACTION_CARD_LABEL = `${ACTION_CARD_LABEL_TYPE} shrink text-text-secondary`;
export const ACTION_CARD_HEADER = '-mb-[4px] min-h-[28px] flex-row justify-between gap-[8px]';
export function actionCardSpacing(compact: boolean): string {
  return compact ? 'gap-[8px] px-[16px] py-[12px]' : 'gap-[10px] px-[16px] py-[14px]';
}
export function actionAmountFontSize(compact: boolean): number {
  return compact ? 30 : 32;
}

export const CONTROL_HEIGHT = 'h-[34px]';
/** Standard one-line buttons can grow when their labels wrap. */
export const BUTTON_HEIGHT = 'min-h-[34px] py-[4px]';
export const BUTTON_LABEL = 'font-pp-sans-semi-bold text-[14px] leading-[20px] min-[541px]:text-[16px]';
export const NEUTRAL_CONTROL_SURFACE = `menu-option-focus flex-row items-center rounded-control border border-border bg-background-secondary dark:bg-control-surface interaction-control active:bg-control-pressed`;
export const NEUTRAL_CONTROL_FACE = `${BUTTON_HEIGHT} px-[12px] ${NEUTRAL_CONTROL_SURFACE}`;
export const STANDARD_BUTTON_FACE = `${BUTTON_HEIGHT} px-[16px]`;
export const COMPACT_BUTTON_FACE = `${BUTTON_HEIGHT} px-[14px]`;
export const COMPACT_INK_BUTTON = `interaction-ink items-center justify-center rounded-control bg-button-primary ${COMPACT_BUTTON_FACE}`;

/** Action widget sizing. Modal reviews and results use DialogButton through OperationActions. */
export function actionButtonClass(disabled = false, compact = false): string {
  return `items-center justify-center rounded-control ${compact ? COMPACT_BUTTON_FACE : STANDARD_BUTTON_FACE} ${buttonSurface('primary', disabled)}`;
}
export function actionButtonTextClass(disabled = false): string {
  return `${BUTTON_LABEL} ${buttonInk('primary', disabled)}`;
}

export function buttonSurface(tone: 'primary' | 'secondary' | 'ink' | 'danger', disabled: boolean, inset = false) {
  if (disabled) return tone === 'secondary' || tone === 'danger' ? 'border border-transparent bg-button-disabled' : 'bg-button-disabled';
  if (tone === 'primary') return 'interaction-action border border-transparent bg-button-action active:bg-button-action-pressed';
  if (tone === 'ink') return 'interaction-ink bg-button-primary';
  if (tone === 'danger') return 'interaction-feedback border border-danger bg-danger-bg active:bg-notice-danger-bg';
  return `interaction-control border border-border ${inset ? 'bg-background-secondary' : 'bg-control-surface'}`;
}

export function buttonInk(tone: 'primary' | 'secondary' | 'ink' | 'danger', disabled: boolean) {
  if (disabled) return 'text-button-disabled-text';
  if (tone === 'primary') return 'text-button-action-text';
  if (tone === 'ink') return 'text-button-primary-text';
  return tone === 'danger' ? 'text-danger' : 'text-text';
}
