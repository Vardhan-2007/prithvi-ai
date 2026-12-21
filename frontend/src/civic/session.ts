// The sign-in token lives in this tab only (sessionStorage): closing the tab signs the officer out.
const KEY = "prithvi.desk.token.v1";
export const getToken = (): string | null => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const setToken = (t: string | null) => { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* unavailable */ } };
