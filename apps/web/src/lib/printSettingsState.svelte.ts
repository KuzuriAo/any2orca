// SPDX-License-Identifier: AGPL-3.0-or-later

import { BooleanSetting, getStorage } from "./storage.svelte";

export const STORAGE_KEY = "any2orca_print_settings_file";

export type PrintSettingsMode = "file" | "changed";

export class PrintSettingsState extends BooleanSetting {
  constructor(storage: Storage | null = getStorage("session")) {
    super(STORAGE_KEY, false, storage);
  }

  get mode(): PrintSettingsMode {
    return this.enabled ? "file" : "changed";
  }
}

export const printSettingsStore = new PrintSettingsState();
