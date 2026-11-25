import { describe, expect, it } from 'vitest';
import {
  highlightCode,
  lineNumbers,
  type CodeLanguage,
  type CodeToken,
} from '@/core/code/highlight';

function joined(text: string, language: CodeLanguage): string {
  return highlightCode(text, language)
    .map((line) => line.map((token) => token.text).join(''))
    .join('\n');
}

function types(line: string, language: CodeLanguage = 'yaml'): string[] {
  return highlightCode(line, language)[0]!.map((token: CodeToken) => token.type);
}

function tokenText(line: string, language: CodeLanguage = 'yaml'): string[] {
  return highlightCode(line, language)[0]!.map((token: CodeToken) => token.text);
}

describe('highlightCode', () => {
  it('preserves YAML and YARA text exactly, including blank lines', () => {
    const yaml = 'title: Test\n\ndetection:\n  condition: selection\n';
    const yara = 'rule Test {\n\n  condition:\n    true\n}\n';
    expect(joined(yaml, 'yaml')).toBe(yaml);
    expect(joined(yara, 'yara')).toBe(yara);
  });

  it('keeps empty lines as empty token arrays', () => {
    const lines = highlightCode('one\n\ntwo', 'yaml');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toEqual([]);
  });

  it('marks YAML keys and list items', () => {
    expect(types('title: Test')).toEqual(['key', 'punctuation', 'plain']);
    expect(types('Image|endswith: \\powershell.exe')).toEqual([
      'key',
      'punctuation',
      'plain',
    ]);
    const list = highlightCode('  - attack.execution', 'yaml')[0]!;
    expect(list[1]).toEqual({ type: 'punctuation', text: '-' });
    expect(list.slice(2).map((token) => token.text).join('')).toBe(' attack.execution');
  });

  it('highlights YAML list-map keys after the dash', () => {
    expect(types('- name: value')).toEqual([
      'punctuation',
      'plain',
      'key',
      'punctuation',
      'plain',
    ]);
  });

  it('marks quoted strings and ignores hashes inside them', () => {
    expect(types(`description: "a # b"`)).toEqual(['key', 'punctuation', 'plain', 'string']);
    expect(types(`value: '# not a comment'`)).toEqual(['key', 'punctuation', 'plain', 'string']);
  });

  it('separates trailing comments from code', () => {
    const tokens = highlightCode('Image: cmd.exe # comment', 'yaml')[0]!;
    expect(tokens.map((token) => token.type)).toEqual(['key', 'punctuation', 'plain', 'comment']);
    expect(tokens[2]?.text).toBe(' cmd.exe ');
    expect(tokens.at(-1)?.text).toBe('# comment');
  });

  it('marks dates, numbers, booleans, and condition keywords', () => {
    expect(types('date: 2026-11-25')).toEqual(['key', 'punctuation', 'plain', 'number']);
    expect(types('level: 3')).toEqual(['key', 'punctuation', 'plain', 'number']);
    expect(types('enabled: true')).toEqual(['key', 'punctuation', 'plain', 'boolean']);
    expect(types('value: ~')).toEqual(['key', 'punctuation', 'plain', 'boolean']);
    const condition = highlightCode('condition: selection and not filter', 'yaml')[0]!;
    expect(condition.filter((token) => token.type === 'keyword').map((token) => token.text)).toEqual([
      'and',
      'not',
    ]);
  });

  it('marks document markers', () => {
    expect(types('---')).toEqual(['directive']);
    expect(types('...')).toEqual(['directive']);
  });

  it('marks YARA keywords, variables, strings, and comments', () => {
    expect(types('rule Test : demo {', 'yara')).toEqual([
      'keyword',
      'plain',
      'punctuation',
      'plain',
      'punctuation',
    ]);
    expect(types('$a = "text" nocase // note', 'yara')).toEqual([
      'variable',
      'plain',
      'punctuation',
      'plain',
      'string',
      'plain',
      'keyword',
      'plain',
      'comment',
    ]);
    expect(types('condition: $a and #b > 2', 'yara')).toEqual([
      'keyword',
      'punctuation',
      'plain',
      'variable',
      'plain',
      'keyword',
      'plain',
      'variable',
      'plain',
      'punctuation',
      'plain',
      'number',
    ]);
  });

  it('does not treat comment markers inside YARA strings as comments', () => {
    const tokens = highlightCode('$url = "https://example.test/a"', 'yara')[0]!;
    expect(tokens.map((token) => token.type)).toEqual([
      'variable',
      'plain',
      'punctuation',
      'plain',
      'string',
    ]);
    expect(tokens[4]?.text).toBe('"https://example.test/a"');
  });

  it('carries YARA block-comment state across lines', () => {
    const lines = highlightCode('/* start\nmiddle\nend */ rule Test {', 'yara');
    expect(lines[0]?.every((token) => token.type === 'comment')).toBe(true);
    expect(lines[1]?.every((token) => token.type === 'comment')).toBe(true);
    expect(lines[2]?.map((token) => token.type)).toEqual([
      'comment',
      'plain',
      'keyword',
      'plain',
      'punctuation',
    ]);
  });

  it('marks YARA regexes and their flags', () => {
    const tokens = highlightCode('$r = /powershell-[0-9]+/i', 'yara')[0]!;
    expect(tokens.map((token) => token.type)).toEqual([
      'variable',
      'plain',
      'punctuation',
      'plain',
      'regex',
    ]);
    expect(tokens[4]?.text).toBe('/powershell-[0-9]+/i');
  });

  it('leaves an unterminated quote as a string token', () => {
    expect(tokenText('title: "unfinished')).toEqual(['title', ':', ' ', '"unfinished']);
  });
});

describe('lineNumbers', () => {
  it('builds one number per line', () => {
    expect(lineNumbers(1)).toBe('1');
    expect(lineNumbers(4)).toBe('1\n2\n3\n4');
  });

  it('never returns an empty gutter', () => {
    expect(lineNumbers(0)).toBe('1');
  });
});
