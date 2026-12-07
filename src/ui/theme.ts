// Shared preference only; no document content is persisted.
const storageKey = 'image-tools-theme';
export function readInitialTheme(): boolean {
  let value: string | null = null;
  try { value = localStorage.getItem(storageKey); } catch { /* Storage is optional. */ }
  return value ? value === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}
export function applyThemePreference(dark: boolean) { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }
export function saveThemePreference(dark: boolean) {
  try { localStorage.setItem(storageKey, dark ? 'dark' : 'light'); } catch { /* Theme still applies. */ }
}
