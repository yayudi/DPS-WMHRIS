<script setup lang="ts">
import type {
  GuidePermissions,
  GuideTopicId,
  HotkeyGroup,
  PwaStep
} from './guide.types'

defineProps<{
  activeGuide: GuideTopicId
  pwaSteps: PwaStep[]
  hotkeyGroups: HotkeyGroup[]
  permissions: GuidePermissions
}>()
</script>

<template>
  <!-- PWA Guide -->
  <section
    v-if="activeGuide === 'pwa'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 relative overflow-hidden animate-fade-in shadow-sm"
  >
    <div class="absolute -right-10 -top-10 text-primary/5 text-9xl pointer-events-none">
      <font-awesome-icon icon="fa-brands fa-chrome" />
    </div>
    <div class="relative z-10">
      <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
        <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
          <font-awesome-icon icon="fa-solid fa-mobile-screen" />
        </span>
        <span>App Installation (PWA)</span>
      </h2>
      <p class="text-text/80 mb-8 max-w-3xl text-sm leading-relaxed">
        Install this website as a <em>native</em> app on Desktop or Mobile. The app runs faster, displays a dedicated
        icon on your <em>home screen</em>, and launches in <em>full-screen</em> mode. Strongly recommended for daily WMS
        operations staff.
      </p>
      <div class="grid grid-cols-1 gap-4">
        <div
          v-for="item in pwaSteps"
          :key="item.step"
          class="bg-background rounded-xl p-5 shadow-sm border border-secondary/10 flex gap-5 items-start hover:border-accent/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0 text-lg border border-primary/20"
          >
            {{ item.step }}
          </div>
          <div>
            <h3 class="font-bold text-text mb-1">{{ item.title }}</h3>
            <p class="text-sm text-text/70 leading-relaxed">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Hotkeys Guide -->
  <section
    v-if="activeGuide === 'hotkeys'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-keyboard" />
      </span>
      <span>Keyboard Shortcuts (Hotkeys)</span>
    </h2>
    <p class="text-text/70 mb-8 text-sm">
      Master these shortcuts to navigate quickly without a <em>mouse</em>. Ideal for high-speed data entry by Admins.
    </p>

    <div class="space-y-8">
      <div v-for="group in hotkeyGroups" :key="group.label">
        <h3 class="text-xs font-bold text-text/40 mb-4 uppercase tracking-wider flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-layer-group" /> {{ group.label }}
        </h3>
        <div class="grid grid-cols-1 gap-3">
          <div
            v-for="(hotkey, index) in group.items"
            :key="index"
            class="flex flex-col sm:flex-row sm:items-center justify-between bg-background p-4 rounded-xl border border-secondary/10 hover:border-primary/30 transition-all shadow-sm group"
          >
            <span
              class="text-sm font-medium text-text/80 order-2 sm:order-1 mt-3 sm:mt-0 group-hover:text-text transition-colors"
              >{{ hotkey.desc }}</span
            >
            <div class="flex items-center gap-2 order-1 sm:order-2 shrink-0">
              <kbd
                v-for="key in hotkey.keys"
                :key="key"
                class="px-3 py-1.5 bg-secondary/10 border border-secondary/20 rounded-lg text-xs font-mono font-bold text-text shadow-[0_2px_0_hsl(var(--color-secondary)/0.15)] group-hover:bg-primary/5 group-hover:border-primary/20 transition-colors"
              >
                {{ key }}
              </kbd>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Search Guide -->
  <section
    v-if="activeGuide === 'search'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-success/10 text-success w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-search" />
      </span>
      <span>Global Search (Slash)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Every module page with large tables (such as WMS Dashboard, Product Management, Packages, etc.) includes Instant
        Search keyboard integration.
      </p>
      <div class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start mb-6 shadow-sm">
        <kbd
          class="px-4 py-2 bg-secondary/10 border border-secondary/20 rounded-lg text-lg font-mono font-bold text-text shadow-[0_3px_0_hsl(var(--color-secondary)/0.15)]"
        >
          /
        </kbd>
        <p class="text-sm pt-1">
          Press the <strong>Forward Slash</strong> key on your <em>keyboard</em> anywhere on the page to jump the cursor
          straight into the primary search box.
        </p>
      </div>
      <ul class="list-disc pl-5 space-y-2 text-sm">
        <li>
          <strong>Auto-Select:</strong> When you press slash, any existing text in the search field is automatically
          <em>highlighted</em> so you can immediately type over it without hitting <em>backspace</em>.
        </li>
        <li>
          <strong>Modal-Safe:</strong> This shortcut is automatically disabled whenever a modal dialog (such as an Edit
          or Return modal) is open, preventing accidental keystrokes inside active <em>form</em> inputs.
        </li>
      </ul>
    </div>
  </section>

  <!-- Movement Guide -->
  <section
    v-if="activeGuide === 'movement' && permissions.canMoveStock"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-truck-fast" />
      </span>
      <span>Stock Movement Guide</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        The WMS provides two methods for transferring inventory between floors or buildings depending on the scale of
        your task.
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-box" /> Single Transfer (Manual)
          </h3>
          <p class="text-sm">Use this method when moving one product SKU in small quantities.</p>
          <ul class="list-disc pl-4 mt-2 text-sm text-text/70">
            <li>Open the <strong>WMS Dashboard</strong>.</li>
            <li>Click the Transfer icon (double arrows) on the product row.</li>
            <li>Select the destination location and quantity.</li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h3 class="font-bold text-accent mb-2 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-boxes-packing" /> Batch Movement
          </h3>
          <p class="text-sm">
            Use this method when relocating many products at once across buildings (large-scale transfers).
          </p>
          <ul class="list-disc pl-4 mt-2 text-sm text-text/70">
            <li>Go to <strong>WMS Actions &gt; Batch Movement</strong>.</li>
            <li><em>Scan barcodes</em> sequentially or <em>upload</em> a CSV/Excel file.</li>
            <li>Minimizes manual entry errors.</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- Stock Opname Guide -->
  <section
    v-if="activeGuide === 'opname' && permissions.canManageAdjustment"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-warning/10 text-warning w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-boxes-stacked" />
      </span>
      <span>Stock Opname Guide (Batch Adjustment)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        <em>Stock Opname</em> reconciles physical warehouse counts against system records. The
        <strong>Batch Adjustment</strong> module lets you correct discrepancies in bulk using an Excel/CSV file.
      </p>
      <div class="bg-warning/5 border border-warning/20 p-4 rounded-xl mb-6">
        <h4 class="font-bold text-warning mb-2">
          <font-awesome-icon icon="fa-solid fa-circle-exclamation" /> Critical Validation Rules
        </h4>
        <ul class="list-disc pl-5 text-sm">
          <li>
            Stock quantities <strong>CANNOT BE NEGATIVE</strong>. The system rejects the entire upload if any resulting
            balance drops below 0.
          </li>
          <li>
            Ensure you use valid <strong>SKU</strong> codes. SKUs are <em>case-insensitive</em> (uppercase and lowercase
            letters are treated identically).
          </li>
        </ul>
      </div>
      <h3 class="font-bold text-text mb-2">Execution Steps:</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm">
        <li>Download the CSV/Excel template from <strong>WMS Actions &gt; Batch Adjustment</strong>.</li>
        <li>
          Fill in the <code>sku</code>, <code>quantity</code> (actual physical count), and <code>notes</code> columns
          (e.g., "Opname Q2 2026").
        </li>
        <li>
          Upload the completed file. The system validates every row and highlights stock variances (shortages or
          overages).
        </li>
        <li>
          If any <em>errors</em> appear (such as an unknown SKU), fix them directly on screen before committing the
          adjustment.
        </li>
      </ol>
    </div>
  </section>

  <!-- Attendance Guide -->
  <section
    v-if="activeGuide === 'attendance'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-success/10 text-success w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
      </span>
      <span>Attendance &amp; Correction System</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        The Attendance module integrates in <em>real time</em> with Employee Shift Schedules. HR Admins have full
        authority to monitor logs and fix attendance anomalies.
      </p>

      <h3 class="font-bold text-text mb-2">Attendance Statuses</h3>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 text-center">
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-success font-bold block mb-1">Present</span> On time
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-warning font-bold block mb-1">Late</span> Past grace period
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-accent font-bold block mb-1">Leave/Sick</span> With attachment/note
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-danger font-bold block mb-1">Absent</span> No notice
        </div>
      </div>

      <h3 class="font-bold text-text mb-2">How to Perform Corrections (Edit Attendance)</h3>
      <p class="text-sm mb-3">
        When <em>human errors</em> happen (such as forgetting to <em>clock out</em> or emergency leave), HR can update
        records manually:
      </p>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Open the <strong>Attendance</strong> module.</li>
        <li>Use date and employee filters to locate the record that needs adjustment.</li>
        <li>Click the <strong>Edit (Pencil Icon)</strong> button on the target row.</li>
        <li>
          Update clock-in/clock-out times or status, and enter a <strong>mandatory correction reason</strong> for the
          <em>audit trail</em>.
        </li>
        <li>
          Press
          <kbd class="px-2 py-0.5 bg-secondary/10 border border-secondary/20 rounded font-mono text-xs shadow-sm"
            >Alt + S</kbd
          >
          to save your changes.
        </li>
      </ol>
    </div>
  </section>

  <!-- Manual Return Guide -->
  <section
    v-if="activeGuide === 'return' && permissions.canManageAdjustment"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-danger/10 text-danger w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-arrow-rotate-left" />
      </span>
      <span>Return Processing (Manual Return)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        The <strong>Manual Return</strong> feature handles customer returns (whether damaged, defective, or mis-shipped).
        The system tracks returns separately to preserve audit accuracy.
      </p>
      <h3 class="font-bold text-text mt-6 mb-2">Return Workflow</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li><strong>Physical Receipt:</strong> Verify the returned item has physically arrived at the warehouse.</li>
        <li><strong>Open Module:</strong> Navigate to WMS Actions &gt; Manual Return.</li>
        <li>
          <strong>Enter Details:</strong> Input the original order reference number (e.g., SO-90210), pick the returned
          SKU, and record item condition (GOOD / BAD).
        </li>
        <li>
          <strong>Stock Update:</strong> Upon submission, sellable items are
          <em>automatically restored</em> to the selected floor/rack location balance.
        </li>
      </ol>
      <div class="bg-primary/5 border border-primary/20 p-4 rounded-xl mt-6">
        <h4 class="font-bold text-primary mb-2">Tip</h4>
        <p class="text-sm">
          Maintain a dedicated staging location (such as "Return/Quarantine Location") for uninspected returns before
          mixing them back into normal sellable stock.
        </p>
      </div>
    </div>
  </section>

  <!-- Package Management Guide -->
  <section
    v-if="activeGuide === 'package' && permissions.canManageProduct"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-cubes-stacked" />
      </span>
      <span>Package Management (Bundling)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        The system distinguishes between <strong>Single Units (Products)</strong> and <strong>Packages (Bundles)</strong>.
        Package Management lets you define a new SKU composed of multiple individual products.
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-1">Unit Example</h4>
          <ul class="list-disc pl-4 text-sm text-text/70">
            <li>Bath Soap (SKU: SBN-01)</li>
            <li>Shampoo (SKU: SMP-01)</li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-1">Package Example</h4>
          <ul class="list-disc pl-4 text-sm text-text/70">
            <li>Family Bath Bundle (SKU: PKT-01)</li>
            <li>Contains: 3x Soap, 1x Shampoo</li>
          </ul>
        </div>
      </div>
      <p class="mt-4 text-sm">
        When selling a Package, make sure your fulfillment/ERP flow deducts the underlying component quantities properly.
        This module acts as a lightweight <em>Bill of Materials</em> (BOM) registry.
      </p>
    </div>
  </section>

  <!-- Media Linking Guide -->
  <section
    v-if="activeGuide === 'media' && permissions.canViewProductImage"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-image" />
      </span>
      <span>Batch Media Linking</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        To attach product images (photos or videos) across thousands of SKUs efficiently, the Media module provides
        <strong>Batch Linking</strong> without overloading the browser.
      </p>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Select one or more media assets in the gallery.</li>
        <li>Click the <strong>Link to Products</strong> action.</li>
        <li>Search and check all target products (Multi-select).</li>
        <li>
          The backend processes links <em>asynchronously</em> in the background so your screen never freezes.
        </li>
      </ol>
    </div>
  </section>

  <!-- Sticker Generator Guide -->
  <section
    v-if="activeGuide === 'sticker' && permissions.canManageProduct"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-barcode" />
      </span>
      <span>Sticker &amp; Barcode Printing</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-6">
        The <strong>Sticker Generator</strong> module is an HTML Canvas printing <em>engine</em> (powered by
        <code>fabric.js</code>) built directly into the WMS. It enables high-speed inventory label printing via either
        manual selection or physical <em>Barcode Scanners</em>.
      </p>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-primary pl-3">
        1. Entry Points &amp; Product Selection
      </h3>
      <p class="mb-3">
        No external desktop software is required to print stickers. The tool is embedded at key warehouse checkpoints:
      </p>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl mb-6">
        <li>
          <strong>From Product Management:</strong> Check one or hundreds of products in the main table, then click
          <strong>Print Label</strong> on the <em>Bulk Actions Bar</em>.
        </li>
        <li>
          <strong>From Batch Movement:</strong> During stock relocation or inbound receiving, click print to re-label
          items before placing them onto storage shelves.
        </li>
      </ul>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-accent pl-3">
        2. Hardware Scanner Integration (Scanner Mode)
      </h3>
      <div class="bg-accent/5 border border-accent/20 p-5 rounded-xl mb-6 shadow-sm">
        <p class="text-sm mb-3">
          Unlike manual search, Scanner Mode removes the need to press 'Enter' after every scan—ideal for operators on
          the warehouse floor.
        </p>
        <ol class="list-decimal pl-5 space-y-2 text-sm font-medium">
          <li>Enable the blue <strong>Scanner Mode</strong> toggle beside the search input.</li>
          <li>The system listens for high-speed <em>keystroke</em> bursts emitted by hardware scanners.</li>
          <li>
            When a scanned SKU matches an <strong>Exact Match</strong> in the database, that product is appended to the
            print queue immediately without delay.
          </li>
        </ol>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-warning pl-3">
        3. Layout Parameter Customization (Layout Engine)
      </h3>
      <p class="mb-4 text-sm">
        Sticker previews render in <em>real time</em> as you adjust settings. Available parameters include:
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-2">
            <font-awesome-icon icon="fa-solid fa-ruler-combined" class="text-warning mr-2" /> Physical Dimensions
          </h4>
          <ul class="list-disc pl-4 text-sm text-text/70 space-y-1">
            <li>
              <strong>Width &amp; Height (mm):</strong> Match your thermal roll stock (common presets: 80x50 mm or 40x30
              mm).
            </li>
            <li>
              <strong>Padding &amp; Margin:</strong> Shift the <em>center point</em> and edge spacing relative to paper
              borders.
            </li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-2">
            <font-awesome-icon icon="fa-solid fa-layer-group" class="text-warning mr-2" /> Visual Content
          </h4>
          <ul class="list-disc pl-4 text-sm text-text/70 space-y-1">
            <li>
              <strong>Show Variations:</strong> Essential for telling identical products apart by color or size.
            </li>
            <li>
              <strong>SKU Text Fallback:</strong> Prints human-readable SKU digits so staff can type them manually if a
              barcode label is scuffed.
            </li>
          </ul>
        </div>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-success pl-3">
        4. Export &amp; Production Pipelines
      </h3>
      <p class="mb-3 text-sm">
        Once your label preview looks right, choose between two memory-efficient output pipelines:
      </p>
      <div class="bg-background border border-secondary/10 p-5 rounded-xl space-y-4 mb-6">
        <div class="flex items-start gap-4">
          <div
            class="w-12 h-12 bg-danger/10 text-danger rounded-xl flex items-center justify-center shrink-0 border border-danger/20 text-xl"
          >
            <font-awesome-icon icon="fa-solid fa-file-pdf" />
          </div>
          <div>
            <h4 class="font-bold text-text">Download Single Document (PDF)</h4>
            <p class="text-sm text-text/70 leading-relaxed mt-1">
              Uses browser-native print pagination for crisp <em>vector-like</em> resolution compatible with thermal
              heads. Each label becomes an individual page (<em>Pagination</em>) in one unified document.
            </p>
          </div>
        </div>
        <hr class="border-secondary/10" />
        <div class="flex items-start gap-4">
          <div
            class="w-12 h-12 bg-success/10 text-success rounded-xl flex items-center justify-center shrink-0 border border-success/20 text-xl"
          >
            <font-awesome-icon icon="fa-solid fa-file-zipper" />
          </div>
          <div>
            <h4 class="font-bold text-text">Bulk Export Archive (ZIP)</h4>
            <p class="text-sm text-text/70 leading-relaxed mt-1">
              Runs client-side <code>jszip</code> compression without loading the backend <em>server</em>. Thousands of
              PNG labels render asynchronously and package into a single ZIP file—ideal for third-party print vendors or
              dedicated printer suites (e.g., Zebra Designer).
            </p>
          </div>
        </div>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-primary pl-3">
        5. Floating Toolbar (Template Design Tools)
      </h3>
      <p class="mb-4 text-sm">
        At the bottom of the design area (<em>Canvas</em>), a <em>floating toolbar</em> holds every visual design
        instrument from left to right:
      </p>

      <div class="space-y-4">
        <!-- 1. Text & Variables -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-primary/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 text-lg border border-primary/20"
          >
            <font-awesome-icon icon="fa-solid fa-font" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Text &amp; Variables (Select Variable)</h4>
            <p class="text-sm text-text/70 mb-3 leading-relaxed">
              The first button ('A' icon) powers dynamic labels. Clicking it opens the
              <strong>SELECT VARIABLE</strong> dropdown with smart <em>placeholders</em> enclosed in double braces that
              automatically resolve to live data at print time:
            </p>
            <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
              <li>
                <strong>Product Name:</strong> Inserts <code v-pre>{{ produk }}</code
                >.
              </li>
              <li>
                <strong>Product SKU:</strong> Inserts <code v-pre>{{ sku }}</code
                >.
              </li>
              <li>
                <strong>Price (Rp):</strong> Inserts <code v-pre>{{ harga_rp }}</code> pre-formatted as currency (e.g., Rp
                15.000).
              </li>
              <li>
                <strong>Print Date:</strong> Inserts <code v-pre>{{ tanggal }}</code> (the live timestamp when the
                <em>user</em> prints).
              </li>
              <li>
                <strong>Custom Data:</strong> Inserts a static text box for fixed store text (such as "DPS Store") or
                custom template tokens.
              </li>
            </ul>
          </div>
        </div>

        <!-- 2. Image -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-accent/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0 text-lg border border-accent/20"
          >
            <font-awesome-icon icon="fa-solid fa-image" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Insert Image (Media)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Embeds graphic assets such as company logos, <em>Fragile</em> badges, or Halal icons. Clicking it opens
              the internal WMS <strong>Media Library</strong> so you can reuse existing assets without re-uploading.
            </p>
          </div>
        </div>

        <!-- 3. Shapes -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-text/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-secondary/10 text-text flex items-center justify-center shrink-0 text-lg border border-secondary/20"
          >
            <font-awesome-icon icon="fa-solid fa-shapes" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Geometric Shapes (Shape Tools)</h4>
            <p class="text-sm text-text/70 mb-2 leading-relaxed">
              The three middle icons (<em>Rectangle</em>, <em>Circle</em>, and <em>Line</em>) add framing and visual
              hierarchy:
            </p>
            <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
              <li>
                <strong>Rectangle:</strong> Ideal as a color <em>highlight</em> backdrop behind sale prices or as an
                outer <em>frame</em> border.
              </li>
              <li>
                <strong>Circle:</strong> Useful for accent badges or dedicated QC (<em>Quality Control</em>) stamp
                zones.
              </li>
              <li>
                <strong>Line:</strong> Draws clean horizontal/vertical dividers between the Product Name and the Barcode
                block.
              </li>
            </ul>
          </div>
        </div>

        <!-- 4. Barcode -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-warning/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-warning/10 text-warning flex items-center justify-center shrink-0 text-lg border border-warning/20"
          >
            <font-awesome-icon icon="fa-solid fa-qrcode" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Barcode &amp; QR Code (Auto Generator)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Generates machine-readable codes automatically. By <em>default</em>, the encoded value binds to
              <code v-pre>{{ sku }}</code
              >. Use the right/properties panel to switch between linear 1D Barcodes and 2D QR Codes.
            </p>
          </div>
        </div>

        <!-- 5. History -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-success/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0 text-lg border border-success/20"
          >
            <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Undo &amp; Redo (Design History)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Two curved arrow buttons at the far right. Template Builder records snapshots every time you move an
              element, recolor it, or add text. Press <strong>Undo</strong> (or <code>Ctrl+Z</code>) anytime to revert
              an accidental deletion or change.
            </p>
          </div>
        </div>
      </div>

      <h3 class="font-bold text-text mt-8 mb-3 text-lg border-l-4 border-accent pl-3">
        6. Object Properties Panel (Left Sidebar)
      </h3>
      <p class="mb-4 text-sm text-text/80 leading-relaxed">
        Selecting any object on the canvas opens the <strong>OBJECT PROPERTIES</strong> panel on the left side, divided
        into universal attributes (all objects) and element-specific controls:
      </p>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <!-- Transform -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-arrows-up-down-left-right" />
            </div>
            Position &amp; Transform (General)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Use these numeric inputs for exact pixel precision beyond freehand <em>drag &amp; drop</em>:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li><strong>X &amp; Y (Pos):</strong> Exact coordinates relative to the top-left corner.</li>
            <li><strong>Width &amp; Height:</strong> Absolute object bounding dimensions.</li>
            <li><strong>Rotation (°):</strong> Rotates the element (e.g., enter 90 for vertical text).</li>
            <li><strong>Flip X &amp; Flip Y:</strong> Mirrors the element horizontally or vertically.</li>
          </ul>
        </div>

        <!-- Alignment -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-align-center" />
            </div>
            Relative Alignment (General)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Six one-click alignment buttons snap the selected object cleanly relative to the canvas bounds:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li><strong>Horizontal Alignment:</strong> Align Left, Center H, and Align Right.</li>
            <li><strong>Vertical Alignment:</strong> Align Top, Center V, and Align Bottom.</li>
          </ul>
        </div>

        <!-- Typography -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-text-height" />
            </div>
            Typography &amp; Styling (Text Only)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            This tool group <strong>only appears</strong> when a plain text box or brace variable is active:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li><strong>Font Size:</strong> Pixel size <em>slider</em> (e.g., 40px).</li>
            <li>
              <strong>Text Style:</strong> Toggle buttons for <b>Bold</b>, <i>Italic</i>, <u>Underline</u>, and
              <span class="line-through">Strikethrough</span>.
            </li>
            <li><strong>Paragraph Alignment:</strong> Left, center, and right alignment for multi-line text.</li>
          </ul>
        </div>

        <!-- Colors & Strokes -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-warning/10 text-warning flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-fill-drip" />
            </div>
            Color &amp; Appearance (General)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Primary visual controls to match your label style:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li>
              <strong>Fill Color:</strong> Pick from the <em>color picker</em> or paste a HEX value (e.g.,
              <code>#000000</code>).
            </li>
            <li>
              <strong>Stroke Color &amp; Width:</strong> Add an <em>outline</em> border around shapes with pixel
              thickness control.
            </li>
            <li>
              <strong>Opacity:</strong> Adjust transparency (0-100%), great for subtle company logo
              <em>watermarks</em>.
            </li>
          </ul>
        </div>
      </div>

      <!-- Delete Object -->
      <div class="mt-4 bg-danger/5 border border-danger/10 p-5 rounded-xl shadow-sm">
        <h4 class="font-bold text-danger text-base mb-2 flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-trash" /> Removing Objects
        </h4>
        <p class="text-sm text-danger/80 leading-relaxed">
          The red <strong>Delete Object</strong> button at the bottom removes the active element from the canvas (you can
          still click <em>Undo</em> to restore it).
        </p>
      </div>

      <h3 class="font-bold text-text mt-8 mb-3 text-lg border-l-4 border-warning pl-3">
        7. Layer Management &amp; Navigator (Right Sidebar)
      </h3>
      <p class="mb-4 text-sm text-text/80 leading-relaxed">
        The right-hand panel manages stacked object order (<strong>Layer List</strong>) and workspace panning
        (<strong>Navigator</strong>).
      </p>

      <div class="grid grid-cols-1 gap-4">
        <!-- Layer List -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-layer-group" />
            </div>
            Layer List (Z-Order Stack)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Just like Photoshop, objects higher in the list render in front of lower ones. Available actions:
          </p>
          <ul class="list-disc pl-5 space-y-2 text-sm text-text/70">
            <li>
              <strong>Select Hidden Objects:</strong> If text sits behind a large image, click its layer entry directly
              to select it.
            </li>
            <li>
              <strong>Drag &amp; Drop Order:</strong> Hold the
              <font-awesome-icon icon="fa-solid fa-grip-vertical" class="text-text/50 mx-1" /> handle next to the layer
              index and drag up or down to bring items forward or send them back.
            </li>
            <li>
              <strong>Up/Down Step Buttons:</strong> Nudge a layer forward (<font-awesome-icon
                icon="fa-solid fa-chevron-up"
                class="mx-1"
              />) or backward (<font-awesome-icon icon="fa-solid fa-chevron-down" class="mx-1" />) one step at a time.
            </li>
            <li>
              <strong>Lock Layer:</strong> Click the lock icon (<font-awesome-icon
                icon="fa-solid fa-unlock"
                class="mx-1"
              />) to prevent accidental moves or edits—highly recommended for <em>backgrounds</em> or cut guides.
            </li>
            <li>
              <strong>Delete Layer:</strong> Click the trash icon (<font-awesome-icon
                icon="fa-solid fa-trash"
                class="mx-1 text-danger/70"
              />) to remove the object immediately.
            </li>
          </ul>
        </div>

        <!-- Navigator & Minimap -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-map" />
            </div>
            Navigator (Canvas Minimap)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            This bottom-right mini panel helps when designing oversized sheets (such as A4 shipping labels) that exceed
            one viewport.
          </p>
          <ul class="list-disc pl-5 space-y-2 text-sm text-text/70">
            <li>
              <strong>Viewport Indicator:</strong> The glowing blue box inside the minimap shows which portion of the
              canvas is currently visible on screen.
            </li>
            <li>
              <strong>Free Canvas Panning:</strong> Hold <strong>Alt</strong> on your <em>keyboard</em>, then
              <em>click &amp; drag</em> anywhere on the canvas to pan smoothly without touching scrollbars.
            </li>
            <li>
              <strong>Reset Center:</strong> Click
              <font-awesome-icon icon="fa-solid fa-compress" class="mx-1 text-primary" /> to reset <em>zoom</em> to 100%
              and center the sticker on screen.
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- Shift Guide -->
  <section
    v-if="activeGuide === 'shift' && permissions.canManageUser"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-warning/10 text-warning w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-calendar-alt" />
      </span>
      <span>Schedule &amp; Shift Management (HR)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Every employee must have an assigned Shift so the Attendance module can automatically compute work hours and
        lateness penalties.
      </p>
      <h3 class="font-bold text-text mt-4 mb-2">Shift Setup Steps</h3>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>
          <strong>Create Shift Templates:</strong> Open <code>Admin Panel &gt; Shifts</code> and define base schedules
          (e.g., Morning Shift 08:00 - 16:00, Night Shift 20:00 - 04:00).
        </li>
        <li>
          <strong>Assign Employees:</strong> Open <code>Admin Panel &gt; Schedules</code> and map Employee IDs to Shifts
          along with effective date ranges.
        </li>
      </ul>
    </div>
  </section>

  <!-- Theme Guide -->
  <section
    v-if="activeGuide === 'theme'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-palette" />
      </span>
      <span>Switching Display Theme</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        WMS &amp; HRIS supports multiple visual themes for reading comfort. Theme selections apply globally and persist
        on your device.
      </p>
      <h3 class="font-bold text-text mt-4 mb-2">How to Switch Theme</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Click your <strong>profile icon</strong> (your name) in the top-right corner.</li>
        <li>Near the bottom of the dropdown, select the <strong>Theme Switcher</strong> control.</li>
        <li>
          Click to cycle through available themes, or press
          <kbd class="px-1.5 py-0.5 bg-secondary/20 rounded text-xs font-mono">Alt + T</kbd> from any page.
        </li>
      </ol>
      <h3 class="font-bold text-text mt-6 mb-2">Available Themes</h3>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li><strong>Light:</strong> Standard bright theme suited for well-lit workspaces.</li>
        <li>
          <strong>Dark:</strong> Low-glare dark theme to reduce eye strain during night shifts or dim rooms.
        </li>
        <li><strong>Sepia:</strong> Warm tinted palette designed for prolonged data reading.</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
