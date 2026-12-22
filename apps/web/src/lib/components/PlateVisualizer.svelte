<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script module lang="ts">
  let nextHelpId = 0;
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { colorListText, planFilamentSwaps, swapSheetText, type Inspection, type PlateFilaments, type Shifts, type SwapPlan } from 'any2orca';
  import { copyTextToClipboard } from '../clipboard';
  import HelpTip from './HelpTip.svelte';
  import SwapSheetPrint from './SwapSheetPrint.svelte';
  import { computePlateGridOffsets, resolveSourceVendor } from '../plateGrid';
  import {
    buildPlateColorList,
    buildPlateSwapSheet,
    formatSwapPlanHiddenMarks,
    formatSwapPlanNoWay,
    formatSwapPlanSteps,
    plateFilamentSummary,
    swatchColor,
    U1_TOOLHEADS,
  } from '../plateFilaments';

  let {
    inspection,
    response,
    fileName = null,
    onSelectFilamentSlot,
  }: {
    inspection: Inspection;
    response: { shifts?: Shifts; plateOrigins?: Record<number, [number, number]>; plateFilaments?: PlateFilaments[]; swapPlans?: SwapPlan[] } | null;
    fileName?: string | null;
    onSelectFilamentSlot?: (slot: number) => void;
  } = $props();

  let selectedPlate = $state(1);

  let platesList = $derived.by(() => {
    if (inspection.plates && inspection.plates.length > 0) {
      return [...inspection.plates].sort((a, b) => a - b);
    }
    const plates = new Set<number>();
    (inspection.objects || []).forEach((obj) => {
      plates.add(obj.plate ?? 1);
    });
    return plates.size > 0 ? Array.from(plates).sort((a, b) => a - b) : [1];
  });

  let usedPlatesSet = $derived.by(() => new Set(platesList));

  let tabPlates = $derived.by(() => {
    const count =
      typeof inspection.plateCount === 'number' &&
      Number.isInteger(inspection.plateCount) &&
      inspection.plateCount >= 1
        ? Math.max(inspection.plateCount, ...platesList)
        : 0;
    if (count > 0) {
      return Array.from({ length: count }, (_, i) => i + 1);
    }
    return platesList;
  });

  /** The filaments the selected plate uses: the converted file's reading once there is one, the source's before. */
  let plateUse = $derived.by(() => {
    const plates = response?.plateFilaments ?? inspection.plateFilaments ?? [];
    return plates.find((p) => p.plate === selectedPlate) ?? null;
  });
  let plateUseSummary = $derived(plateUse ? plateFilamentSummary(plateUse, U1_TOOLHEADS) : null);
  let plateSwapPlan = $derived.by((): SwapPlan | null => {
    if (response?.swapPlans) {
      return response.swapPlans.find((p) => p.plate === selectedPlate) ?? null;
    }
    return plateUse ? planFilamentSwaps(plateUse, U1_TOOLHEADS, inspection.layerHeight ?? undefined) : null;
  });
  let swapPlanNoWay = $derived(plateSwapPlan ? formatSwapPlanNoWay(plateSwapPlan, plateUse?.hiddenMarks) : null);
  let swapPlanHiddenLines = $derived(
    plateSwapPlan && !swapPlanNoWay ? formatSwapPlanHiddenMarks(plateSwapPlan, plateUse?.hiddenMarks) : [],
  );
  let plateSwapSheet = $derived(
    buildPlateSwapSheet(plateSwapPlan, plateUse, inspection.filaments),
  );
  let plateSwapSheetText = $derived(plateSwapSheet ? swapSheetText(plateSwapSheet) : null);

  // Always read the color list from the opened source file, before and after conversion.
  let sourcePlateUse = $derived(
    (inspection.plateFilaments ?? []).find((p) => p.plate === selectedPlate) ?? null,
  );
  let plateColorList = $derived(buildPlateColorList(sourcePlateUse, inspection.filaments));
  let plateColorListText = $derived(plateColorList ? colorListText(plateColorList) : null);

  const colorListHelpId = `color-list-${++nextHelpId}`;

  interface CopyState {
    readonly status: "copied" | "failed" | null;
    copy: (text: string | null) => Promise<void>;
    reset: () => void;
  }

  function createCopyState(): CopyState {
    let status = $state<"copied" | "failed" | null>(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      get status() {
        return status;
      },
      async copy(text: string | null) {
        if (!text) return;
        status = (await copyTextToClipboard(text)) ? "copied" : "failed";
        clearTimeout(timer);
        if (status === "copied") {
          timer = setTimeout(() => {
            status = null;
          }, 4000);
        }
      },
      reset() {
        status = null;
        clearTimeout(timer);
      },
    };
  }

  const swapCopy = createCopyState();
  const colorListCopy = createCopyState();
  let printingSheet = $state(false);

  function stopPrintingSheet() {
    printingSheet = false;
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("printing-swap-sheet");
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("afterprint", stopPrintingSheet);
    }
  }

  async function printSwapSteps() {
    if (!plateSwapSheet || typeof window === "undefined" || typeof document === "undefined") return;
    printingSheet = true;
    document.documentElement.classList.add("printing-swap-sheet");
    window.addEventListener("afterprint", stopPrintingSheet, { once: true });
    await tick();
    window.print();
  }

  // Clear copy status and any active print sheet when switching plates or loading another file.
  $effect(() => {
    void inspection;
    void selectedPlate;
    swapCopy.reset();
    colorListCopy.reset();
    stopPrintingSheet();
    return () => {
      swapCopy.reset();
      colorListCopy.reset();
      stopPrintingSheet();
    };
  });

  function isPlateEmpty(plateNum: number): boolean {
    if (inspection.objects && inspection.objects.length > 0) {
      return !inspection.objects.some((obj) => (obj.plate ?? 1) === plateNum);
    }
    return !usedPlatesSet.has(plateNum);
  }

  $effect(() => {
    if (!tabPlates.includes(selectedPlate)) {
      selectedPlate = tabPlates[0] ?? 1;
    }
  });

  let currentObjects = $derived.by(() => {
    return (inspection.objects || []).filter((obj) => (obj.plate ?? 1) === selectedPlate);
  });

  function parseSourceBedCorners(corners: string[] | null | undefined): { width: number; height: number } {
    if (!corners || !Array.isArray(corners)) {
      return { width: 256, height: 256 };
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (const corner of corners) {
      if (typeof corner === 'string') {
        const parts = corner.split('x');
        if (parts.length === 2) {
          const x = parseFloat(parts[0]);
          const y = parseFloat(parts[1]);
          if (!isNaN(x) && !isNaN(y)) {
            xs.push(x);
            ys.push(y);
          }
        }
      }
    }
    if (xs.length < 2 || ys.length < 2) {
      return { width: 256, height: 256 };
    }
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const width = Math.max(50, Math.round(maxX - minX));
    const height = Math.max(50, Math.round(maxY - minY));
    return { width, height };
  }

  let sourceBed = $derived.by(() => {
    return parseSourceBedCorners(inspection.sourcePrintableArea);
  });

  let sourceVendor = $derived(
    resolveSourceVendor(inspection.sourceVendor, inspection.printerModel),
  );

  let activeBedWidth = $derived.by(() => {
    return response ? 270 : sourceBed.width;
  });

  let activeBedHeight = $derived.by(() => {
    return response ? 270 : sourceBed.height;
  });

  let watermarkScale = $derived.by(() => {
    return (Math.min(activeBedWidth, activeBedHeight) / 270) * 0.9;
  });

  let brandScale = $derived.by(() => {
    return (Math.max(activeBedWidth, activeBedHeight) + 50) / 320;
  });

  /**
   * Slicers in the Bambu Studio family arrange multiple plates in one shared
   * combined grid (`cols = ceil(sqrt(plate count))`, row-major,
   * `pitch_x = bed_w * 1.2, pitch_y = -bed_h * 1.2`); when the library
   * provides `sourcePlateOrigins` (such as for PrusaSlicer 2.9 multi-bed
   * projects), `computePlateGridOffsets` uses those origins for `sourceOffset`
   * instead. To render one plate in isolation on its own build sheet, both
   * offsets are subtracted back out:
   * - sourceOffset: pre-conversion preview undo (from `sourcePlateOrigins` when
   *   present, or the Bambu Studio family grid using the absolute plate index).
   * - targetOffset: post-conversion U1 placement undo using the compacted index
   *   matching the engine's computeShifts.
   */
  let plateGrid = $derived.by(() => {
    return computePlateGridOffsets(
      platesList,
      selectedPlate,
      sourceBed,
      { width: 270, height: 270 },
      inspection.sourcePlateOrigins,
      response?.plateOrigins,
      inspection.plateCount,
    );
  });
</script>

<div class="visualizer-container">
  <div class="visualizer-header">
    <div class="title-group">
      <h3 class="visualizer-title">Plate & Alignment Visualizer</h3>
      {#if response}
        <span class="badge badge-violet">Snapmaker U1 (270×270mm Bed)</span>
      {:else}
        <span class="badge badge-emerald">Source Bed ({activeBedWidth}×{activeBedHeight}mm)</span>
      {/if}
    </div>

    {#if tabPlates.length > 1}
      <div class="plate-tabs">
        {#each tabPlates as plateNum}
          {@const empty = isPlateEmpty(plateNum)}
          <button
            class="tab-btn"
            class:active={selectedPlate === plateNum}
            class:is-empty={empty}
            onclick={() => (selectedPlate = plateNum)}
            type="button"
          >
            Plate {plateNum}{#if empty}<span class="tab-empty-mark">, empty</span>{/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>

  {#snippet filamentChip(slot: number)}
    {@const filament = inspection.filaments[slot - 1]}
    {#if onSelectFilamentSlot}
      <button
        type="button"
        class="plate-filament-btn"
        onclick={() => onSelectFilamentSlot(slot)}
        title={filament ? `View specs for Filament ${slot}: ${filament.type}, ${filament.color}` : `View specs for Filament ${slot}`}
      >
        <span class="plate-filament-dot" style="background-color: {swatchColor(filament?.color)};" aria-hidden="true"></span>
        <span class="plate-filament-slot"><span class="sr-only">{"filament "}</span>{slot}</span>
      </button>
    {:else}
      <span class="plate-filament-pill" title={filament ? `Filament ${slot}: ${filament.type}, ${filament.color}` : `Filament ${slot}`}>
        <span class="plate-filament-dot" style="background-color: {swatchColor(filament?.color)};" aria-hidden="true"></span>
        <span class="plate-filament-slot"><span class="sr-only">{"filament "}</span>{slot}</span>
      </span>
    {/if}
  {/snippet}

  {#if plateUse && plateUse.filaments.length > 0}
    <div class="plate-filaments" data-testid="plate-filaments">
      <span class="plate-filaments-label" id="plate-filaments-label">{tabPlates.length > 1 ? `Plate ${selectedPlate} uses` : 'This plate uses'}</span>
      <ul class="plate-filaments-list" aria-labelledby="plate-filaments-label">
        {#each plateUse.filaments as use (use.slot)}
          <li class="plate-filament">
            {@render filamentChip(use.slot)}
          </li>
        {/each}
      </ul>
      {#if plateUseSummary && !plateSwapPlan}
        <span class="plate-filaments-flag" class:is-over={plateUseSummary.kind === 'too-many-at-once'} data-testid="plate-filaments-flag">{plateUseSummary.text}</span>
      {/if}
    </div>
    {#if plateSwapPlan}
      <div class="plate-swap-plan" data-testid="plate-swap-plan">
        {#if swapPlanNoWay}
          <div class="swap-plan-line swap-plan-detail" data-testid="swap-plan-no-way">
            {swapPlanNoWay}
          </div>
        {:else}
          <div class="swap-plan-line" data-testid="swap-plan-load">
            <span class="swap-plan-heading">Load</span>
            <span class="swap-plan-chips">
              {#each plateSwapPlan.load as slot (slot)}
                {@render filamentChip(slot)}
              {/each}
            </span>
            <span>to start</span>
          </div>
          {#if plateSwapPlan.savedPauses}
            <div class="swap-plan-line swap-plan-detail" data-testid="swap-plan-saved">
              The project's pauses already work as saved.
            </div>
          {/if}
          {#each formatSwapPlanSteps(plateSwapPlan) as step, index (index)}
            <div class="swap-plan-line" data-testid="swap-plan-step">
              <span class="swap-plan-pair">
                {@render filamentChip(step.swap.outgoing)}
                <span>then</span>
                {@render filamentChip(step.swap.incoming)}
              </span>
              <span class="swap-plan-detail">
                {#if step.range}
                  {step.range}; <span class="swap-plan-status">{step.status}</span>
                {:else}
                  <span class="swap-plan-status">{step.status}</span>
                {/if}
              </span>
            </div>
          {/each}
          {#each swapPlanHiddenLines as line, index (index)}
            <div class="swap-plan-line swap-plan-detail" data-testid="swap-plan-hidden">
              {line}
            </div>
          {/each}
        {/if}
      </div>
    {/if}
    {#snippet copyAction(label: string, text: string, copyState: CopyState, testid: string)}
      <span class="copy-action-group">
        <button
          type="button"
          class="swap-sheet-btn"
          data-testid={testid}
          onclick={() => copyState.copy(text)}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span>{label}</span>
        </button>
        <span class="swap-sheet-copy-status" role="status" data-testid="{testid}-status">
          {#if copyState.status === "copied"}Copied.{:else if copyState.status === "failed"}Couldn't copy. Select the text below instead.{/if}
        </span>
      </span>
    {/snippet}
    {#snippet copyFallback(text: string, copyState: CopyState, ariaLabel: string, testid: string)}
      {#if copyState.status === "failed"}
        <textarea
          class="swap-sheet-copy-text"
          readonly
          rows="8"
          aria-label={ariaLabel}
          data-testid="{testid}-text"
          value={text}
        ></textarea>
      {/if}
    {/snippet}
    {#if (plateSwapSheet && plateSwapSheetText) || (plateColorList && plateColorListText)}
      <div class="swap-sheet-actions">
        {#if plateSwapSheet && plateSwapSheetText}
          {@render copyAction("Copy steps", plateSwapSheetText, swapCopy, "swap-sheet-copy")}
          <button
            type="button"
            class="swap-sheet-btn"
            data-testid="swap-sheet-print"
            onclick={printSwapSteps}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="6 9 6 2 18 2 18 9"></polyline>
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
              <rect x="6" y="14" width="12" height="8"></rect>
            </svg>
            <span>Print steps</span>
          </button>
        {/if}
        {#if plateColorList && plateColorListText}
          <span class="color-list-control">
            {@render copyAction("Copy color list", plateColorListText, colorListCopy, "color-list-copy")}
            <HelpTip
              id={colorListHelpId}
              title="Copy color list"
              ariaLabel="About Copy color list"
              testId="color-list-help"
            >
              The colors by layer, to paste into your model's description.
            </HelpTip>
          </span>
        {/if}
        {#if plateSwapSheet && plateSwapSheetText}
          {@render copyFallback(plateSwapSheetText, swapCopy, "Filament change steps", "swap-sheet-copy")}
        {/if}
        {#if plateColorList && plateColorListText}
          {@render copyFallback(plateColorListText, colorListCopy, "Color list", "color-list-copy")}
        {/if}
      </div>
      {#if printingSheet && plateSwapSheet}
        <SwapSheetPrint sheet={plateSwapSheet} filaments={inspection.filaments} {fileName} />
      {/if}
    {/if}
  {/if}

  <div class="svg-wrapper">
    <svg
      viewBox="-25 -20 {activeBedWidth + 50} {activeBedHeight + 45}"
      class="bed-svg"
      xmlns="http://www.w3.org/2000/svg"
    >
      <!-- Grid Pattern -->
      <defs>
        <pattern id="grid" width="27" height="27" patternUnits="userSpaceOnUse">
          <path d="M 27 0 L 0 0 0 27" fill="none" stroke="var(--bed-grid-color)" stroke-width="1" />
        </pattern>
      </defs>

      <!-- Bed Base -->
      <rect
        x="0"
        y="0"
        width={activeBedWidth}
        height={activeBedHeight}
        rx="8"
        fill="var(--bed-surface-bg)"
        stroke="var(--bed-surface-border)"
        stroke-width="1.5"
      />
      <rect x="0" y="0" width={activeBedWidth} height={activeBedHeight} fill="url(#grid)" />

      <!-- Bed Watermark (Neutral background mark) -->
      <g
        transform="translate({activeBedWidth / 2}, {activeBedHeight / 2}) scale({watermarkScale})"
        opacity="var(--watermark-opacity, 0.24)"
        data-testid="bed-watermark"
      >
        <g fill="none" stroke="var(--watermark-color, currentColor)" stroke-width="1.5">
          <rect x="-12" y="-12" width="24" height="24" rx="4" />
          <circle cx="0" cy="0" r="4" fill="var(--watermark-color, currentColor)" />
        </g>
      </g>

      {#if (response ? 'Snapmaker' : sourceVendor.name)}
        <text
          x={activeBedWidth / 2}
          y={18 * brandScale}
          text-anchor="middle"
          font-family="var(--font-sans)"
          font-size={11.5 * brandScale}
          font-weight="600"
          letter-spacing={0.8 * brandScale}
          fill="var(--bed-brand-color)"
          data-testid="bed-watermark-text"
        >
          {response ? 'Snapmaker' : sourceVendor.name}
        </text>
      {/if}

      <!-- Center Crosshair -->
      <line
        x1={activeBedWidth / 2 - 10}
        y1={activeBedHeight / 2}
        x2={activeBedWidth / 2 + 10}
        y2={activeBedHeight / 2}
        stroke="var(--bed-crosshair-color)"
        stroke-width="1.5"
        stroke-linecap="round"
      />
      <line
        x1={activeBedWidth / 2}
        y1={activeBedHeight / 2 - 10}
        x2={activeBedWidth / 2}
        y2={activeBedHeight / 2 + 10}
        stroke="var(--bed-crosshair-color)"
        stroke-width="1.5"
        stroke-linecap="round"
      />

      <!-- Objects Rendering -->
      {#each currentObjects as obj (obj.id)}
        {#if obj.bbox || obj.fallbackXy}
          {@const rawMinX = obj.bbox ? obj.bbox[0] : (obj.fallbackXy ? obj.fallbackXy[0] - 20 : activeBedWidth / 2 - 20)}
          {@const rawMaxX = obj.bbox ? obj.bbox[1] : (obj.fallbackXy ? obj.fallbackXy[0] + 20 : activeBedWidth / 2 + 20)}
          {@const rawMinY = obj.bbox ? obj.bbox[2] : (obj.fallbackXy ? obj.fallbackXy[1] - 20 : activeBedHeight / 2 - 20)}
          {@const rawMaxY = obj.bbox ? obj.bbox[3] : (obj.fallbackXy ? obj.fallbackXy[1] + 20 : activeBedHeight / 2 + 20)}
          {@const width = Math.max(2, rawMaxX - rawMinX)}
          {@const height = Math.max(2, rawMaxY - rawMinY)}
          {@const shift = response?.shifts?.[obj.id] || [0, 0]}

          <!-- Original Local Coordinates relative to the source plate. The
               Bambu Studio family stores every plate past the first in one
               shared combined grid, not plate-local space, and PrusaSlicer 2.9
               places its beds at `sourcePlateOrigins` -- `plateGrid.sourceOffset`
               carries whichever offset applies (`sourcePlateOrigins` when the
               library provides it, or the Bambu Studio family grid otherwise).
               Subtract unconditionally, same as the target side below. -->
          <!-- In 3D Slicer coordinates, Y=0 is FRONT (bottom of SVG), Y=activeBedHeight is BACK (top of SVG) -->
          {@const origLocalX = rawMinX - plateGrid.sourceOffset.x}
          {@const origLocalY = rawMinY - plateGrid.sourceOffset.y}
          {@const svgOrigX = origLocalX}
          {@const svgOrigY = sourceBed.height - (origLocalY + height)}

          <!-- Shifted / Final position on Target 270x270mm U1 Bed. `shift` is the
               real combined-grid shift from report.shifts; subtract this plate's target grid
               offset back out so each plate renders centered in its own local 270x270 view. -->
          {@const shiftedLocalX = rawMinX + shift[0] - plateGrid.targetOffset.x}
          {@const shiftedLocalY = rawMinY + shift[1] - plateGrid.targetOffset.y}
          {@const svgShiftedX = response ? shiftedLocalX : svgOrigX}
          {@const svgShiftedY = response ? (270 - (shiftedLocalY + height)) : svgOrigY}

          <!-- Original position outline (if converted & shifted relative to U1 bed) -->
          {@const isShifted = Math.abs(shiftedLocalX - origLocalX) > 0.1 || Math.abs(shiftedLocalY - origLocalY) > 0.1}
          {#if response && isShifted}
            {@const origOnU1X = origLocalX}
            {@const origOnU1Y = 270 - (origLocalY + height)}
            <rect
              x={origOnU1X}
              y={origOnU1Y}
              {width}
              {height}
              rx="3"
              fill="none"
              stroke="var(--danger)"
              stroke-width="1"
              stroke-dasharray="3,3"
            />
          {/if}

          {@const titleName = obj.isAssembly ? (obj.name && obj.name !== "Assembly" ? obj.name : "Assembly") : (obj.name || `Object #${obj.id}`)}
          {@const seqLabel = `Sequence #${obj.sequence ?? obj.id}`}
          {@const centerX = svgShiftedX + width / 2}
          {@const centerY = svgShiftedY + height / 2}
          {@const badgeW = Math.max(42, Math.min(Math.max(width - 2, 42), 65))}
          {@const badgeH = 22}

          <!-- Shifted / Final position -->
          <g class="object-group">
            <title>{titleName}, {seqLabel} ({Math.round(width)}×{Math.round(height)}mm)</title>
            <!-- Object Bounding Box -->
            <rect
              x={svgShiftedX}
              y={svgShiftedY}
              {width}
              {height}
              rx="4"
              fill="var(--bed-obj-fill)"
              stroke="var(--bed-obj-stroke)"
              stroke-width="1.5"
            />

            <!-- Bambu Studio Style Floating Info Badge -->
            <g class="object-badge">
              <rect
                class="object-badge-bg"
                x={centerX - badgeW / 2}
                y={centerY - badgeH / 2}
                width={badgeW}
                height={badgeH}
                rx="3"
                stroke-width="0.8"
              />
              <!-- Object Name Header -->
              <text
                class="object-badge-title"
                x={centerX}
                y={centerY - 3}
                text-anchor="middle"
                font-size="6.5"
                font-weight="700"
                font-family="var(--font-sans)"
              >
                {titleName.length > 11 ? titleName.slice(0, 9) + '…' : titleName}
              </text>
              <!-- Divider Line -->
              <line
                class="object-badge-divider"
                x1={centerX - badgeW / 2 + 4}
                y1={centerY + 0.5}
                x2={centerX + badgeW / 2 - 4}
                y2={centerY + 0.5}
                stroke-width="0.6"
              />
              <!-- Sequence Subtitle -->
              <text
                class="object-badge-sub"
                x={centerX}
                y={centerY + 7}
                text-anchor="middle"
                font-size="5.5"
                font-weight="500"
                font-family="var(--font-mono)"
              >
                {seqLabel}
              </text>
            </g>
          </g>
        {/if}
      {/each}

      <!-- Bed Orientation Guides (Top = Back, Bottom = Front) -->
      <text x={activeBedWidth / 2} y="-6" fill="var(--text-muted)" font-size="8" font-weight="600" text-anchor="middle" letter-spacing="1">▲ BACK ▲</text>
      <text x={activeBedWidth / 2} y={activeBedHeight + 16} fill="var(--text-muted)" font-size="8" font-weight="600" text-anchor="middle" letter-spacing="1">▼ FRONT ▼</text>
      <text x="-6" y={activeBedHeight / 2} fill="var(--text-muted)" font-size="8" font-weight="600" text-anchor="middle" transform="rotate(-90 -6 {activeBedHeight / 2})">LEFT</text>
      <text x={activeBedWidth + 6} y={activeBedHeight / 2} fill="var(--text-muted)" font-size="8" font-weight="600" text-anchor="middle" transform="rotate(90 {activeBedWidth + 6} {activeBedHeight / 2})">RIGHT</text>

      <!-- Origin & Dimensions Text -->
      <text x="2" y={activeBedHeight - 4} fill="var(--text-muted)" font-size="7.5" font-family="monospace">(0, 0)</text>
      <text x={activeBedWidth - 55} y={activeBedHeight - 4} fill="var(--text-muted)" font-size="7.5" font-family="monospace">{activeBedWidth}×{activeBedHeight}mm</text>
    </svg>
    {#if currentObjects.length === 0}
      <p class="empty-plate-line" data-testid="empty-plate-message">No objects on this plate</p>
    {/if}
  </div>

  <div class="visualizer-legend">
    <div class="legend-item">
      <span class="legend-box current-box"></span>
      <span>{response ? 'Centered Placement on Snapmaker U1 Bed' : `${sourceVendor.name} Layout (${activeBedWidth}×${activeBedHeight}mm)`}</span>
    </div>
    {#if response}
      <div class="legend-item">
        <span class="legend-box original-box"></span>
        <span>Original {sourceVendor.name} Position</span>
      </div>
    {/if}
  </div>
</div>

<style>
  .visualizer-container {
    background: transparent;
    border: none;
    border-radius: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    box-shadow: none;
    width: 100%;
  }

  .object-badge-bg {
    fill: var(--bg-card);
    stroke: var(--bed-obj-stroke);
  }

  .object-badge-title {
    fill: var(--text-primary);
  }

  .object-badge-divider {
    stroke: var(--border-subtle);
  }

  .object-badge-sub {
    fill: var(--text-secondary);
  }

  .visualizer-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .visualizer-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .badge-emerald {
    background: var(--success-glow);
    color: var(--success);
    border: 1px solid var(--success-glow);
  }

  .plate-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    background: var(--bg-input);
    padding: 0.2rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
  }

  .tab-empty-mark {
    font-weight: 500;
  }

  .plate-filaments {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
    margin-top: 0.6rem;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .plate-filaments-label {
    font-weight: 600;
  }

  .plate-filaments-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .plate-filament {
    display: inline-flex;
  }

  .plate-filament-pill,
  .plate-filament-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.45rem 0.1rem 0.3rem;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: inherit;
    line-height: inherit;
    font-variant-numeric: tabular-nums;
  }

  .plate-filament-btn {
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .plate-filament-btn:hover {
    border-color: var(--border-focus);
    background: var(--bg-card-hover);
  }

  .plate-filament-btn:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
  }

  .plate-filament-dot {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    border: 1px solid var(--border-subtle);
  }

  .plate-filaments-flag {
    color: var(--warning);
    font-weight: 600;
  }

  .plate-filaments-flag.is-over {
    color: var(--danger);
  }

  .plate-swap-plan {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--warning);
    border-radius: var(--radius-md);
    background: var(--bg-input);
    font-size: 0.8125rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .swap-plan-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .swap-plan-heading {
    color: var(--warning);
    font-weight: 700;
  }

  .swap-plan-chips,
  .swap-plan-pair {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }

  .swap-plan-detail {
    color: var(--text-secondary);
  }

  .swap-plan-status {
    color: var(--warning);
    font-weight: 600;
  }

  .copy-action-group,
  .color-list-control {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .swap-sheet-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem 0.6rem;
    margin-top: 0.45rem;
  }

  .swap-sheet-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.32rem 0.65rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--btn-secondary-bg);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .swap-sheet-btn:hover {
    background: var(--btn-secondary-hover-bg);
    border-color: var(--btn-secondary-hover-border);
  }

  .swap-sheet-btn:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
  }

  .swap-sheet-copy-status {
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .swap-sheet-copy-text {
    flex-basis: 100%;
    width: 100%;
    font-family: var(--font-mono, monospace);
    font-size: 0.75rem;
    color: var(--text-primary);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 0.5rem;
    resize: vertical;
  }

  .empty-plate-line {
    margin: 0.5rem 0 0;
    text-align: center;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .tab-btn {
    background: transparent;
    border: none;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.25rem 0.65rem;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .tab-btn:hover:not(.active) {
    color: var(--text-primary);
  }

  .tab-btn.active {
    background: var(--btn-primary-bg);
    color: var(--text-on-accent);
  }

  .svg-wrapper {
    width: 100%;
    max-width: 540px;
    margin: 0.5rem auto;
  }

  .bed-svg {
    width: 100%;
    height: auto;
    display: block;
  }

  .object-group rect {
    transition: all 0.3s ease;
  }

  .visualizer-legend {
    display: flex;
    justify-content: center;
    gap: 1.5rem;
    font-size: 0.75rem;
    color: var(--text-secondary);
    margin-top: 0.25rem;
  }

  .legend-item {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .legend-box {
    width: 12px;
    height: 12px;
    border-radius: 2px;
  }

  .current-box {
    background: var(--bed-obj-fill);
    border: 1px solid var(--bed-obj-stroke);
  }

  .original-box {
    border: 1px dashed var(--danger);
  }
</style>