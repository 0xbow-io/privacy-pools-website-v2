import { PayrollAmount, payrollAmount } from './payroll-amount';
import { BlockchainFilter } from '@/components/pools/blockchain-filter';
import { SHEET_MAX_WIDTH } from '@/components/ui/dialog-actions';
import { useAllChainsPriceMap } from '@/hooks/use-all-chains-price-map';
import { usePayrollDisplayCurrency } from './use-display-currency';
import { getSupportedChains } from '@/config/chains';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { SearchField } from '@/components/ui/form-controls';
import React, { useMemo, useState } from 'react';
import { View, Text, Alert, useWindowDimensions } from 'react-native';

import { usePayroll } from '@/hooks/use-payroll';
import {
  deleteEmployee, exportEmployees, importData, networkChainId, supportedNetworks, type Employee,
} from '@/services/payroll-store';
import { PCard, PBadge, PButton, PChip, PIconButton, CardEmptyState, shortAddr, fmtToken } from '@/components/payroll/ui';
import { EmployeeFormModal } from '@/components/payroll/employee-form-modal';
import { downloadText, pickTextFile } from '@/components/payroll/io';

export function PayrollEmployees() {
  const { employees } = usePayroll();
  const prices = useAllChainsPriceMap();
  const { formatFull } = usePayrollDisplayCurrency();
  const [q, setQ] = useState('');
  const [network, setNetwork] = useState<string>('All');
  const phone = useWindowDimensions().width <= SHEET_MAX_WIDTH;
  const [filterOpen, setFilterOpen] = useState(false);
  const chains = getSupportedChains().filter(chain => chain.chainType === 'evm');
  const selectedChain = chains.find(chain => chain.displayName === network);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return employees.filter((e) => {
      if (network !== 'All' && e.network !== network) return false;
      if (!needle) return true;
      return [e.name, e.role, e.walletAddress].some((f) => f.toLowerCase().includes(needle));
    });
  }, [employees, q, network]);

  const openAdd = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (e: Employee) => { setEditing(e); setFormOpen(true); };

  const remove = (e: Employee) => {
    const doIt = () => deleteEmployee(e.id);
    if (typeof window !== 'undefined' && window.confirm) { if (window.confirm(`Remove ${e.name}?`)) doIt(); }
    else Alert.alert('Remove team member', `Remove ${e.name}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: doIt }]);
  };

  const onImport = async () => {
    const text = await pickTextFile();
    if (!text) return;
    try {
      const r = importData(text, 'merge');
      Alert.alert('Imported', `${r.employees} employee record(s) merged.`);
    } catch {
      Alert.alert('Import failed', 'That file isn’t a valid payroll export.');
    }
  };

  return (
    <View className="gap-[16px]">
      <View className="flex-row flex-wrap items-center justify-between gap-[10px]">
        <SearchField value={q} onChangeText={setQ} placeholder="Search name, role or address" accessibilityLabel="Search team" className="min-w-[200px] grow" />
        <View className="max-w-full flex-row flex-wrap gap-[8px]">
          <PButton label="Add" icon="user-plus" onPress={openAdd} />
          <PButton label="Export" icon="download" variant="outline"
            onPress={() => downloadText(`payroll-employees-${new Date().toISOString().slice(0, 10)}.json`, exportEmployees())} />
          <PButton label="Import" icon="cloud-upload" variant="outline" onPress={onImport} />
        </View>
      </View>

      {phone ? <View className="z-[10] items-start">
        <BlockchainFilter open={filterOpen} onToggle={() => setFilterOpen(!filterOpen)} onClose={() => setFilterOpen(false)} closeOnSelect
          options={chains.map(chain => ({ id: chain.id, label: chain.displayName, chainType: chain.chainType }))}
          selected={new Set(selectedChain ? [selectedChain.id] : [])}
          onChange={next => setNetwork(chains.find(chain => next.has(chain.id) && chain.id !== selectedChain?.id)?.displayName ?? 'All')} />
      </View> : <View className="flex-row flex-wrap gap-[8px]">
        {['All', ...supportedNetworks()].map((n) => (
          <PChip key={n} label={n} selected={n === network} onPress={() => setNetwork(n)} />
        ))}
      </View>}

      {filtered.length === 0 ? (
        <PCard>
          <CardEmptyState
            description={employees.length === 0 ? 'No team members yet. Add your first one.' : EMPTY_STATE_COPY.filteredTeamMembers}
          >
            {employees.length === 0 ? <PButton label="Add team member" icon="user-plus" onPress={openAdd} /> : null}
          </CardEmptyState>
        </PCard>
      ) : (
        <View className="gap-[10px]">
          {filtered.map((e) => {
            const chainId = networkChainId(e.network);
            const amount = payrollAmount(e.salary, e.currency, chainId, prices);
            return (
              <PCard key={e.id} className="flex-row items-start gap-[12px] min-[720px]:items-center">
                <View className="min-w-0 flex-1 gap-[3px]">
                  <View className="flex-row flex-wrap items-center gap-x-[8px] gap-y-[4px]">
                    <Text className="max-w-full font-pp-sans-semi-bold text-[14px] text-text">{e.name}</Text>
                    <PBadge label={e.status} variant={e.status === 'active' ? 'success' : e.status === 'onboarding' ? 'warning' : 'default'} className="self-center" />
                  </View>
                  <Text className="font-pp-sans text-[12px] text-text-secondary" numberOfLines={1}>{e.role}</Text>
                  <Text className="font-pp-sans text-[12px] text-text-secondary">{shortAddr(e.walletAddress)}</Text>
                </View>
                <View className={phone ? 'max-w-[62%] items-end gap-[8px]' : 'max-w-[50%] flex-row items-center gap-[20px]'}>
                  <View className="min-w-0 shrink" accessible accessibilityLabel={`${fmtToken(e.salary, e.currency)} per month on ${e.network}, ${amount.usd === null ? 'Fiat value unavailable' : formatFull(amount.usd)}`}>
                    <PayrollAmount amount={amount} formatFull={formatFull} monthly />
                    {chainId === undefined && <Text className="font-pp-sans text-[12px] text-text-secondary">{e.network}</Text>}
                  </View>
                  <View className="flex-row gap-[10px]">
                    <PIconButton name="edit" tone="foreground" accessibilityLabel="Edit team member" onPress={() => openEdit(e)} />
                    <PIconButton name="trash" tone="danger" accessibilityLabel="Remove team member" onPress={() => remove(e)} />
                  </View>
                </View>
              </PCard>
            );
          })}
        </View>
      )}

      <EmployeeFormModal visible={formOpen} employee={editing} onClose={() => setFormOpen(false)} />
    </View>
  );
}
