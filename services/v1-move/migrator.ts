// Where the V1Migrator contract is, which moves a v1 deposit here in one transaction.
//
// It was deployed through the standard CREATE2 factory, with a fixed salt. The address is
// a hash of that factory, the salt, the creation code and the two constructor
// arguments, so nothing else can ever sit there: finding any code at the address
// is enough, whoever deployed it, and comparing the code would add nothing. The
// contract cannot destroy itself, so once it is there it stays.
//
// Pure, so the tests can assert on it.
import {
  concat, encodeAbiParameters, formatEther, getContractAddress, zeroHash, type Address, type Hex,
} from 'viem';
import { V1_ONE_STEP_ENTRYPOINT } from '@/config/v1-move';

/** The deterministic deployment proxy: its input is the salt, then the creation code. */
export const CREATE2_FACTORY: Address = '0x4e59b44847b379578588920cA78FbF26c0B4956C';
export const V1_MIGRATOR_SALT: Hex = zeroHash;

/** `deployed` is what the chain said. An unread chain is null, never false. */
export type V1MigratorState = { address: Address; deployed: boolean };

/** Where the contract for this vault is, and the call to the factory that puts it there. */
export function migratorDeployment(vault: Address, creationCode: Hex): { address: Address; data: Hex } {
  const bytecode = concat([
    creationCode, encodeAbiParameters([{ type: 'address' }, { type: 'address' }], [V1_ONE_STEP_ENTRYPOINT, vault]),
  ]);
  return {
    address: getContractAddress({ opcode: 'CREATE2', from: CREATE2_FACTORY, salt: V1_MIGRATOR_SALT, bytecode }),
    data: concat([V1_MIGRATOR_SALT, bytecode]),
  };
}

/** Rounded up to five decimals, so the figure is always enough. */
export function ethAtLeast(wei: bigint): string {
  const step = 10n ** 13n;
  return formatEther(((wei + step - 1n) / step) * step);
}
