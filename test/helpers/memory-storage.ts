/**
 * In-memory `localStorage` for tests that exercise browser-local device
 * records under `node --test`, which has no storage of its own.
 */
export function installMemoryStorage(): Storage {
  const store = new Map<string, string>();

  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number): string | null {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
  };

  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  return storage;
}
