<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    highlightCode,
    lineNumbers,
    type CodeLanguage,
  } from '@/core/code/highlight';

  let {
    value = $bindable(''),
    language = 'yaml',
    label,
    placeholder = '',
    height = '460px',
    onkeydown,
  }: {
    value?: string;
    language?: CodeLanguage;
    label: string;
    placeholder?: string;
    height?: string;
    onkeydown?: (event: KeyboardEvent) => void;
  } = $props();

  const HIGHLIGHT_MAX_CHARS = 200_000;
  const MAX_LINE_NUMBERS = 20_000;

  let textarea: HTMLTextAreaElement | null = $state(null);
  let highlight: HTMLPreElement | null = $state(null);
  let gutter: HTMLPreElement | null = $state(null);

  const displayValue = $derived(value.replace(/\r\n?/gu, '\n'));
  const lineCount = $derived((displayValue.match(/\n/gu)?.length ?? 0) + 1);
  const numbersAvailable = $derived(lineCount <= MAX_LINE_NUMBERS);
  const numberText = $derived(numbersAvailable ? lineNumbers(lineCount) : '');
  const gutterWidth = $derived(`calc(${String(Math.max(lineCount, 1)).length}ch + 22px)`);
  const tokenLines = $derived(
    displayValue.length > HIGHLIGHT_MAX_CHARS || !numbersAvailable
      ? null
      : highlightCode(displayValue, language),
  );

  onMount(() => {
    syncScroll();
  });

  $effect(() => {
    void value;
    void tokenLines;
    void tick().then(syncScroll);
  });

  function syncScroll(): void {
    const element = textarea;
    if (!element) return;
    if (highlight) {
      highlight.scrollTop = element.scrollTop;
      highlight.scrollLeft = element.scrollLeft;
    }
    if (gutter) gutter.scrollTop = element.scrollTop;
  }

  function handleScroll(): void {
    syncScroll();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (
      event.key === 'Tab' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      insertRaw('  ');
      return;
    }
    onkeydown?.(event);
  }

  function insertRaw(text: string): void {
    const element = textarea;
    if (!element) return;
    element.setRangeText(text, element.selectionStart, element.selectionEnd, 'end');
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.focus();
    syncScroll();
  }

  /** Insert text at the current selection, optionally starting on a new line. */
  export function insertText(text: string, ensureLineBreak = false): void {
    const element = textarea;
    if (!element) return;
    const before = element.value.slice(0, element.selectionStart);
    const needsBreak = ensureLineBreak && before.length > 0 && !before.endsWith('\n');
    insertRaw(`${needsBreak ? '\n' : ''}${text}`);
  }

  export function focus(): void {
    textarea?.focus();
  }
</script>

<div
  class="code-editor"
  class:plain={tokenLines === null}
  class:no-gutter={!numbersAvailable}
  style={`--code-height:${height}`}
>
  {#if numbersAvailable}
    <pre class="gutter" bind:this={gutter} aria-hidden="true" style={`width:${gutterWidth}`}>{numberText}</pre>
  {/if}
  <div class="surface">
    {#if tokenLines}
      <pre class="highlight" bind:this={highlight} aria-hidden="true">{#each tokenLines as tokens, lineIndex}{#each tokens as token}<span class={`tok tok-${token.type}`}>{token.text}</span>{/each}{#if lineIndex < tokenLines.length - 1}<br />{/if}{/each}</pre>
    {/if}
    <textarea
      bind:this={textarea}
      bind:value
      onscroll={handleScroll}
      onkeydown={handleKeydown}
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      wrap="off"
      aria-label={label}
      {placeholder}
    ></textarea>
  </div>
</div>

<style>
  .code-editor {
    display: flex;
    position: relative;
    height: var(--code-height, 460px);
    min-height: 240px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    overflow: hidden;
    resize: vertical;
  }

  .code-editor:focus-within {
    border-color: var(--accent-line);
    box-shadow: 0 0 0 2px rgba(76, 154, 255, 0.14);
  }

  .gutter {
    flex: 0 0 auto;
    margin: 0;
    padding: 8px 8px 28px 10px;
    border-right: 1px solid var(--border-soft);
    background: var(--surface-1);
    color: var(--muted-2);
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-ligatures: none;
    line-height: 1.65;
    text-align: right;
    overflow: hidden;
    user-select: none;
  }

  .surface {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .highlight,
  textarea {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 8px 9px 28px;
    border: 0;
    outline: 0;
    background: transparent;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-ligatures: none;
    font-feature-settings: 'tnum' 1;
    line-height: 1.65;
    tab-size: 2;
    white-space: pre;
    overflow-wrap: normal;
    word-break: normal;
  }

  .highlight {
    color: var(--text);
    overflow: hidden;
    pointer-events: none;
  }

  textarea {
    width: 100%;
    height: 100%;
    color: transparent;
    caret-color: var(--text);
    -webkit-text-fill-color: transparent;
    overflow: auto;
    resize: none;
  }

  textarea::placeholder {
    color: var(--muted-2);
    -webkit-text-fill-color: var(--muted-2);
  }

  textarea::selection {
    background: rgba(76, 154, 255, 0.32);
  }

  .plain textarea {
    color: var(--text);
    -webkit-text-fill-color: var(--text);
  }

  .tok-comment {
    color: var(--muted-2);
  }

  .tok-key {
    color: var(--accent);
  }

  .tok-string {
    color: var(--success);
  }

  .tok-number {
    color: var(--warning);
  }

  .tok-boolean,
  .tok-keyword {
    color: #b9a7ff;
  }

  .tok-variable {
    color: var(--warning);
  }

  .tok-regex {
    color: var(--success);
  }

  .tok-punctuation {
    color: var(--muted);
  }

  .tok-directive {
    color: var(--accent);
  }

  @media (max-width: 980px) {
    .code-editor {
      height: 320px;
    }
  }

  @media (forced-colors: active) {
    .highlight {
      display: none;
    }

    textarea {
      color: CanvasText;
      -webkit-text-fill-color: CanvasText;
    }
  }
</style>
