<script lang="ts">
  /* global HTMLDivElement, URL */
  import { onDestroy, onMount } from "svelte";
  import { fetchWithTimeout } from "../utils/http.js";

  let { onClose }: { onClose: () => void } = $props();

  /** The instructions are a static file beside the app, so agents can fetch them too. */
  const instructionsUrl = new URL("agent-instructions.md", document.baseURI).href;

  let markdown = $state("");
  let loadError = $state<string | null>(null);
  let copied = $state<"instructions" | "url" | null>(null);
  let copyError = $state<string | null>(null);
  let panel = $state<HTMLDivElement | null>(null);
  let resetCopyTimer: ReturnType<typeof setTimeout> | null = null;

  async function loadInstructions(): Promise<void> {
    try {
      const response = await fetchWithTimeout(instructionsUrl);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      markdown = await response.text();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      loadError = `Could not load the agent instructions: ${message}`;
    }
  }

  onMount(() => {
    panel?.focus();
    void loadInstructions();
  });

  onDestroy(() => {
    if (resetCopyTimer !== null) {
      clearTimeout(resetCopyTimer);
    }
  });

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      onClose();
    }
  }

  async function copy(text: string, what: "instructions" | "url"): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied = what;
      copyError = null;
      if (resetCopyTimer !== null) {
        clearTimeout(resetCopyTimer);
      }
      resetCopyTimer = setTimeout(() => {
        copied = null;
        resetCopyTimer = null;
      }, 2000);
    } catch (error) {
      console.error("Failed to copy the agent instructions:", error);
      copyError =
        "Failed to copy to the clipboard. Please select the text and copy it manually.";
    }
  }

  function copyInstructions(): void {
    if (markdown) {
      void copy(markdown, "instructions");
    }
  }

  function copyUrl(): void {
    void copy(instructionsUrl, "url");
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div
  class="agent-instructions-overlay"
  role="dialog"
  aria-modal="true"
  aria-label="Agent instructions"
>
  <div class="agent-instructions-panel" bind:this={panel} tabindex="-1">
    <div class="agent-instructions-header">
      <h2>Agent instructions</h2>
      <button
        type="button"
        class="agent-instructions-close"
        onclick={onClose}
        aria-label="Close agent instructions">×</button
      >
    </div>

    <div class="agent-instructions-toolbar">
      <label class="agent-instructions-url">
        <span>Markdown URL</span>
        <input
          type="text"
          readonly
          value={instructionsUrl}
          aria-label="Markdown URL"
          onfocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        class="agent-instructions-button agent-instructions-button-secondary"
        onclick={copyUrl}
        aria-label="Copy markdown URL"
      >
        {copied === "url" ? "Copied!" : "Copy URL"}
      </button>
      <button
        type="button"
        class="agent-instructions-button agent-instructions-button-primary"
        onclick={copyInstructions}
        disabled={!markdown}
        aria-label="Copy agent instructions"
      >
        {copied === "instructions" ? "Copied!" : "Copy instructions"}
      </button>
    </div>

    {#if copyError}
      <p class="agent-instructions-message agent-instructions-error" role="alert">
        {copyError}
      </p>
    {/if}

    <div class="agent-instructions-body">
      {#if loadError}
        <p class="agent-instructions-message agent-instructions-error" role="alert">
          {loadError}
        </p>
      {:else if markdown}
        <pre class="agent-instructions-markdown">{markdown}</pre>
      {:else}
        <p class="agent-instructions-message" role="status">
          Loading instructions…
        </p>
      {/if}
    </div>
  </div>
</div>

<style>
  .agent-instructions-overlay {
    position: fixed;
    inset: 0;
    z-index: 10000;
    display: flex;
    background: rgba(0, 0, 0, 0.5);
  }

  .agent-instructions-panel {
    display: flex;
    flex-direction: column;
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    padding: clamp(0.75rem, 2vw, 1.5rem);
    background: #ffffff;
    color: #111827;
    box-sizing: border-box;
    overflow: hidden;
  }

  .agent-instructions-panel:focus {
    outline: none;
  }

  :global([data-theme="dark"]) .agent-instructions-panel {
    background: #1d232a;
    color: #f9fafb;
  }

  .agent-instructions-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.75rem;
    flex-shrink: 0;
  }

  .agent-instructions-header h2 {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 700;
  }

  .agent-instructions-close {
    background: none;
    border: none;
    font-size: 2rem;
    line-height: 1;
    cursor: pointer;
    padding: 0;
    width: 2rem;
    height: 2rem;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #6b7280;
  }

  .agent-instructions-close:hover {
    color: #111827;
  }

  :global([data-theme="dark"]) .agent-instructions-close {
    color: #9ca3af;
  }

  :global([data-theme="dark"]) .agent-instructions-close:hover {
    color: #f9fafb;
  }

  .agent-instructions-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    flex-shrink: 0;
  }

  .agent-instructions-url {
    flex: 1 1 16rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.8125rem;
    color: #4b5563;
  }

  :global([data-theme="dark"]) .agent-instructions-url {
    color: #9ca3af;
  }

  .agent-instructions-url input {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    min-height: 2.5rem;
    padding: 0.35rem 0.5rem;
    border: 1px solid #d1d5db;
    border-radius: 0.375rem;
    background: #f9fafb;
    color: #111827;
    font-family: monospace;
    font-size: 0.875rem;
  }

  :global([data-theme="dark"]) .agent-instructions-url input {
    background: #111827;
    border-color: #4b5563;
    color: #e5e7eb;
  }

  .agent-instructions-button {
    padding: 0.5rem 1rem;
    border: none;
    border-radius: 0.375rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.2s;
    min-height: 2.5rem;
  }

  .agent-instructions-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .agent-instructions-button-primary {
    background-color: #087bc4;
    color: white;
  }

  .agent-instructions-button-primary:hover:not(:disabled) {
    background-color: #0669a3;
  }

  .agent-instructions-button-secondary {
    background-color: #e5e7eb;
    color: #111827;
  }

  .agent-instructions-button-secondary:hover:not(:disabled) {
    background-color: #d1d5db;
  }

  :global([data-theme="dark"]) .agent-instructions-button-secondary {
    background-color: #374151;
    color: #f9fafb;
  }

  :global([data-theme="dark"]) .agent-instructions-button-secondary:hover:not(:disabled) {
    background-color: #4b5563;
  }

  .agent-instructions-message {
    margin: 0;
    padding: 0.75rem;
    font-size: 0.875rem;
  }

  .agent-instructions-error {
    color: #991b1b;
  }

  :global([data-theme="dark"]) .agent-instructions-error {
    color: #fca5a5;
  }

  .agent-instructions-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    border: 1px solid #e5e7eb;
    border-radius: 0.375rem;
    background: #f9fafb;
  }

  :global([data-theme="dark"]) .agent-instructions-body {
    background: #111827;
    border-color: #374151;
  }

  .agent-instructions-markdown {
    margin: 0;
    padding: 0.75rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.8125rem;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: #111827;
  }

  :global([data-theme="dark"]) .agent-instructions-markdown {
    color: #e5e7eb;
  }
</style>
