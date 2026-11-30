<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { printSettingsStore } from "../printSettingsState.svelte";
  import HelpTip from "./HelpTip.svelte";
  import { PRINT_SETTINGS_BATCH_HELP, PRINT_SETTINGS_HELP } from "../optionHelp";
  import SettingSwitch from "./SettingSwitch.svelte";

  let {
    compact = true,
    batch = false,
  }: {
    compact?: boolean;
    batch?: boolean;
  } = $props();
</script>

<SettingSwitch
  id="print-settings-toggle"
  testId="print-settings-toggle"
  label="Keep this file's print settings"
  checked={printSettingsStore.enabled}
  {compact}
  onchange={(next) => printSettingsStore.setEnabled(next)}
>
  {#snippet icon()}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <line x1="4" y1="21" x2="4" y2="14"></line>
      <line x1="4" y1="10" x2="4" y2="3"></line>
      <line x1="12" y1="21" x2="12" y2="12"></line>
      <line x1="12" y1="8" x2="12" y2="3"></line>
      <line x1="20" y1="21" x2="20" y2="16"></line>
      <line x1="20" y1="12" x2="20" y2="3"></line>
      <line x1="1" y1="14" x2="7" y2="14"></line>
      <line x1="9" y1="8" x2="15" y2="8"></line>
      <line x1="17" y1="16" x2="23" y2="16"></line>
    </svg>
  {/snippet}
  {#snippet help()}
    <HelpTip
      id="print-settings"
      title="Keep this file's print settings"
      testId="helptip-btn-print-settings"
    >
      <p>{batch ? PRINT_SETTINGS_BATCH_HELP : PRINT_SETTINGS_HELP}</p>
    </HelpTip>
  {/snippet}
</SettingSwitch>
