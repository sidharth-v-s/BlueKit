<script lang="ts">
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import CircleCheck from 'lucide-svelte/icons/circle-check';
  import AlignLeft from 'lucide-svelte/icons/align-left';
  import BookOpen from 'lucide-svelte/icons/book-open';
  import Eraser from 'lucide-svelte/icons/eraser';
  import FileText from 'lucide-svelte/icons/file-text';
  import GitBranch from 'lucide-svelte/icons/git-branch';
  import Hammer from 'lucide-svelte/icons/hammer';
  import Info from 'lucide-svelte/icons/info';
  import LayoutTemplate from 'lucide-svelte/icons/layout-template';
  import LoaderCircle from 'lucide-svelte/icons/loader-circle';
  import Play from 'lucide-svelte/icons/play';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import SlidersHorizontal from 'lucide-svelte/icons/sliders-horizontal';
  import Tag from 'lucide-svelte/icons/tag';
  import TriangleAlert from 'lucide-svelte/icons/triangle-alert';
  import Upload from 'lucide-svelte/icons/upload';
  import CodeEditor from '@/components/code/CodeEditor.svelte';
  import RuleLibraryPanel from '@/components/rules/RuleLibraryPanel.svelte';
  import SigmaAttackTagPicker from '@/components/rules/SigmaAttackTagPicker.svelte';
  import SigmaBuilderPanel from '@/components/rules/SigmaBuilderPanel.svelte';
  import SigmaCapabilityPanel from '@/components/rules/SigmaCapabilityPanel.svelte';
  import SigmaConditionPanel from '@/components/rules/SigmaConditionPanel.svelte';
  import SigmaMetadataPanel from '@/components/rules/SigmaMetadataPanel.svelte';
  import SigmaReferencePanel from '@/components/rules/SigmaReferencePanel.svelte';
  import SigmaTemplatePanel from '@/components/rules/SigmaTemplatePanel.svelte';
  import { ui } from '@/app/ui.svelte';
  import { SIGMA_MAX_INPUT_BYTES, SIGMA_SCHEMA_SOURCE } from '@/core/rules/sigma-meta';
  import { SIGMA_SNIPPETS } from '@/core/rules/sigma-snippets';
  import type { RuleRecord } from '@/core/rules/library';
  import type { SigmaIssue, SigmaRuleSummary, SigmaValidationReport } from '@/core/rules/sigma';
  import type { SigmaTestResult } from '@/core/rules/sigma-evaluator';

  const EXAMPLE_RULE = `title: Suspicious PowerShell Encoded Command
id: 3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d
status: experimental
description: Detects PowerShell launched with an encoded command argument.
author: BlueKit example
date: 2026-11-21
logsource:
  product: windows
  category: process_creation
detection:
  selection_image:
    Image|endswith: '\\powershell.exe'
  selection_command:
    CommandLine|contains:
      - ' -enc '
      - ' -encodedcommand '
  condition: selection_image and selection_command
fields:
  - CommandLine
  - ParentImage
falsepositives:
  - Legitimate administrative scripts
level: medium
tags:
  - attack.execution
  - attack.t1059.001
`;

  const EXAMPLE_EVENTS = `[
  {
    "EventID": 1,
    "Image": "C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe",
    "CommandLine": "powershell.exe -NoProfile -enc SQBFAFgA",
    "ParentImage": "C:\\\\Windows\\\\explorer.exe"
  },
  {
    "EventID": 1,
    "Image": "C:\\\\Windows\\\\System32\\\\notepad.exe",
    "CommandLine": "notepad.exe C:\\\\notes.txt",
    "ParentImage": "C:\\\\Windows\\\\explorer.exe"
  }
]`;

  const EXAMPLE_FIXTURES = `{
  "format": "bluekit.sigma.fixtures",
  "cases": [
    {
      "name": "Encoded PowerShell",
      "expect": "match",
      "event": {
        "EventID": 1,
        "Image": "C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe",
        "CommandLine": "powershell.exe -NoProfile -enc SQBFAFgA",
        "ParentImage": "C:\\\\Windows\\\\explorer.exe"
      }
    },
    {
      "name": "Notepad",
      "expect": "no-match",
      "event": {
        "EventID": 1,
        "Image": "C:\\\\Windows\\\\System32\\\\notepad.exe",
        "CommandLine": "notepad.exe C:\\\\notes.txt",
        "ParentImage": "C:\\\\Windows\\\\explorer.exe"
      }
    }
  ]
}`;

  const SIGMA_EDITOR_PLACEHOLDER = `title: Example rule
logsource:
  product: windows
detection:
  selection:
    EventID: 4688
  condition: selection`;

  let rule = $state(EXAMPLE_RULE);
  let report = $state<SigmaValidationReport | null>(null);
  let error = $state<string | null>(null);
  let validating = $state(false);
  let fileInput: HTMLInputElement | null = $state(null);
  let currentRecordId = $state<string | null>(null);

  let eventsText = $state('');
  let testResult = $state<SigmaTestResult | null>(null);
  let testError = $state<string | null>(null);
  let testing = $state(false);
  let builderOpen = $state(false);
  let capabilityOpen = $state(false);
  let templatesOpen = $state(false);
  let metadataOpen = $state(false);
  let conditionOpen = $state(false);
  let attackOpen = $state(false);
  let referenceOpen = $state(false);
  let formatting = $state(false);
  let editor = $state<{
    insertText: (text: string, ensureLineBreak?: boolean) => void;
    focus: () => void;
  } | null>(null);

  const byteLength = $derived(new TextEncoder().encode(rule).byteLength);
  const overLimit = $derived(byteLength > SIGMA_MAX_INPUT_BYTES);
  const eventBytes = $derived(new TextEncoder().encode(eventsText).byteLength);
  const status = $derived(report === null ? 'idle' : report.valid ? 'valid' : 'invalid');
  const summary = $derived(report?.summary ?? null);

  $effect(() => {
    // A result belongs to the exact rule and event text that produced it.
    void rule;
    void eventsText;
    testResult = null;
    testError = null;
  });

  function handleKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void validate();
    }
  }

  async function validate(): Promise<void> {
    if (validating) return;
    error = null;
    if (rule.trim().length === 0) {
      report = null;
      error = 'The rule editor is empty.';
      return;
    }
    if (overLimit) {
      report = null;
      error = `The rule exceeds the ${SIGMA_MAX_INPUT_BYTES / 1024} KiB validation limit.`;
      return;
    }

    validating = true;
    const snapshot = rule;
    try {
      // Ajv, ajv-formats, and the vendored schema stay out of the initial bundle.
      const { validateSigmaRule } = await import('@/core/rules/sigma');
      const next = validateSigmaRule(snapshot);
      if (rule === snapshot) report = next;
    } catch (caught) {
      report = null;
      error = caught instanceof Error ? caught.message : String(caught);
    } finally {
      validating = false;
    }
  }

  function loadExample(): void {
    rule = EXAMPLE_RULE;
    currentRecordId = null;
    report = null;
    error = null;
  }

  async function formatRule(): Promise<void> {
    if (formatting || overLimit || rule.trim().length === 0) return;
    formatting = true;
    try {
      // The yaml Document parser stays out of the initial bundle.
      const { formatSigmaRule } = await import('@/core/rules/sigma-edit');
      const next = formatSigmaRule(rule);
      if (next === rule) {
        ui.toast('The rule is already formatted.', 'info');
        return;
      }
      rule = next;
      report = null;
      error = null;
      ui.toast('Formatted YAML. Detection blocks and comments are preserved.', 'success');
    } catch (caught) {
      ui.toast(caught instanceof Error ? caught.message : String(caught), 'danger');
    } finally {
      formatting = false;
    }
  }

  function applyBuilder(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function applyTemplate(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function insertSnippet(text: string): void {
    editor?.insertText(text, true);
  }

  function applyMetadata(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function applyCondition(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function applyTags(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function applyReference(text: string): void {
    rule = text;
    report = null;
    error = null;
  }

  function clear(): void {
    rule = '';
    currentRecordId = null;
    report = null;
    error = null;
  }

  function newRule(): void {
    clear();
    ui.toast('Started a new unsaved rule.', 'info');
  }

  function loadRecord(record: RuleRecord): void {
    rule = record.content;
    currentRecordId = record.id;
    report = null;
    error = null;
    testResult = null;
    testError = null;
  }

  function handleSaved(record: RuleRecord): void {
    currentRecordId = record.id;
  }

  function handleDeletedRecord(id: string): void {
    if (currentRecordId === id) currentRecordId = null;
  }

  async function openFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > SIGMA_MAX_INPUT_BYTES) {
      ui.toast(`Rule files are capped at ${SIGMA_MAX_INPUT_BYTES / 1024} KiB.`, 'warning');
      return;
    }
    rule = await file.text();
    currentRecordId = null;
    report = null;
    error = null;
  }

  function loadExampleEvents(): void {
    eventsText = EXAMPLE_EVENTS;
  }

  function loadExampleFixtures(): void {
    eventsText = EXAMPLE_FIXTURES;
  }

  function handleEventsKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void runLocalTest();
    }
  }

  async function runLocalTest(): Promise<void> {
    if (testing) return;
    testError = null;
    if (eventsText.trim().length === 0) {
      testResult = null;
      testError = 'Paste one JSON event or an array of events first.';
      return;
    }

    testing = true;
    const ruleSnapshot = rule;
    const eventsSnapshot = eventsText;
    try {
      // The subset evaluator is loaded on demand, alongside the yaml parser.
      const { runSigmaLocalTest } = await import('@/core/rules/sigma-evaluator');
      const next = runSigmaLocalTest(ruleSnapshot, eventsSnapshot);
      if (rule === ruleSnapshot && eventsText === eventsSnapshot) testResult = next;
    } catch (caught) {
      testResult = null;
      testError = caught instanceof Error ? caught.message : String(caught);
    } finally {
      testing = false;
    }
  }

  function logsourceText(logsource: NonNullable<SigmaRuleSummary['logsource']>): string {
    return ['product', 'category', 'service']
      .map((key) => logsource[key as 'product' | 'category' | 'service'])
      .filter((value): value is string => Boolean(value))
      .join(' · ') || 'unspecified';
  }

  function issueLabel(issue: SigmaIssue): string {
    return issue.layer === 'yaml' ? 'YAML' : 'Schema';
  }
</script>

<div class="page rule-studio">
  <header class="page-head">
    <div class="head-copy">
      <div class="eyebrow">Rule Studio · Phase 4</div>
      <h1>Sigma validation</h1>
      <p class="lede">
        Check Sigma rule syntax and structure against the vendored official schema, offline. Validation
        is shape checking: it does not test detection logic, run a rule, or judge detection quality.
      </p>
    </div>
    <div class="head-meta">
      <ShieldCheck size={15} strokeWidth={1.8} aria-hidden="true" />
      <span class="mono">1 MiB</span>
      <span class="faint">rule cap</span>
    </div>
  </header>

  <div class="workspace">
    <section class="panel editor-panel">
      <div class="panel-head">
        <span class="panel-title">Rule editor</span>
        <input
          class="file-input"
          type="file"
          accept=".yml,.yaml,text/yaml,application/yaml,text/plain"
          bind:this={fileInput}
          onchange={openFile}
          aria-label="Open a Sigma rule file"
        />
        <div class="head-actions">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={builderOpen}
            onclick={() => (builderOpen = !builderOpen)}
            title="Build a new rule from common patterns"
          >
            <Hammer size={12} strokeWidth={1.9} aria-hidden="true" /> Builder
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={templatesOpen}
            onclick={() => (templatesOpen = !templatesOpen)}
            title="Start from a format-specific template"
          >
            <LayoutTemplate size={12} strokeWidth={1.9} aria-hidden="true" /> Templates
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={metadataOpen}
            onclick={() => (metadataOpen = !metadataOpen)}
          >
            <SlidersHorizontal size={12} strokeWidth={1.9} aria-hidden="true" /> Metadata
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={conditionOpen}
            onclick={() => (conditionOpen = !conditionOpen)}
          >
            <GitBranch size={12} strokeWidth={1.9} aria-hidden="true" /> Condition
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={attackOpen}
            onclick={() => (attackOpen = !attackOpen)}
          >
            <Tag size={12} strokeWidth={1.9} aria-hidden="true" /> ATT&amp;CK
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={referenceOpen}
            onclick={() => (referenceOpen = !referenceOpen)}
          >
            <BookOpen size={12} strokeWidth={1.9} aria-hidden="true" /> Reference
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            onclick={() => void formatRule()}
            disabled={formatting || overLimit || rule.trim().length === 0}
            title="Normalize YAML indentation while keeping detection and comments"
          >
            <AlignLeft size={12} strokeWidth={1.9} aria-hidden="true" />
            {formatting ? 'Formatting…' : 'Format'}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" onclick={() => fileInput?.click()}>
            <Upload size={12} strokeWidth={1.9} aria-hidden="true" /> Open file
          </button>
          <button type="button" class="btn btn-ghost btn-sm" onclick={loadExample}>
            <FileText size={12} strokeWidth={1.9} aria-hidden="true" /> Example
          </button>
        </div>
      </div>

      <div class="editor-body">
        <CodeEditor
          bind:this={editor}
          bind:value={rule}
          language="yaml"
          label="Sigma rule YAML"
          placeholder={SIGMA_EDITOR_PLACEHOLDER}
          onkeydown={handleKeydown}
        />

        <div class="snippet-row" aria-label="Sigma snippets">
          <span class="snippet-label">Insert</span>
          {#each SIGMA_SNIPPETS as snippet (snippet.id)}
            <button
              type="button"
              class="snippet"
              title={snippet.description}
              onclick={() => insertSnippet(snippet.text)}
            >
              {snippet.label}
            </button>
          {/each}
        </div>

        {#if error}
          <div class="inline-error">{error}</div>
        {/if}

        <div class="input-actions">
          <button type="button" class="btn btn-primary" onclick={() => void validate()} disabled={validating || overLimit}>
            {#if validating}
              <LoaderCircle size={14} strokeWidth={2} class="spin" aria-hidden="true" />
              Validating…
            {:else}
              <Play size={14} strokeWidth={1.9} aria-hidden="true" />
              Validate rule
            {/if}
          </button>
          <button type="button" class="btn btn-ghost" onclick={clear} disabled={rule.length === 0 && !report}>
            <Eraser size={13} strokeWidth={1.8} aria-hidden="true" />
            Clear
          </button>
          <span class="kbd-hint faint">Ctrl Enter to validate</span>
          <span class="size-hint mono" class:over={overLimit}>
            {byteLength.toLocaleString()} B / {SIGMA_MAX_INPUT_BYTES / 1024} KiB
          </span>
        </div>

        <div class="capability-strip">
          <Info size={12} strokeWidth={1.9} aria-hidden="true" />
          <span>
            Author, validate, test the documented subset, and export Sigma YAML. No conversion
            engine is bundled.
          </span>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-expanded={capabilityOpen}
            onclick={() => (capabilityOpen = !capabilityOpen)}
          >
            Capabilities
          </button>
        </div>
      </div>
    </section>

    <section class="panel report-panel">
      <div class="panel-head">
        <span class="panel-title">Validation report</span>
        {#if status === 'valid'}
          <span class="badge badge-success badge-dot">Schema valid</span>
        {:else if status === 'invalid'}
          <span class="badge badge-danger badge-dot">Issues found</span>
        {:else}
          <span class="badge badge-muted">Not validated</span>
        {/if}
      </div>

      {#if report === null}
        <div class="empty">
          <ShieldCheck size={22} strokeWidth={1.4} aria-hidden="true" />
          <span>No report yet.</span>
          <span class="faint">Validate the rule to check YAML and the Sigma schema.</span>
        </div>
      {:else}
        <div class="report-body">
          <div class="summary-grid">
            <div class="summary-item">
              <span class="summary-label">YAML</span>
              <span class="summary-value mono">{report.issues.some((issue) => issue.layer === 'yaml') ? 'invalid' : 'parsed'}</span>
            </div>
            <div class="summary-item">
              <span class="summary-label">Schema</span>
              <span class="summary-value mono">{report.schemaValid ? 'valid' : 'invalid'}</span>
            </div>
            <div class="summary-item">
              <span class="summary-label">Issues</span>
              <span class="summary-value mono">{report.issues.length}</span>
            </div>
            <div class="summary-item">
              <span class="summary-label">Warnings</span>
              <span class="summary-value mono">{report.warnings.length}</span>
            </div>
          </div>

          {#if report.valid}
            <div class="verdict valid">
              <CircleCheck size={15} strokeWidth={1.9} aria-hidden="true" />
              <div>
                <strong>Valid against the Sigma detection schema.</strong>
                <p>
                  The rule matches the schema's required fields and shapes. That says nothing about the
                  quality of the detection or whether it will fire on real telemetry.
                </p>
              </div>
            </div>
          {:else}
            <div class="verdict invalid">
              <CircleAlert size={15} strokeWidth={1.9} aria-hidden="true" />
              <div>
                <strong>{report.issues.length} issue{report.issues.length === 1 ? '' : 's'} found.</strong>
                <p>Fix each issue at its layer. YAML errors hide schema results; resolve them first.</p>
              </div>
            </div>
          {/if}

          {#if report.issues.length > 0}
            <div class="issue-list">
              {#each report.issues as issue, index (issue.layer + '\u0000' + issue.path + '\u0000' + index)}
                <div class="issue">
                  <span class="layer" class:yaml={issue.layer === 'yaml'}>{issueLabel(issue)}</span>
                  <div class="issue-copy">
                    <span class="issue-path mono">{issue.path}</span>
                    <span class="issue-message">{issue.message}</span>
                    {#if issue.keyword}
                      <span class="issue-keyword mono">keyword: {issue.keyword}</span>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}

          {#if report.warnings.length > 0}
            <div class="warnings">
              {#each report.warnings as warning}
                <div class="warning">
                  <TriangleAlert size={13} strokeWidth={1.9} aria-hidden="true" />
                  <span>{warning}</span>
                </div>
              {/each}
            </div>
          {/if}

          {#if summary}
            <div class="summary-block">
              <div class="summary-title">Rule summary</div>
              <dl class="summary-dl">
                <dt>Title</dt>
                <dd>{summary.title ?? '—'}</dd>
                <dt>ID</dt>
                <dd class="mono">{summary.id ?? '—'}</dd>
                <dt>Status</dt>
                <dd>{summary.status ?? '—'}</dd>
                <dt>Level</dt>
                <dd>{summary.level ?? '—'}</dd>
                <dt>Author</dt>
                <dd>{summary.author ?? '—'}</dd>
                <dt>Logsource</dt>
                <dd class="mono">{summary.logsource ? logsourceText(summary.logsource) : '—'}</dd>
                <dt>Condition</dt>
                <dd class="mono condition">{summary.condition ?? '—'}</dd>
                <dt>Selections</dt>
                <dd class="mono">{summary.detectionKeys.length > 0 ? summary.detectionKeys.join(', ') : '—'}</dd>
              </dl>
              {#if summary.tags.length > 0}
                <div class="tag-row">
                  {#each summary.tags as tag}
                    <span class="tag mono">{tag}</span>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </section>
  </div>

  {#if capabilityOpen}
    <SigmaCapabilityPanel onclose={() => (capabilityOpen = false)} />
  {/if}

  {#if templatesOpen}
    <SigmaTemplatePanel
      {rule}
      onapply={applyTemplate}
      onclose={() => (templatesOpen = false)}
    />
  {/if}

  {#if builderOpen}
    <SigmaBuilderPanel
      {rule}
      onapply={applyBuilder}
      onclose={() => (builderOpen = false)}
    />
  {/if}

  {#if metadataOpen}
    <SigmaMetadataPanel
      {rule}
      onapply={applyMetadata}
      onclose={() => (metadataOpen = false)}
    />
  {/if}

  {#if conditionOpen}
    <SigmaConditionPanel
      {rule}
      onapply={applyCondition}
      onclose={() => (conditionOpen = false)}
    />
  {/if}

  {#if attackOpen}
    <SigmaAttackTagPicker
      {rule}
      onapply={applyTags}
      onclose={() => (attackOpen = false)}
    />
  {/if}

  {#if referenceOpen}
    <SigmaReferencePanel
      {rule}
      onapply={applyReference}
      onclose={() => (referenceOpen = false)}
    />
  {/if}

  <RuleLibraryPanel
    {rule}
    {currentRecordId}
    onload={loadRecord}
    onsaved={handleSaved}
    onnew={newRule}
    ondelete={handleDeletedRecord}
  />

  <section class="panel test-panel">
    <div class="panel-head">
      <span class="panel-title">Local test · documented subset</span>
      <div class="head-actions">
        <button type="button" class="btn btn-ghost btn-sm" onclick={loadExampleEvents}>
          <FileText size={12} strokeWidth={1.9} aria-hidden="true" /> Example events
        </button>
        <button type="button" class="btn btn-ghost btn-sm" onclick={loadExampleFixtures}>
          <FileText size={12} strokeWidth={1.9} aria-hidden="true" /> Example fixtures
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          onclick={() => (eventsText = '')}
          disabled={eventsText.length === 0}
        >
          <Eraser size={12} strokeWidth={1.9} aria-hidden="true" /> Clear
        </button>
      </div>
    </div>

    <div class="test-body">
      <div class="test-input">
        <p class="mode-note">
          Paste one JSON event, an array of events, or a labelled fixture file. Up to 500 events or
          cases and 2 MiB. `logsource` is metadata only: events are not routed, enriched, or replayed.
        </p>
        <p class="mode-note fixture-hint">
          Fixtures use <span class="mono">{'{ "format": "bluekit.sigma.fixtures", "cases": [...] }'}</span>.
          Each case has <span class="mono">name</span> (optional), <span class="mono">expect</span>
          (<span class="mono">match</span> or <span class="mono">no-match</span>), and an
          <span class="mono">event</span> object.
        </p>
        <textarea
          class="textarea mono events-textarea"
          bind:value={eventsText}
          onkeydown={handleEventsKeydown}
          spellcheck="false"
          aria-label="JSON sample events"
          placeholder={'[\n  { "EventID": 1, "Image": "C:\\\\Windows\\\\powershell.exe", "CommandLine": "powershell.exe -enc SQBFAFgA" }\n]'}
        ></textarea>
        <div class="input-actions">
          <button type="button" class="btn btn-primary" onclick={() => void runLocalTest()} disabled={testing}>
            {#if testing}
              <LoaderCircle size={14} strokeWidth={2} class="spin" aria-hidden="true" />
              Running…
            {:else}
              <Play size={14} strokeWidth={1.9} aria-hidden="true" />
              Run local test
            {/if}
          </button>
          <span class="kbd-hint faint">Ctrl Enter to run</span>
          <span class="size-hint mono">{eventBytes.toLocaleString()} B / 2 MiB</span>
        </div>
        {#if testError}
          <div class="inline-error">{testError}</div>
        {/if}
      </div>

      <div class="test-output">
        {#if testResult === null}
          <div class="empty compact">
            <Play size={19} strokeWidth={1.4} aria-hidden="true" />
            <span>No local test yet.</span>
            <span class="faint">Results are authoring feedback, not detection verification.</span>
          </div>
        {:else if !testResult.ok}
          <div class="verdict invalid">
            <CircleAlert size={15} strokeWidth={1.9} aria-hidden="true" />
            <div>
              <strong>The local test could not run.</strong>
              <p>{testResult.error}</p>
            </div>
          </div>
          {#if testResult.unsupported.length > 0}
            <div class="unsupported-list">
              {#each testResult.unsupported as item, index (item.feature + item.location + index)}
                <div class="unsupported">
                  <span class="feature mono">{item.feature}</span>
                  <span class="issue-message">{item.message}</span>
                  <span class="issue-path mono">{item.location}</span>
                </div>
              {/each}
            </div>
          {/if}
        {:else}
          {#if testResult.mode === 'fixtures'}
            <div
              class="verdict"
              class:valid={testResult.expectations.failed === 0}
              class:invalid={testResult.expectations.failed > 0}
            >
              {#if testResult.expectations.failed === 0}
                <CircleCheck size={15} strokeWidth={1.9} aria-hidden="true" />
                <div>
                  <strong>All fixture expectations matched.</strong>
                  <p>
                    {testResult.expectations.passed} labelled cases matched their expected result under
                    the documented subset. Author-supplied labels still are not a correctness proof.
                  </p>
                </div>
              {:else}
                <CircleAlert size={15} strokeWidth={1.9} aria-hidden="true" />
                <div>
                  <strong>
                    {testResult.expectations.failed} of {testResult.expectations.total} fixture
                    expectations did not match.
                  </strong>
                  <p>
                    Review the rule and the sample; the local test does not decide which one is wrong.
                  </p>
                </div>
              {/if}
            </div>
          {/if}

          <div class="summary-grid test-summary" class:four={testResult.mode === 'fixtures'}>
            {#if testResult.mode === 'fixtures'}
              <div class="summary-item">
                <span class="summary-value mono">
                  {testResult.expectations.passed} / {testResult.expectations.total}
                </span>
                <span class="summary-label">Expectations met</span>
              </div>
            {/if}
            <div class="summary-item">
              <span class="summary-value mono">{testResult.matchedCount} / {testResult.eventCount}</span>
              <span class="summary-label">Matched events</span>
            </div>
            <div class="summary-item">
              <span class="summary-value mono">{testResult.selections.length}</span>
              <span class="summary-label">Selections</span>
            </div>
            <div class="summary-item">
              <span class="summary-value mono">{testResult.evaluator}</span>
              <span class="summary-label">Evaluator</span>
            </div>
          </div>

          <div class="test-condition mono" title="Detection condition used for this run">
            {testResult.condition}
          </div>

          <div class="event-list">
            <div class="event-row event-head" class:fixtures={testResult.mode === 'fixtures'}>
              <span>Event</span>
              {#if testResult.mode === 'fixtures'}
                <span class="case-column">Case</span>
                <span>Expected</span>
              {/if}
              <span>Actual</span>
              <span>Matched selections</span>
            </div>
            {#each testResult.events as event (event.index)}
              <div
                class="event-row"
                class:fixtures={testResult.mode === 'fixtures'}
                class:matched={event.matched}
                class:failed={event.passed === false}
              >
                <span class="event-index mono">#{event.index + 1}</span>
                {#if testResult.mode === 'fixtures'}
                  <span class="event-label case-column" title={event.label ?? 'Unnamed case'}>
                    {event.label ?? '—'}
                  </span>
                  <span class="badge {event.expected ? 'badge-accent' : 'badge-muted'}">
                    {event.expected ? 'match' : 'no match'}
                  </span>
                {/if}
                <span class="badge {event.matched ? 'badge-warning' : 'badge-muted'}">
                  {event.matched ? 'match' : 'no match'}
                </span>
                <span class="event-selections mono" title={JSON.stringify(event.selectionResults)}>
                  {#if event.passed === false}
                    <span class="mismatch">mismatch</span>
                  {/if}
                  {event.matchedSelections.length > 0 ? event.matchedSelections.join(', ') : '—'}
                </span>
              </div>
            {/each}
          </div>

          <div class="warnings">
            {#each testResult.warnings as warning}
              <div class="warning">
                <TriangleAlert size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>{warning}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </section>

  <section class="panel notes-panel">
    <div class="panel-head">
      <span class="panel-title">
        <Info size={13} strokeWidth={1.9} aria-hidden="true" /> What this checks
      </span>
    </div>
    <div class="notes">
      <div class="note">
        <ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" />
        <p>
          <strong>Two separate layers.</strong> YAML syntax errors mean the document could not be parsed.
          Schema errors mean the YAML parsed but does not match the Sigma detection-rule schema. They are
          never merged into one “invalid rule” message.
        </p>
      </div>
      <div class="note">
        <TriangleAlert size={14} strokeWidth={1.9} aria-hidden="true" />
        <p>
          <strong>Subset warnings are not passes.</strong> Correlation, time windows, and aggregations are
          flagged because local event testing will not cover them. A warning does not make a rule invalid.
        </p>
      </div>
      <div class="note">
        <ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" />
        <p>
          <strong>Offline and pinned.</strong> The schema is vendored from SigmaHQ and checksummed in
          {SIGMA_SCHEMA_SOURCE.path}; Ajv loads only when validation first runs. Local testing evaluates
          the documented subset on your sample events. The library stores rules in this browser with
          revision snapshots, diffs, restore, collections, and favourites.
        </p>
      </div>
    </div>
  </section>

  <footer class="schema-note">
    <span class="mono">{report?.schemaTitle ?? SIGMA_SCHEMA_SOURCE.title}</span>
    <span class="faint">SHA-256 {(report?.schemaSha256 ?? SIGMA_SCHEMA_SOURCE.sha256).slice(0, 16)}…</span>
    <span class="faint">{report?.validator ?? 'ajv 8.20.0 + yaml 2.9.1'}</span>
  </footer>
</div>

<style>
  .rule-studio {
    max-width: 1180px;
  }

  .page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 22px;
    margin-bottom: 16px;
  }

  .head-copy {
    max-width: 700px;
  }

  .eyebrow {
    color: var(--muted-2);
    font-family: var(--font-mono);
    font-size: 9.5px;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    margin-bottom: 5px;
  }

  h1 {
    font-size: 22px;
    line-height: 1.2;
    margin-bottom: 8px;
  }

  .lede {
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.6;
  }

  .head-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    padding-top: 8px;
    color: var(--muted-2);
    font-size: 10.5px;
    white-space: nowrap;
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    gap: 14px;
    align-items: start;
    margin-bottom: 14px;
  }

  .head-actions {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .file-input {
    display: none;
  }

  .capability-strip {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
    padding: 7px 9px;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--muted-2);
    font-size: 10.5px;
  }

  .capability-strip > span {
    flex: 1;
    min-width: 220px;
    line-height: 1.45;
  }

  .editor-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .snippet-row {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .snippet-label {
    margin-right: 2px;
    color: var(--muted-2);
    font-size: 9.5px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .snippet {
    height: 22px;
    padding: 0 7px;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 9.5px;
    white-space: nowrap;
  }

  .snippet:hover {
    border-color: var(--accent-line);
    color: var(--text);
  }

  .input-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .kbd-hint {
    font-size: 10px;
  }

  .size-hint {
    margin-left: auto;
    color: var(--muted-2);
    font-size: 10px;
  }

  .size-hint.over {
    color: var(--danger);
  }

  .inline-error {
    border: 1px solid rgba(224, 108, 108, 0.34);
    border-radius: var(--radius-sm);
    background: var(--danger-soft);
    color: #f0a3a3;
    padding: 7px 9px;
    font-size: 11.5px;
  }

  .report-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
  }

  .summary-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    border: 1px solid var(--border-soft);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .summary-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 8px 10px;
    border-right: 1px solid var(--border-soft);
    background: var(--surface-2);
  }

  .summary-item:last-child {
    border-right: 0;
  }

  .summary-label {
    color: var(--muted-2);
    font-size: 9.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .summary-value {
    font-size: 12px;
    color: var(--text);
  }

  .verdict {
    display: flex;
    gap: 9px;
    padding: 9px 10px;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius);
  }

  .verdict strong {
    display: block;
    font-size: 12px;
    margin-bottom: 2px;
  }

  .verdict p {
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.55;
  }

  .verdict.valid {
    border-color: rgba(86, 185, 141, 0.32);
    background: var(--success-soft);
    color: #86d8b4;
  }

  .verdict.invalid {
    border-color: rgba(224, 108, 108, 0.34);
    background: var(--danger-soft);
    color: #f0a3a3;
  }

  .issue-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .issue {
    display: flex;
    gap: 9px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border-soft);
  }

  .issue:last-child {
    border-bottom: 0;
  }

  .layer {
    flex: 0 0 auto;
    height: 17px;
    padding: 0 5px;
    border: 1px solid rgba(224, 108, 108, 0.34);
    border-radius: 3px;
    color: #f0a3a3;
    font-size: 9.5px;
    line-height: 16px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .layer.yaml {
    border-color: rgba(216, 166, 87, 0.34);
    color: #e5c28a;
  }

  .issue-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .issue-path {
    color: var(--muted-2);
    font-size: 10.5px;
    overflow-wrap: anywhere;
  }

  .issue-message {
    color: var(--text);
    font-size: 11.5px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .issue-keyword {
    color: var(--muted-2);
    font-size: 10px;
  }

  .warnings {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .warning {
    display: flex;
    gap: 8px;
    padding: 7px 9px;
    border: 1px solid rgba(216, 166, 87, 0.28);
    border-radius: var(--radius-sm);
    background: var(--warning-soft);
    color: #e5c28a;
    font-size: 11.5px;
    line-height: 1.5;
  }

  .summary-block {
    border-top: 1px solid var(--border-soft);
    padding-top: 10px;
  }

  .summary-title {
    color: var(--muted-2);
    font-size: 9.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin-bottom: 7px;
  }

  .summary-dl {
    display: grid;
    grid-template-columns: 74px minmax(0, 1fr);
    gap: 4px 10px;
    margin: 0;
    font-size: 11.5px;
  }

  .summary-dl dt {
    color: var(--muted-2);
  }

  .summary-dl dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .condition {
    color: #9ecbff;
  }

  .tag-row {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    margin-top: 8px;
  }

  .tag {
    padding: 1px 5px;
    border: 1px solid var(--border-soft);
    border-radius: 3px;
    color: var(--muted);
    font-size: 10px;
    background: var(--surface-2);
  }

  .test-panel {
    margin-bottom: 14px;
  }

  .test-body {
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    gap: 12px;
    align-items: start;
    padding: 12px;
  }

  .test-input,
  .test-output {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .test-output {
    min-height: 190px;
  }

  .mode-note {
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.55;
  }

  .fixture-hint {
    color: var(--muted-2);
    font-size: 10.5px;
  }

  .fixture-hint .mono {
    color: var(--muted);
  }

  .events-textarea {
    min-height: 190px;
    font-size: 11.5px;
    line-height: 1.55;
    resize: vertical;
  }

  .test-summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .test-summary.four {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .test-condition {
    padding: 6px 8px;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: #9ecbff;
    font-size: 10.5px;
    overflow-wrap: anywhere;
  }

  .event-list {
    border: 1px solid var(--border-soft);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .event-row {
    display: grid;
    grid-template-columns: 46px 78px minmax(0, 1fr);
    gap: 8px;
    align-items: center;
    padding: 5px 8px;
    border-bottom: 1px solid var(--border-soft);
    font-size: 11px;
  }

  .event-row.fixtures {
    grid-template-columns: 34px minmax(0, 0.8fr) 66px 66px minmax(0, 1.2fr);
  }

  .event-row:last-child {
    border-bottom: 0;
  }

  .event-row.matched {
    background: rgba(216, 166, 87, 0.06);
  }

  .event-row.failed {
    background: rgba(224, 108, 108, 0.08);
  }

  .event-head {
    background: var(--surface-2);
    color: var(--muted-2);
    font-size: 9px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .event-index {
    color: var(--muted-2);
  }

  .event-label {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mismatch {
    display: inline-block;
    margin-right: 6px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--danger-soft);
    color: #f0a3a3;
    font-size: 9px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .event-selections {
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .unsupported-list {
    display: flex;
    flex-direction: column;
    border: 1px solid rgba(224, 108, 108, 0.28);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .unsupported {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 9px;
    border-bottom: 1px solid var(--border-soft);
  }

  .unsupported:last-child {
    border-bottom: 0;
  }

  .feature {
    color: #f0a3a3;
    font-size: 10px;
  }

  .test-output .empty.compact {
    min-height: 150px;
    border: 1px dashed var(--border-soft);
    border-radius: var(--radius);
  }

  .notes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    padding: 12px;
  }

  .note {
    display: flex;
    gap: 8px;
    color: var(--muted-2);
  }

  .note p {
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.55;
  }

  .note strong {
    color: var(--text);
  }

  .schema-note {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    padding: 8px 2px 0;
    color: var(--muted-2);
    font-size: 10px;
  }

  @media (max-width: 980px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
    }

    .notes {
      grid-template-columns: minmax(0, 1fr);
    }

    .test-body {
      grid-template-columns: minmax(0, 1fr);
    }

  }

  @media (max-width: 620px) {
    .summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .summary-item:nth-child(2) {
      border-right: 0;
    }

    .summary-item:nth-child(-n + 2) {
      border-bottom: 1px solid var(--border-soft);
    }

    .test-summary {
      grid-template-columns: minmax(0, 1fr);
    }

    .test-summary.four {
      grid-template-columns: minmax(0, 1fr);
    }

    .test-summary .summary-item {
      border-right: 0;
      border-bottom: 1px solid var(--border-soft);
    }

    .test-summary .summary-item:last-child {
      border-bottom: 0;
    }

    .event-row {
      grid-template-columns: 38px 70px minmax(0, 1fr);
    }

    .event-row.fixtures {
      grid-template-columns: 30px 58px 58px minmax(0, 1fr);
    }

    .event-row.fixtures .case-column {
      display: none;
    }
  }
</style>
