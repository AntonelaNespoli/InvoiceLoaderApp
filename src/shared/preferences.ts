// Browsers can deny access to Web Storage before IndexedDB is even opened.
export function preference(key: string, value?: string) {
  try {
    const storage = key === 'space' ? sessionStorage : localStorage;
    if (value !== undefined) storage.setItem('finora.' + key, value);
    return storage.getItem('finora.' + key);
  } catch {
    return null;
  }
}
