import { DocumentError, documentLimits } from './contracts.ts';
// P1: QPDF accepts at most 127 UTF-8 bytes for AES-256. Never trim, truncate or normalize.
export function validPassword(value: unknown, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && !value.length) || /[\u0000\r\n\uD800-\uDFFF]/u.test(value) || new TextEncoder().encode(value).length > 127) throw new DocumentError('password-invalid');
  return value;
}
export function validateProtection(user: unknown, owner: unknown) {
  const u = validPassword(user), o = validPassword(owner);
  if (u === o) throw new DocumentError('password-invalid');
  return {user:u,owner:o};
}
export function generateOwnerPassword(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2,'0')).join('');
}
// P2 uses floor of the requested maximum, not a rounded display value. Decimal arithmetic
// is exact using BigInt, including fractional KiB/MiB and the 64 MiB ceiling.
export function targetBytes(value: string, unit: string): number {
  const raw = value.trim().replace(',', '.');
  if (!/^\d{0,10}(?:\.\d{1,12})?$/.test(raw) || !/\d/.test(raw) || (unit!=='KiB' && unit!=='MiB')) throw new DocumentError('invalid-target');
  const [whole,fraction='']=raw.split('.');
  const denominator=10n**BigInt(fraction.length);
  const numerator=BigInt(whole||'0')*denominator+BigInt(fraction||'0');
  const bytes=numerator*(unit==='KiB'?1024n:1048576n)/denominator;
  if(bytes<1n||bytes>BigInt(documentLimits.resultBytes))throw new DocumentError('invalid-target');
  return Number(bytes);
}
