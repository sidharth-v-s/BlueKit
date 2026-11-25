import { describe, expect, it } from 'vitest';
import { validateSigmaRule } from '@/core/rules/sigma';
import {
  SIGMA_TEMPLATES,
  SIGMA_TEMPLATE_DATE_TOKEN,
  SIGMA_TEMPLATE_ID_TOKEN,
  getSigmaTemplate,
  instantiateSigmaTemplate,
} from '@/core/rules/sigma-templates';
import { SIGMA_SNIPPETS } from '@/core/rules/sigma-snippets';

const ID = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const DATE = '2026-11-25';

describe('Sigma templates', () => {
  it('exposes unique, documented templates', () => {
    expect(SIGMA_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    const ids = SIGMA_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of SIGMA_TEMPLATES) {
      expect(template.name.trim().length).toBeGreaterThan(0);
      expect(template.summary.trim().length).toBeGreaterThan(0);
      expect(template.logsource.trim().length).toBeGreaterThan(0);
      expect(template.content).toContain(SIGMA_TEMPLATE_ID_TOKEN);
      expect(template.content).toContain(SIGMA_TEMPLATE_DATE_TOKEN);
    }
  });

  it('produces a schema-valid rule from every template', () => {
    for (const template of SIGMA_TEMPLATES) {
      const text = instantiateSigmaTemplate(template.id, { id: ID, date: DATE });
      const report = validateSigmaRule(text);
      expect(report.issues, template.id).toEqual([]);
      expect(report.valid, template.id).toBe(true);
      expect(text).not.toContain(SIGMA_TEMPLATE_ID_TOKEN);
      expect(text).not.toContain(SIGMA_TEMPLATE_DATE_TOKEN);
      expect(text).toContain(ID);
      expect(text).toContain(DATE);
    }
  });

  it('returns the requested template', () => {
    expect(getSigmaTemplate('windows-run-key').name).toBe('Run key persistence');
  });

  it('rejects unknown templates and invalid replacement values', () => {
    expect(() => instantiateSigmaTemplate('missing', { id: ID, date: DATE })).toThrow(
      /Unknown Sigma template/iu,
    );
    expect(() =>
      instantiateSigmaTemplate('windows-run-key', { id: 'not-a-uuid', date: DATE }),
    ).toThrow(/UUID/iu);
    expect(() =>
      instantiateSigmaTemplate('windows-run-key', { id: ID, date: '2026-13-40' }),
    ).toThrow(/YYYY-MM-DD/iu);
  });
});

describe('Sigma snippets', () => {
  it('exposes unique, non-empty snippets without CRLF or tabs', () => {
    const ids = SIGMA_SNIPPETS.map((snippet) => snippet.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const snippet of SIGMA_SNIPPETS) {
      expect(snippet.label.trim().length).toBeGreaterThan(0);
      expect(snippet.description.trim().length).toBeGreaterThan(0);
      expect(snippet.text.trim().length).toBeGreaterThan(0);
      expect(snippet.text).not.toContain('\r');
      expect(snippet.text).not.toContain('\t');
    }
  });

  it('composes into a schema-valid rule when inserted in order', () => {
    const fragment = (id: string) => SIGMA_SNIPPETS.find((snippet) => snippet.id === id)?.text ?? '';
    const text = [
      'title: Snippet rule',
      fragment('logsource'),
      fragment('detection'),
      fragment('tags'),
      fragment('fields'),
      fragment('falsepositives'),
      '',
    ].join('\n');
    const report = validateSigmaRule(text);
    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);
  });
});
