import { LedgerColumnFilter, type FilterColumn } from './ledger-column-filter';

export function NetworkFilter<Key extends string | number>({ networks, selected, onChange, open, onOpen, width }: {
  networks: ReadonlyMap<Key, string>;
  selected: readonly Key[];
  onChange: (next: Key[]) => void;
  open: boolean;
  onOpen: (label: string | null) => void;
  width: number;
}) {
  const keyByName = new Map([...networks].map(([key, name]) => [name, key]));
  const all = 'All networks';
  const column: FilterColumn = {
    label: 'Networks', active: selected.length > 0,
    groups: [{
      label: 'Networks', value: '', options: [all, ...networks.values()],
      selected: selected.length ? selected.map(key => networks.get(key) ?? String(key)) : [all],
      onChange: name => {
        const key = keyByName.get(name);
        if (key === undefined) return onChange([]);
        const next = selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key];
        onChange(next.length === networks.size ? [] : next);
      },
    }],
  };
  return <LedgerColumnFilter column={column} open={open} onOpen={onOpen}
    toolbar alignEnd alignLabelEnd width={width} />;
}
