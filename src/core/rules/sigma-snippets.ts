/**
 * Sigma editor snippets.
 *
 * Snippets are plain text fragments inserted at the caret. They are not parsed
 * or validated here, and they do not choose indentation for the current cursor
 * position. The editor remains the source of truth; validation reports anything
 * a misplaced fragment breaks.
 */

export interface SigmaSnippet {
  id: string;
  label: string;
  description: string;
  text: string;
}

export const SIGMA_SNIPPETS: readonly SigmaSnippet[] = [
  {
    id: 'logsource',
    label: 'logsource',
    description: 'Add a logsource block with product, category, and service keys.',
    text: `logsource:
  product: windows
  category: process_creation`,
  },
  {
    id: 'detection',
    label: 'detection',
    description: 'Add a detection block with one selection and a condition.',
    text: `detection:
  selection:
    Field: value
  condition: selection`,
  },
  {
    id: 'selection',
    label: 'selection',
    description: 'Add another selection inside an existing detection block.',
    text: `  selection_2:
    Field: value`,
  },
  {
    id: 'keywords',
    label: 'keywords',
    description: 'Add a keyword-list selection inside an existing detection block.',
    text: `  keywords:
    - suspicious-string`,
  },
  {
    id: 'filter',
    label: 'filter',
    description: 'Add a filter selection inside an existing detection block.',
    text: `  filter_main:
    Field: value`,
  },
  {
    id: 'tags',
    label: 'tags',
    description: 'Add an ATT&CK tag list.',
    text: `tags:
  - attack.execution`,
  },
  {
    id: 'fields',
    label: 'fields',
    description: 'Add a field list for output and review.',
    text: `fields:
  - CommandLine
  - Image`,
  },
  {
    id: 'falsepositives',
    label: 'false positives',
    description: 'Add a false-positive list.',
    text: `falsepositives:
  - Legitimate administrative activity`,
  },
];
