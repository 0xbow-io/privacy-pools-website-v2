/** Expose exact share units for local development smoke tests only. */
export function preparedAmountData(amount: string) {
  return typeof __DEV__ !== 'undefined' && __DEV__ ? { dataSet: { preparedAmount: amount } } : {};
}
