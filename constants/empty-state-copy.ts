/** Settled data only. Pending reads use Skeleton; failures explain the error. */
export const EMPTY_STATE_COPY = {
  transactions: 'No transactions yet.',
  filteredTransactions: 'No transactions match your filters.',
  notifications: 'No transaction updates yet.',
  assets: 'No private assets yet.',
  paymentRequests: 'No payment requests saved on this device yet.',
  filteredPaymentRequests: 'No payment requests match your filters.',
  filteredTeamMembers: 'No team members match your filters.',
  payrollRuns: 'No payroll runs yet.',
} as const;
