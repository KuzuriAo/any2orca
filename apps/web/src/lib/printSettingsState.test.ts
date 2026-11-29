// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from "node:test";
import assert from "node:assert/strict";

// Polyfill $state rune for Node tsx environment before importing .svelte.ts
(globalThis as any).$state = <T>(v: T): T => v;

const { PrintSettingsState, STORAGE_KEY } = await import("./printSettingsState.svelte");

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

describe("PrintSettingsState", () => {
  it("defaults to off ('changed') on a fresh session", () => {
    const store = new PrintSettingsState(new MemoryStorage());
    assert.equal(store.enabled, false);
    assert.equal(store.mode, "changed");
  });

  it("remembers 'file' mode in session storage and restores it", () => {
    const storage = new MemoryStorage();
    const first = new PrintSettingsState(storage);
    first.setEnabled(true);
    assert.equal(first.mode, "file");
    assert.equal(storage.getItem(STORAGE_KEY), "true");

    const restored = new PrintSettingsState(storage);
    assert.equal(restored.enabled, true);
    assert.equal(restored.mode, "file");
  });

  it("ignores corrupted storage values and falls back to off ('changed')", () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, "invalid-value");
    const store = new PrintSettingsState(storage);
    assert.equal(store.enabled, false);
    assert.equal(store.mode, "changed");
  });
});
