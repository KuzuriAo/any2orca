<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { FilamentSlotInfo, SwapSheet } from "any2orca";
  import { swatchColor } from "../plateFilaments";

  let {
    sheet,
    filaments,
    fileName,
  }: {
    sheet: SwapSheet;
    filaments: readonly FilamentSlotInfo[];
    fileName?: string | null;
  } = $props();

  let colorBySlot = $derived(new Map(filaments.map((f) => [f.slot, f.color])));

  function portalToBody(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        node.remove();
      },
    };
  }
</script>

<div class="swap-sheet-page" data-testid="swap-sheet-page" use:portalToBody>
  {#if fileName}
    <p class="swap-sheet-file" data-testid="swap-sheet-file">{fileName}</p>
  {/if}
  <h1 class="swap-sheet-title">{sheet.title}</h1>
  <p class="swap-sheet-legend">The number after a filament's name is its number in Snapmaker Orca.</p>

  {#each sheet.sections as section, sectionIdx (sectionIdx)}
    <section class="swap-sheet-section">
      <h2 class="swap-sheet-section-title">{section.title}</h2>
      <ul class="swap-sheet-steps">
        {#each section.steps as step, stepIdx (stepIdx)}
          <li class="swap-sheet-step" class:has-todo={step.todo}>
            {#if step.todo}
              <span class="swap-sheet-box" data-testid="swap-sheet-box" aria-hidden="true"></span>
            {/if}
            <span class="swap-sheet-step-text">{step.text}</span>
            {#if step.filaments.length > 0}
              <span class="swap-sheet-swatches">
                {#each step.filaments as slot, slotIdx (slotIdx)}
                  <span
                    class="swap-sheet-swatch"
                    data-testid="swap-sheet-swatch"
                    data-slot={slot}
                    style="background-color: {swatchColor(colorBySlot.get(slot))};"
                    aria-hidden="true"
                  ></span>
                {/each}
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .swap-sheet-page {
    display: none;
  }

  @media print {
    :global(html.printing-swap-sheet),
    :global(html.printing-swap-sheet body) {
      background: white !important;
      color: black !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    :global(html.printing-swap-sheet body > :not([data-testid="swap-sheet-page"])) {
      display: none !important;
    }

    :global(html.printing-swap-sheet [data-testid="swap-sheet-page"]) {
      display: block !important;
      background: white !important;
      color: black !important;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11pt;
      line-height: 1.45;
      padding: 0.4in;
      max-width: 100%;
      box-sizing: border-box;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .swap-sheet-file {
      margin: 0 0 0.2rem;
      font-size: 9.5pt;
      color: black;
      word-break: break-word;
    }

    .swap-sheet-title {
      margin: 0 0 0.35rem;
      font-size: 16pt;
      font-weight: 700;
      color: black;
      line-height: 1.25;
    }

    .swap-sheet-legend {
      margin: 0 0 0.9rem;
      font-size: 9.5pt;
      color: black;
    }

    .swap-sheet-section {
      break-inside: avoid;
      page-break-inside: avoid;
      margin: 0 0 0.9rem;
      padding-top: 0.45rem;
      border-top: 1px solid black;
    }

    .swap-sheet-section-title {
      margin: 0 0 0.4rem;
      font-size: 12pt;
      font-weight: 700;
      color: black;
    }

    .swap-sheet-steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .swap-sheet-step {
      display: flex;
      align-items: flex-start;
      gap: 0.45rem;
      color: black;
    }

    .swap-sheet-box {
      display: inline-block;
      width: 11pt;
      height: 11pt;
      margin-top: 0.12rem;
      border: 1.25pt solid black;
      border-radius: 1.5pt;
      background: white;
      flex-shrink: 0;
      box-sizing: border-box;
    }

    .swap-sheet-step-text {
      flex: 1;
      min-width: 0;
      color: black;
      overflow-wrap: anywhere;
    }

    .swap-sheet-swatches {
      display: inline-flex;
      align-items: center;
      gap: 3pt;
      margin-top: 0.15rem;
      flex-shrink: 0;
    }

    .swap-sheet-swatch {
      display: inline-block;
      width: 11pt;
      height: 11pt;
      border-radius: 2pt;
      border: 1pt solid black;
      box-sizing: border-box;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
  }
</style>
