/**
 * A table worked out an entry at a time, the first time each is read, and
 * kept — not all at once when the code arrives (2026-12-30): every garment's
 * shapes worked out on arrival held a phone still for a moment on every page,
 * the visualizer closed. Its keys are all there from the start, in order, for
 * `Object.keys` and `in`; reading an entry works out that one alone.
 */
export function lazyRecord<K extends string, V>(keys: readonly K[], make: (key: K) => V): Record<K, V> {
  const out = {} as Record<K, V>;
  for (const key of keys)
    Object.defineProperty(out, key, {
      enumerable: true,
      configurable: true,
      get() {
        const value = make(key);
        Object.defineProperty(out, key, { value, enumerable: true, configurable: true, writable: false });
        return value;
      },
    });
  return out;
}
