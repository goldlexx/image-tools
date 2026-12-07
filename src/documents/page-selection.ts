import { DocumentError, documentLimits } from './contracts.ts';
export const invalidRange = (): never => { throw new DocumentError('invalid-range'); };
// One-based, inclusive, in the order entered. Repeated pages are rejected, not silently deduplicated.
export function parseRanges(value: string, count: number): number[][] {
  if (typeof value !== 'string' || value.length > 800 || !Number.isInteger(count) || count < 1 || count > documentLimits.pages) return invalidRange();
  const normalized = value.trim();
  if (!normalized || !/^\d+\s*(?:[-–]\s*\d+\s*)?(?:,\s*\d+\s*(?:[-–]\s*\d+\s*)?)*$/.test(normalized)) return invalidRange();
  const seen = new Set<number>();
  return normalized.split(',').map(part => {
    const [first, last = first] = part.split(/[-–]/).map(Number);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > count) return invalidRange();
    const group: number[] = [];
    for (let i = first; i <= last; i++) { if (seen.has(i)) return invalidRange(); seen.add(i); group.push(i); }
    return group;
  });
}
export function splitGroups(mode: 'extract' | 'pages' | 'ranges', value: string, count: number): number[][] {
  if (!['extract', 'pages', 'ranges'].includes(mode) || typeof value!=='string' || !Number.isInteger(count) || count<1 || count>documentLimits.pages) return invalidRange();
  const groups = mode === 'pages' && !value.trim() ? [Array.from({ length: count }, (_, i) => i + 1)] : parseRanges(value, count);
  return mode === 'extract' ? [groups.flat()] : mode === 'pages' ? groups.flat().map(n => [n]) : groups;
}
export function selectedPages(pages: readonly number[], count: number): number[] {
  if (!Array.isArray(pages) || !pages.length || pages.length > count || pages.some(n => !Number.isInteger(n) || n < 1 || n > count) || new Set(pages).size !== pages.length) return invalidRange();
  return [...pages];
}
