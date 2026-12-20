// Small settings kept on this device only (localStorage). Every read and write tolerates a blocked storage.
export function loadPref(key: string, fallback = ""): string {
  try { return localStorage.getItem(`prithvi.pref.${key}`) ?? fallback; } catch { return fallback; }
}

export function savePref(key: string, value: string): void {
  try { localStorage.setItem(`prithvi.pref.${key}`, value); } catch { /* private window: the setting lasts for this visit */ }
}

export type Theme = "dark" | "light";
export const TEXT_SIZES = [1, 1.15, 1.3];

/** Put the theme and text size on the page. The style sheet does the rest. */
export function applyDisplay(theme: Theme, sizeStep: number): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty("--ui-zoom", String(TEXT_SIZES[sizeStep] ?? 1));
}
