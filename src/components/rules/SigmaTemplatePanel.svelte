<script lang="ts">
  import { onMount } from 'svelte';
  import LayoutTemplate from 'lucide-svelte/icons/layout-template';
  import X from 'lucide-svelte/icons/x';

  let {
    rule,
    onapply,
    onclose,
  }: {
    rule: string;
    onapply: (text: string) => void;
    onclose: () => void;
  } = $props();

  type TemplateModule = typeof import('@/core/rules/sigma-templates');
  type SigmaTemplate = TemplateModule['SIGMA_TEMPLATES'][number];

  let templateModule: TemplateModule | null = null;
  let ready = $state(false);
  let templates = $state<readonly SigmaTemplate[]>([]);
  let loadError = $state<string | null>(null);
  let selectedId = $state('');
  let confirming = $state(false);
  let notice = $state<string | null>(null);
  let previewId = $state(newRuleId());
  let previewDate = $state(today());

  const selected = $derived(templates.find((template) => template.id === selectedId) ?? null);

  const preview = $derived.by((): string | null => {
    if (!templateModule || !selected) return null;
    try {
      return templateModule.instantiateSigmaTemplate(selected.id, {
        id: previewId,
        date: previewDate,
      });
    } catch {
      return null;
    }
  });

  const hasEditorContent = $derived(rule.trim().length > 0);

  onMount(() => {
    void (async () => {
      try {
        templateModule = await import('@/core/rules/sigma-templates');
        templates = templateModule.SIGMA_TEMPLATES;
        selectedId = templates[0]?.id ?? '';
        ready = true;
      } catch (caught) {
        loadError = caught instanceof Error ? caught.message : String(caught);
      }
    })();
  });

  function today(): string {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function newRuleId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function select(templateId: string): void {
    selectedId = templateId;
    confirming = false;
    notice = null;
  }

  function requestApply(): void {
    if (!preview) return;
    if (hasEditorContent) {
      confirming = true;
      notice = null;
      return;
    }
    commit();
  }

  function commit(): void {
    if (!templateModule || !selected) return;
    const text = templateModule.instantiateSigmaTemplate(selected.id, {
      id: newRuleId(),
      date: today(),
    });
    onapply(text);
    confirming = false;
    notice = 'Template written to the editor. Replace sample values, then validate and test it.';
  }
</script>

<section class="panel template-panel">
  <div class="panel-head">
    <span class="panel-title">
      <LayoutTemplate size={13} strokeWidth={1.9} aria-hidden="true" /> Sigma templates
    </span>
    <span class="faint head-note">
      Complete starter rules for common log sources. Every value is a placeholder; adapt it before use.
    </span>
    <button type="button" class="btn btn-ghost btn-sm close" title="Close templates" onclick={onclose}>
      <X size={12} strokeWidth={1.9} aria-hidden="true" /> Close
    </button>
  </div>

  <div class="template-body">
    {#if loadError}
      <div class="inline-error">Could not load templates: {loadError}</div>
    {:else if !ready}
      <div class="faint">Loading templates…</div>
    {:else}
      <div class="template-grid" role="list">
        {#each templates as template (template.id)}
          <button
            type="button"
            class="template-card"
            class:active={template.id === selectedId}
            aria-pressed={template.id === selectedId}
            onclick={() => select(template.id)}
          >
            <span class="template-name">{template.name}</span>
            <span class="template-source mono">{template.logsource}</span>
          </button>
        {/each}
      </div>

      {#if selected && preview}
        <div class="preview-head">
          <span class="section-title">{selected.name}</span>
          <span class="faint template-summary">{selected.summary}</span>
        </div>
        <pre class="yaml-preview">{preview}</pre>
        <p class="preview-note">
          Preview uses a sample id and today's date. Writing the template generates a fresh id.
          Detection values, paths, ports, and tags are examples, not environment-specific truth.
        </p>
      {:else if selected}
        <div class="inline-error">The selected template could not be rendered.</div>
      {/if}

      {#if confirming}
        <div class="confirm" role="alert">
          <span>
            The editor already has content. Writing this template replaces the entire rule, including
            any edits made since this panel opened.
          </span>
          <div class="confirm-actions">
            <button type="button" class="btn btn-danger btn-sm" onclick={commit}>
              Replace editor
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => (confirming = false)}>
              Cancel
            </button>
          </div>
        </div>
      {/if}

      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          onclick={requestApply}
          disabled={!preview || !selected}
        >
          {hasEditorContent ? 'Replace editor…' : 'Write to editor'}
        </button>
        {#if notice}
          <span class="notice">{notice}</span>
        {:else}
          <span class="faint hint">
            Templates start a new rule; they do not read the current editor into the form.
          </span>
        {/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .template-panel {
    margin-bottom: 14px;
  }

  .head-note {
    flex: 1;
    min-width: 0;
    font-size: 10px;
  }

  .close {
    flex: 0 0 auto;
  }

  .template-body {
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 12px;
  }

  .inline-error {
    border: 1px solid rgba(224, 108, 108, 0.34);
    border-radius: var(--radius-sm);
    background: var(--danger-soft);
    color: #f0a3a3;
    padding: 7px 9px;
    font-size: 11.5px;
  }

  .template-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 7px;
  }

  .template-card {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    padding: 7px 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--muted);
    text-align: left;
  }

  .template-card:hover {
    border-color: var(--accent-line);
  }

  .template-card.active {
    border-color: var(--accent-line);
    background: var(--accent-soft);
  }

  .template-name {
    color: var(--text);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.35;
  }

  .template-source {
    color: var(--muted-2);
    font-size: 9.5px;
  }

  .preview-head {
    display: flex;
    align-items: baseline;
    gap: 9px;
    flex-wrap: wrap;
  }

  .section-title {
    color: var(--text);
    font-size: 10px;
    font-weight: 600;
  }

  .template-summary {
    flex: 1;
    min-width: 180px;
    font-size: 10px;
    line-height: 1.45;
  }

  .yaml-preview {
    max-height: 320px;
    margin: 0;
    padding: 8px 9px;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-1, rgba(0, 0, 0, 0.18));
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.5;
    white-space: pre;
  }

  .preview-note {
    margin: 0;
    color: var(--muted-2);
    font-size: 10.5px;
    line-height: 1.5;
  }

  .confirm {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border: 1px solid rgba(216, 166, 87, 0.34);
    border-radius: var(--radius-sm);
    background: var(--warning-soft);
    color: var(--warning);
    font-size: 11px;
  }

  .confirm > span {
    flex: 1;
    min-width: 220px;
  }

  .confirm-actions {
    display: flex;
    gap: 6px;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .notice {
    color: var(--success, #7ac28a);
    font-size: 10.5px;
  }

  .hint {
    font-size: 10px;
  }

  @media (max-width: 980px) {
    .template-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 620px) {
    .template-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
