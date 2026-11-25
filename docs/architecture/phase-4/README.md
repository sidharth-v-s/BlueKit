# Phase 4 — Rule Studio: Sigma Validation, Local Testing, and Library

Phase 4 starts with two honest slices. Sigma Rule Studio at `#/rules` validates
rules and tests a documented subset against sample events in the browser. YARA
Studio at `#/yara` compiles YARA rules with the pinned YARA-X WebAssembly build
and scans local files in the tool worker. Both are reachable from the sidebar and
the command palette.

The Sigma slice checks whether a rule is well-formed YAML, whether it matches the
official Sigma detection-rule schema, and how the subset evaluator behaves on
pasted JSON events. Rules can be saved locally, imported, exported, and kept with
source/licence attribution. The YARA slice reports the engine's compile results
and matches, with explicit limits and no network access. Neither slice scores a
rule, replays production telemetry, or claims that one matching sample proves the
detection works.

## Implemented

| Piece | Behaviour |
|---|---|
| Rule editor | YAML editor with syntax highlighting, line numbers, open-file, example, and clear actions |
| YAML formatting | Document-based reformat with a two-space indent; detection, key order, and comments are kept |
| Metadata editor | Title, ID, status, description, references, author, date, modified, logsource, false positives, level, and tags |
| Condition helper | Builds `detection.condition` from selection names, with all/any/of-them presets and AND/OR append |
| Visual builder | Common-pattern form that writes metadata, logsource, selections, and a generated condition as normal Sigma YAML |
| Templates | Six format-specific starter rules for process, network, file, registry, Linux, and image-load log sources |
| Snippets | Insert buttons for logsource, detection, selection, keyword, filter, tag, field, and false-positive blocks |
| Capability state | Persistent author/validate/test/export notice plus a panel explaining why conversion is unavailable |
| ATT&CK tags | Versioned Enterprise ATT&CK snapshot with tactic chips, technique search, and apply |
| Logsource and field reference | Vendored Sigma taxonomy with logsource search/apply, field lists, and modifier support badges |
| Validate action | Button or `Ctrl`/`Cmd` + `Enter` |
| YAML diagnostics | Parse failures reported with line and column |
| Schema diagnostics | Ajv 2020 errors reported with JSON paths and keywords |
| Rule summary | Title, id, status, level, author, logsource, condition, selections, tags |
| Subset warnings | Correlation, time windows, aggregation, and nested selection maps |
| Schema attribution | Schema title, SHA-256 prefix, and validator versions in the view |
| Local test | Documented evaluator subset over one event, an event array, or labelled fixtures |
| Test results | Per-event match state, matched selections, expectation status, unsupported-feature failures |
| Rule library | Local save/update/delete, search, stored revision snapshots with diffs and restore, and load back into the editor |
| Collections and favourites | Named rule collections and a star list, both stored locally and included in archives |
| Import/export | Single YAML rules and versioned `bluekit.rules` bundles with attribution |
| YARA Studio | See [YARA Studio](yara.md): YARA-X compile validation, local multi-file scan, snippets, progress/cancel, export |

A rule must be a single non-empty YAML document. The editor cap is 1 MiB. The
view reports YAML and schema failures separately and never merges them into a
single “invalid rule” message.

### Validation layers

1. **YAML syntax** — the document cannot be parsed. Schema validation is not
   attempted because there is no reliable object to check.
2. **Schema violation** — the YAML parsed, but the rule does not match the
   vendored Sigma detection-rule schema. Errors keep their instance path and
   keyword.
3. **Subset warning** — the rule is valid but uses a construct that local event
   testing will not cover. Warnings do not change the schema verdict.

The third class belongs to the evaluator, not the validator. Presenting it as a
pass would be false assurance.

## Editor highlighting and line numbers

The Sigma and YARA editors share a local presentation layer. A YAML or YARA
tokenizer marks keys, strings, numbers, booleans, comments, directives,
condition keywords, and YARA variables and regexes. It is cosmetic only: every
line of tokens joins back to the exact input, and validation still uses the
format parser or engine. The tokenizer is not a second YAML or YARA parser.

- Line numbers sit in a non-selectable gutter and scroll with the textarea.
- Lines do not wrap; long lines scroll horizontally so the gutter stays aligned.
- `Tab` inserts two spaces. `Shift` + `Tab` is left to the browser for moving
  focus out of the editor.
- YARA snippet buttons insert at the caret through the same editor component.
- The native textarea remains the focusable control, so selection, undo, screen
  readers, and mobile keyboards keep their normal behaviour.
- Highlighting is disabled above 200,000 characters or 20,000 lines. The editor
  then shows plain text without a gutter instead of building a huge token tree.
- Forced-colors mode hides the overlay and shows the textarea text directly.

The overlay is drawn behind a transparent-text textarea and scroll-synced with
it. It adds no dependency and no network access. The visual theme uses the same
tokens as the rest of the workbench.

## Formatting and metadata editing

**Format** parses the rule into a `yaml` Document and writes the same document
back with a two-space indent, no line folding, and one trailing newline.
Detection blocks, key order, scalar quoting, unknown fields, and comments stay
in the document. Formatting is idempotent. It refuses empty input, invalid YAML,
multi-document input, a non-mapping top level, and input over 1 MiB.

**Metadata** opens a form for the fields in §8.4 of the specification: title,
ID, status, description, references, author, date, modified, logsource, false
positives, level, and tags. Apply re-parses the current editor text and writes
only those keys. Detection, custom keys, and all other fields are untouched.
Empty fields remove their key; list entries are trimmed, de-duplicated, and
written one per line.

- Applying is blocked when the editor changed after the form was loaded. Reload
  the form so stale values cannot overwrite newer edits.
- Detection is not edited structurally. Field maps, modifiers, and conditions
  stay in the YAML editor.
- A comment attached to a field survives when the field is rewritten. Removing
  a field drops comments attached to its value; a leading comment moves to the
  next key where possible. Rewriting a list keeps the field comment but not
  per-item comments.
- Both actions clear the validation report because the rule text changed. Run
  Validate again to check the result.

## Condition helper

The condition helper reads the `detection` map and lists its selection names,
excluding `condition` and `timeframe`. It offers presets for common shapes:

- all selections joined with `and`;
- any selection joined with `or`;
- `1 of them` and `all of them` when there is more than one selection;
- `1 of <prefix>*` and `all of <prefix>*` when the names share a usable prefix,
  such as `selection_image` and `selection_command`.

Selection chips append one name at a time with the chosen AND/OR joiner. A
compound condition is parenthesized first, so appending `and filter` to
`selection_a or selection_b` produces `(selection_a or selection_b) and filter`
instead of changing how the existing expression binds.

Apply re-parses the current rule and writes only `detection.condition`. It
rejects an empty condition, a condition over 10,000 characters, a missing
detection map, and invalid YAML. Selections and comments are left in place. The
helper does not check that the condition only references existing selections;
Validate and Run local test report problems after the fact. The same stale-write
guard as the metadata editor applies.

## Templates and snippets

Two authoring aids sit beside the editor:

- **Templates** open a panel of complete starter rules for common log sources.
  The current set covers Windows process creation, Windows network connections,
  Windows file events, Windows registry Run keys, Linux process creation, and
  Windows image loads. Each template is a normal Sigma rule with placeholder
  values, a fresh UUID, and today's date. Writing a template replaces the editor
  contents and asks for confirmation when the editor is not empty.
- **Snippets** are buttons under the editor. They insert a `logsource`,
  `detection`, selection, keyword list, filter, tags, fields, or false-positive
  block at the caret. Snippets are plain text; they do not choose indentation
  for the current cursor position, and validation reports a misplaced fragment.

Templates are starting points, not detections to deploy. Their paths, ports,
process names, tags, and levels are examples. The panel states that every value
is a placeholder and that the result still needs environment adaptation,
validation, and local testing. Template ids and dates are generated at write
time, so applying the same template twice does not produce the same rule id.
Every template is validated against the vendored schema in the unit suite, and
the preview shows the rendered YAML before it replaces the editor.

Neither feature claims to import a rule repository, convert a rule, or know
which template fits an environment.

## Visual rule builder

The builder is a form for common rule shapes. It writes a complete Sigma rule
from scratch: metadata, logsource, one or more field selections, and a generated
condition. The result is ordinary YAML in the editor, so formatting, validation,
local testing, the library, and revisions apply exactly as they do to a
hand-written rule.

- **Metadata**: title, ID, status, level, author, date, description, references,
  false positives, and tags. Lists are entered one per line and are trimmed and
  de-duplicated by the builder.
- **Logsource**: product, category, service, and definition. At least one of the
  first three is required; empty values are omitted.
- **Selections**: name, field, modifier (`equals`, `contains`, `startswith`,
  `endswith`), multi-value join (`any` or `all`), `cased`, and `exclude`.
  Values are entered one per line. Leading and trailing spaces are preserved, so
  ` -enc ` stays distinct from `-enc`; blank lines are dropped.
- **Condition**: positive selections join with `and` or `or`. Excluded
  selections are appended as `and not <name>`, or grouped as
  `and not (filter_a or filter_b)` when there is more than one.
- **Preview**: the generated YAML refreshes as the form changes. Builder warnings
  name missing ID, author, or description; validation and local testing are
  still separate steps.

The builder starts a new rule and does not read the current editor into the
form. If the editor already has content, **Replace editor** asks for explicit
confirmation before overwriting it. Reset discards the form and generates a new
ID and today's date.

The builder is not a rule converter. It emits a documented common subset, not an
arbitrary existing rule, and it does not judge whether the detection is useful.
It refuses more than 20 selections, more than 100 values per selection, values
over 4,096 characters, more than 100 references, false positives, or tags, a
generated condition over 10,000 characters, and a rule over 1 MiB. Invalid
selection names, fields, modifiers, dates, and logsource values produce visible
errors in the preview instead of being guessed or silently dropped.

## ATT&CK tag picker

The tag picker uses a vendored Enterprise ATT&CK snapshot. The current snapshot
is ATT&CK v20.1, retrieved 2026-11-24, with 15 tactics and 706 active
techniques. Provenance, the regeneration script, the licence, and the limits are
documented in [ATT&CK tag data](attack-data.md).

- Current tags are listed with a remove action.
- Tactic chips toggle `attack.<tactic>` tags such as `attack.execution`.
- Search matches technique ids, names, and tactic short names. A tactic filter
  narrows the results, and the list is capped at 50 rows.
- Adding a technique appends its `attack.t<id>` tag. Already-added tags are
  disabled. Up to 100 tags are allowed per rule.
- Apply writes the `tags` list through the YAML Document editor, preserving
  other fields, detection, and comments. Empty tags remove the `tags` key.
- The picker is blocked from applying when the editor changed after it loaded.

The picker is metadata association, not coverage or detection-quality
judgement. It does not fetch updates, include Mobile or ICS ATT&CK, or export an
ATT&CK Navigator layer.

## Logsource, field, and modifier reference

The reference panel uses the vendored Sigma specification appendices. The
current snapshot is specification 2.1.0, released 2025-08-02, retrieved
2026-11-24, with 140 logsource rows, 99 fields, and 28 modifiers. Provenance,
the regeneration script, and the limits are documented in
[Sigma logsource and field reference data](sigma-reference-data.md).

- **Log sources** lists taxonomy rows with product, category, and service
  filters plus free-text search. **Use** writes the selected `product`,
  `category`, and `service` keys through the YAML Document editor and clears
  keys that the selected row does not carry. An existing `definition` is kept.
- **Fields** lists the taxonomy fields for a selected logsource or category.
  A field matches only when every selector on it matches, so network DNS fields
  do not appear for connection events. Many log sources have no field list; the
  panel says so instead of inventing one.
- **Modifiers** lists the standardized modifiers and marks each as `local test`
  or `author only`. The local subset supports `all`, `any`, `cased`,
  `contains`, `endswith`, and `startswith`; other constructs are valid Sigma but
  are rejected by local testing with a visible diagnostic.
- Copy puts a field name or `|modifier` on the clipboard.
- Applying a logsource is blocked when the editor changed after the panel
  loaded.

The reference is authoring help, not a closed vocabulary or a validator. A
logsource value absent from the snapshot is not treated as invalid. The panel
does not autocomplete inside the editor, and the snapshot does not update
itself.

## Capabilities and conversion

Rule Studio states its operating scope instead of implying full rule-platform
support. A persistent strip under the editor says: author, validate, test the
documented subset, and export Sigma YAML; no conversion engine is bundled. The
**Capabilities** panel expands the same state:

| Capability | State | Scope |
|---|---|---|
| Edit and format | available | Document-based formatting preserves detection, comments, and unknown keys |
| Validate | available | YAML and the vendored official schema, reported separately |
| Test sample events | documented subset | Unsupported constructs fail visibly; a match is authoring feedback |
| Export | available | Sigma YAML files and `bluekit.rules` bundles |
| Convert to a query language | unavailable | No browser-compatible converter is included |
| Convert through a server | never | No BlueKit backend or proxy; rule text is not sent away |

`package.json` contains no Sigma conversion library, and no WebAssembly
converter is part of the build. The panel lists the planned target names
(Splunk SPL, Microsoft Sentinel KQL, Elastic EQL/ES|QL, and Wazuh rules) as
`not included`; that list is not a support claim. Text substitution is not used
as a stand-in, because a lossy rewrite presented as a working query is worse
than an explicit unavailable state.

Adding conversion later would require a maintained browser library or WASM
build, a pinned target version, fixtures for modifiers, lists, and conditions,
a visible report for constructs that cannot be translated, and a statement that
converted output still needs review in the target platform. The capability state
would change only when that converter is actually shipped.

This state covers Sigma conversion only. YARA Studio is a separate workspace
with its own engine and limits; it does not convert Sigma rules to YARA.

## Vendored schema

- Source: [SigmaHQ/sigma-specification](https://github.com/SigmaHQ/sigma-specification)
- File: `json-schema/sigma-detection-rule-schema.json`
- Commit: `ba9251aa834b11a70dbf80836b453dba99c5159e`
- Retrieved: 2026-11-21
- SHA-256: `eb95ddb1bc2503145a6e84511e38990f74fe9a843067065a23d3763457fb2d95`
- Licence: public domain (specification content)

The schema is stored at `src/core/rules/sigma-detection-rule-schema.json`.
Validation runs offline and does not follow an upstream branch at runtime. The
upstream repository also publishes correlation schemas; this slice intentionally
vendors only the detection-rule schema.

## Limits

| Limit | Value | Behaviour |
|---|---|---|
| Rule input | 1 MiB | Larger input is rejected before parsing |
| YAML aliases | 20 | `toJS({ maxAliasCount: 20 })` rejects alias expansion over the cap |
| Nesting depth | 50 | Checked after parsing; deeper documents are rejected |
| Reported issues | 40 | Additional schema or YAML issues are truncated |
| Documents | 1 | Multi-document input is rejected |
| Sample events | 500 | Larger samples are rejected before evaluation |
| Sample JSON | 2 MiB | Larger samples are rejected before parsing |
| Fixture cases | 500 | Same cap as sample events; larger fixture files are rejected |
| Fixture case name | 120 characters | Longer names are rejected instead of truncated |
| Condition tokens | 2,000 | Longer conditions are rejected before evaluation |
| Selections | 200 | Larger rules are rejected before evaluation |
| Builder selections | 20 | The form refuses more; the rule itself may have more if hand-written |
| Builder values | 100 per selection | The form refuses more |
| Builder value length | 4,096 characters | Longer values produce a preview error |
| Builder list items | 100 each | References, false positives, and tags |
| Builder condition | 10,000 characters | Longer generated conditions are refused |

These caps protect the main thread. Validation is synchronous once the validator
is loaded; the input cap and Ajv/schema work are small enough that a worker would
add more complexity than isolation.

## Local test subset

The evaluator answers one narrow question: under this documented subset, does the
rule's condition match these sample events? A match proves that the evaluator ran
the supported constructs. It does not prove the detection is correct, complete,
or useful.

Supported constructs:

| Construct | Subset behaviour |
|---|---|
| Field equality | Case-insensitive by default; numeric and boolean values compare as strings |
| Field lists | OR within a field; `|all` requires every listed value to match |
| `contains`, `startswith`, `endswith` | Substring or prefix/suffix matching |
| `cased` | Disables case folding for that field |
| Wildcards | `*` and `?` in values; case-folded unless `cased` |
| Keyword-list selections | OR across the strings, searching every scalar leaf in the event |
| Boolean conditions | `and`, `or`, `not`, and parentheses |
| Quantifiers | `1 of`, `any of`, `all of` with selection names, `*` wildcards, or `them` |
| Dotted fields | Exact top-level key first, then nested object traversal |

Constructs outside the subset produce a visible failure with a feature name and
location. They are never skipped silently:

- regex or other unknown field modifiers;
- aggregation (`count`, `sum`, `min`, `max`, `avg`) and other condition pipelines;
- `near` and `timeframe`;
- correlation rules;
- nested maps inside field lists or keyword lists.

## Labelled fixtures

Raw events stay the default input: a single JSON object is one event, and an
array is a list of events. To compare results with expectations, wrap cases in
the documented fixture format:

```json
{
  "format": "bluekit.sigma.fixtures",
  "cases": [
    {
      "name": "Encoded PowerShell",
      "expect": "match",
      "event": { "Image": "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", "CommandLine": "powershell.exe -enc SQBFAFgA" }
    },
    {
      "name": "Notepad",
      "expect": "no-match",
      "event": { "Image": "C:\\Windows\\System32\\notepad.exe", "CommandLine": "notepad.exe" }
    }
  ]
}
```

- `format` must be exactly `bluekit.sigma.fixtures`. A value starting with
  `bluekit.` that does not match is rejected, so a typo cannot silently become a
  raw event.
- `cases` is required and must contain 1–500 objects.
- Each case accepts only `name`, `expect`, and `event`. Unknown keys are errors,
  which catches mistakes such as `expected` instead of `expect`.
- `name` is optional, trimmed, non-empty when present, and capped at 120
  characters. It is a display label, not an identifier.
- `expect` must be `match` or `no-match`.
- `event` must be a JSON object. It is evaluated exactly like a raw event.

The result keeps the raw per-event fields and adds `mode`, `label`, `expected`,
`passed`, and an expectation summary (`total`, `passed`, `failed`). A mismatch
does not turn the run into an evaluator failure: the evaluator still ran, and
the mismatch is reported as a finding. The view shows expected versus actual
per case, highlights failed expectations, and states that fixture labels are
author-supplied and do not prove the rule is correct.

The fixture format is intentionally not a Sigma test-case standard. It is a
BlueKit input shape for this documented subset, and it does not imply
compatibility with a rule repository's own test conventions.

Additional semantics:

- Missing fields do not match ordinary values. A `null` keyword matches a null or
  missing value in this subset.
- `logsource` is displayed as metadata and never used to filter or route events.
- Sample events must be JSON objects. A single object is treated as one event.
- Labelled fixtures use the wrapper described above; raw arrays remain unlabelled.
- Results carry the evaluator version and warnings that restate the limits above.

The view labels every result as local, authoring feedback. It does not use the
words “detection verified” or “test passed”.

## Rule library, import, and export

Saved rules live in the existing `rules` IndexedDB store. They are included in
the normal BlueKit archive export/import path, so a workspace backup already
carries the library. When IndexedDB is unavailable, the adapter falls back to
memory and the view shows a `session only` badge: rules work until the tab
closes and should be exported first.

Saving:

- **Save rule** creates a local record with a local id.
- **Save changes** updates the loaded record, keeps its id and creation time,
  increments `revision`, and refreshes `updatedAt`.
- Each save also stores a snapshot in the `ruleRevisions` store. Snapshots are
  keyed by rule id and revision, capped at 50 per rule, and pruned oldest first.
- Saving a draft with schema issues is allowed. The record keeps `schemaValid`
  so the library can label it `schema issues` rather than pretending it passed.
- Deleting is confirmed and removes the local record and its snapshots.

Revision history:

- **History** in the library lists stored snapshots newest first, with the
  revision number, recording time, content size, and title.
- **Diff** shows a unified line diff from the selected snapshot to the current
  working content. It is the same line-diff implementation as the Phase 2
  comparison tool.
- **Restore** saves the snapshot's content and metadata as a new revision; it
  does not rewrite or delete existing snapshots. The confirmation states that
  unsaved editor content is replaced.
- Snapshots are recorded from this build onward. A record saved before revision
  history existed has no earlier snapshot and cannot be rolled back to one.
- Revision snapshots are included in the archive. Archive schema version 2 adds
  the `ruleRevisions` store; version 1 archives remain readable.

Collections and favourites:

- A **collection** is a named list of local rule ids stored in
  `ruleCollections`. Names are trimmed, limited to 120 characters, and unique
  case-insensitively. The library allows 100 collections and 500 rules per
  collection.
- Select a collection chip to filter the library. **Add** and **Remove** on a
  rule change membership of the selected collection.
- **Favourites** is a flat rule-id list stored in the existing `favorites`
  store under `ruleIds`, separate from tool favourites. The star on a rule
  toggles it; the Favourites chip filters to starred rules.
- Deleting a rule removes it from every collection and the favourite list.
  Deleting a collection removes only the collection; its rules stay in the
  library.
- Collections and favourites are included in the archive. Imported collections
  can reference rules that are not present locally; the view counts only rules
  that exist, and missing ids are ignored rather than treated as errors.

Importing:

- A single `.yml` or `.yaml` file is validated for metadata and stored as an
  imported draft with the filename as its source and `Unknown` as its licence.
  The UI asks the analyst to review source and licence before trusting it.
- A `.json` file is read as a `bluekit.rules` bundle (format
  `bluekit.rules`, schema version 1, `dataHandling: local-only`).
- Import never overwrites an existing record. Every imported rule receives a
  fresh local id; the Sigma `id` inside the YAML is preserved as metadata.
- Bundle limits are 500 rules and 8 MiB. Content is still capped at the 1 MiB
  rule limit.

Exporting:

- **Export** downloads one `.yml` file with attribution and validation comments
  prepended. YAML documents that start with a `%YAML` directive are exported
  unchanged so the directive remains first.
- **Export all** downloads a `bluekit.rules` JSON bundle. Export fails rather
  than silently truncating when the library exceeds the bundle limits.
- Archives and bundles are local files. Nothing is uploaded.

Attribution records `source`, optional `url`, `license`, `importedAt`, and a
note. It is metadata, not a verification or redistribution guarantee.

Known limits:

- Revision history stores content snapshots, not a full audit trail of every
  keystroke. Snapshots exist only for explicit saves made by this build.
- Collections have a name but no description editor, ordering, nesting, or bulk
  add. Membership is changed one rule at a time.
- Favourites are a flat list, not a separate entity with notes or ordering.
- Imported bundle records are not validated against the schema at import time;
  validation happens when a rule is saved from the editor or checked manually.

## Lazy loading and bundle

Ajv, `ajv-formats`, and the schema are loaded with a dynamic import the first
time Rule Studio validates a rule. The catalog tool
`detection.sigma-validator` uses the same dynamic import. The local evaluator is
loaded on the first test run, and the `yaml` Document editor is loaded on the
first format, metadata, condition, or tag action. The visual builder and
templates are loaded when their panels open. Snippet text is a few kilobytes and
stays in the initial bundle. The ATT&CK dataset is loaded only when the tag
picker opens. The Sigma reference dataset is loaded only when the reference
panel opens. Neither the route's initial chunk nor the application's initial
bundle includes the schema, evaluator, editor, builder, templates, ATT&CK
snapshot, or Sigma reference.

`src/core/rules/sigma-meta.ts` contains only the limits and attribution metadata
needed for the initial UI, so the view can show the cap and schema fingerprint
without pulling in the validator.

## YARA Studio

YARA Studio mirrors the same honesty rules for a different engine. See the
dedicated [YARA Studio notes](yara.md) for the engine contract, feature matrix,
limits, and test coverage. In short:

- compilation and scanning run in the tool worker;
- the YARA-X WASM module is a dynamic worker import and is never part of startup;
- rules and bytes never leave the browser;
- the engine timeout is best effort and the worker budget is the hard stop;
- matches name the engine and version and keep the original engine messages.

YARA rules are exported as source files from the editor. A persistent YARA rule
library, collections, revisions, and diffs are not implemented yet.

## What this slice does not do

- It does not replay production telemetry, schedule tests, or route events by
  logsource. Only pasted sample events are evaluated.
- It does not edit detection blocks or conditions through the metadata form.
  Those stay in the YAML editor, and formatting never changes their meaning.
- The visual builder and templates cover common patterns only, start a new rule
  instead of importing the current editor, and do not judge detection quality.
- The condition helper writes text but does not validate selection references
  or condition syntax; Validate and Run local test do that.
- The ATT&CK picker covers Enterprise only, does not update itself, and does not
  export ATT&CK Navigator layers.
- The Sigma reference panel does not autocomplete inside the editor, does not
  validate logsource values, and covers only the field lists in the vendored
  taxonomy appendix.
- It does not import repository-wide rule packs in one operation or resolve
  Sigma includes.
- It does not convert rules to backend query languages. The Capabilities panel
  states this explicitly and does not offer a disabled or best-effort converter.
- It does not validate correlation rules against a correlation schema.
- It does not judge detection quality, false-positive rate, or coverage.
- It does not fetch anything. `logsource` is metadata only.
- It does not provide a YARA rule library, collections, or revision diffs yet.
- It does not scan archives, directories, process memory, or anything other than
  user-selected files.

## Testing

`tests/unit/sigma.test.ts` covers:

- a valid rule and its summary;
- YAML errors staying in the YAML layer;
- schema errors keeping paths and keywords;
- multi-document rejection;
- the schema date pattern;
- subset warnings for aggregation;
- the 1 MiB input cap;
- the catalog tool's output and metadata.

`tests/unit/sigma-edit.test.ts` covers:

- formatting indentation, idempotence, CRLF input, and comment preservation;
- rejection of empty, invalid, multi-document, non-mapping, and over-limit input;
- metadata reads for scalars, lists, dates, and logsource;
- metadata writes that preserve detection, unknown keys, and comments;
- field removal, nested logsource updates, list trimming, and no-op detection;
- leading, trailing, and list-field comment preservation.

`tests/unit/sigma-condition.test.ts` covers:

- condition and selection reads, including `timeframe` exclusion;
- condition writes that preserve selections and comments;
- missing condition creation, no-op detection, empty and over-long rejection;
- missing detection maps and invalid YAML;
- all/any, of-them, and shared-prefix presets;
- AND/OR append and compound-condition parenthesizing.

`tests/unit/attack.test.ts` covers:

- dataset version, provenance, checksum shape, unique ids, and tactic refs;
- search ranking, name/id/tactic matching, tactic filters, and limits;
- tag construction, description, tactic-id aliases, and unknown tags;
- tag merging, trimming, the 100-tag cap, and removal;
- defensive normalization of malformed tactics and techniques.

`tests/unit/sigma-reference.test.ts` covers:

- specification version, provenance, and both source checksums;
- unique logsource keys and usable field and modifier counts;
- logsource search ranking, exact filters, limits, and known values;
- field matching by category, product, and service, including network
  connection versus DNS;
- field search, description, and limits;
- the local-test modifier subset and modifier search;
- defensive normalization of malformed rows.

`tests/unit/code-highlight.test.ts` covers:

- exact text preservation for YAML and YARA, including blank and trailing lines;
- YAML keys, list items, quoted strings, comments, dates, numbers, booleans,
  directives, and condition keywords;
- YARA keywords, variables, strings, comments, block-comment state, and regexes;
- gutter numbering.

`tests/unit/sigma-templates.test.ts` covers:

- unique template ids and required display fields;
- schema validity for every rendered template;
- fresh id/date token replacement and rejected invalid values;
- snippet uniqueness and composition into a schema-valid rule.

`tests/unit/sigma-builder.test.ts` covers:

- the default draft and selection naming;
- field keys for equality, transformation, all, and cased modifiers;
- metadata, logsource, lists, and generated conditions;
- all/any joins and grouped negated filters;
- rule-size, selection, value, date, title, and name limits;
- schema validation of a builder-generated rule.

`tests/unit/sigma-evaluator.test.ts` covers:

- labelled fixtures, expectation pass/fail counts, and mismatch warnings;
- raw event arrays remaining unlabelled;
- unknown fixture formats, unknown keys, invalid expectations, and case limits;
- case-insensitive field matching and selection combination;
- `all`/`any` field lists and keyword-list OR semantics;
- boolean conditions, wildcards, and `1 of`/`all of`/`them`;
- the `cased` modifier;
- visible failures for unknown modifiers, aggregation, time windows, and `near`;
- unknown selections and malformed conditions;
- event count and object-shape limits;
- `logsource` remaining metadata.

`tests/unit/rule-library.test.ts` covers:

- record creation, metadata normalization, revisions, and attribution;
- storage listing, deletion, and ignoring malformed persisted records;
- bundle round-trips with fresh ids and preserved attribution;
- malformed and over-limit bundle rejection;
- single-rule attribution headers and safe filenames.

`tests/unit/rule-revisions.test.ts` covers:

- snapshot creation, overwrite, ordering, scoping, and the 50-revision cap;
- deletion of one rule's snapshots without touching another rule;
- ignoring malformed or foreign snapshots;
- restore creating a new working revision with old content and metadata;
- unified diffs between a snapshot and the current content;
- no-difference diffs and cross-rule rejection.

`tests/unit/rule-collections.test.ts` covers:

- collection creation, name normalization, duplicate rejection, and sorting;
- malformed persisted collections being ignored;
- idempotent add/remove and the per-collection rule cap;
- rename, delete, and removing a deleted rule from every collection;
- favourite round-trips, toggling, malformed entries, and separation from the
  tool favourites key.

`tests/unit/yara.test.ts`, `tests/unit/yara-job.test.ts`, and
`tests/unit/yara-engine.test.ts` cover the YARA source/file caps, import notes,
job normalization, result truncation and previews, and the real pinned WASM
build. See [YARA Studio](yara.md) for the fixture list.

Run `npm test` and `npm run check` before changing the validator, evaluator,
library, YARA engine, or schema.
