import { PayrollShell } from '@/components/payroll/payroll-shell';
import { usePayroll } from '@/hooks/use-payroll';
import { PayrollHistory, PayrollHistoryActions } from '@/components/payroll/history';

export default function PayrollHistoryScreen() {
  const { runs } = usePayroll();
  return (
    <PayrollShell active="history" title="Payroll history" subtitle="Past runs and treasury movements." actions={<PayrollHistoryActions runs={runs} />}>
      <PayrollHistory runs={runs} />
    </PayrollShell>
  );
}
