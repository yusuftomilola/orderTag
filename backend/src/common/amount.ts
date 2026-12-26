/** Converts a decimal string to integer atomic units without floating point. */
export function toAtomic(value: string, decimals: number): bigint {
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error('Enter a valid amount');
  const fraction = match[2] ?? '';
  if (fraction.length > decimals) throw new Error(`Use at most ${decimals} decimal places`);
  return BigInt(match[1] + fraction.padEnd(decimals, '0'));
}

export function fromAtomic(value: string | bigint, decimals: number): string {
  const digits = BigInt(value)
    .toString()
    .padStart(decimals + 1, '0');
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, '').padEnd(2, '0');
  return `${whole}.${fraction}`;
}
