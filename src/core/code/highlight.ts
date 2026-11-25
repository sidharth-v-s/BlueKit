/**
 * Small, allocation-light tokenizers for the rule editors.
 *
 * These are presentation helpers only. They never change the text: every line
 * of tokens joins back to the exact input line. Validation stays with the
 * format-specific parsers and engines.
 */

export type CodeLanguage = 'yaml' | 'yara';

export type CodeTokenType =
  | 'plain'
  | 'comment'
  | 'key'
  | 'string'
  | 'number'
  | 'boolean'
  | 'punctuation'
  | 'keyword'
  | 'variable'
  | 'regex'
  | 'directive';

export interface CodeToken {
  type: CodeTokenType;
  text: string;
}

interface YaraState {
  blockComment: boolean;
}

const YAML_BOOLEANS = new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off', '~']);
const YAML_KEYWORDS = new Set(['and', 'or', 'not', 'of', 'them', 'all', 'any']);
const YARA_KEYWORDS = new Set([
  'all',
  'and',
  'any',
  'ascii',
  'at',
  'base64',
  'base64wide',
  'condition',
  'defined',
  'entrypoint',
  'false',
  'filesize',
  'for',
  'fullword',
  'global',
  'import',
  'in',
  'include',
  'int8',
  'int16',
  'int32',
  'meta',
  'nocase',
  'not',
  'of',
  'or',
  'private',
  'rule',
  'strings',
  'them',
  'true',
  'uint8',
  'uint16',
  'uint32',
  'wide',
  'xor',
]);

const YAML_KEY_PATTERN = /^([A-Za-z0-9_@$./|-]+):(?=\s|$)/u;
const YAML_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/u;
const YAML_NUMBER_PATTERN = /^-?\d+(?:\.\d+)?/u;
const YARA_NUMBER_PATTERN = /^(?:0x[0-9a-fA-F]+|\d+)(?:KB|MB)?/u;
const WORD_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*/u;
const YARA_WORD_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*/u;
const YARA_VARIABLE_PATTERN = /^[$#@!][A-Za-z_][A-Za-z0-9_]*/u;
const PUNCTUATION = new Set([
  '{', '}', '[', ']', '(', ')', ':', ',', ';', '=', '<', '>', '+', '-', '*', '/', '|', '&', '^',
  '%', '?', '!', '.', '~',
]);

function pushToken(tokens: CodeToken[], type: CodeTokenType, text: string): void {
  if (text.length === 0) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === type) {
    last.text += text;
    return;
  }
  tokens.push({ type, text });
}

function quotedEnd(line: string, start: number, quote: string): number {
  let index = start + 1;
  while (index < line.length) {
    const character = line[index];
    if (quote === '"' && character === '\\') {
      index += 2;
      continue;
    }
    if (character === quote) {
      if (quote === "'" && line[index + 1] === "'") {
        index += 2;
        continue;
      }
      return index + 1;
    }
    index += 1;
  }
  return line.length;
}

function yamlCommentStart(line: string): number {
  let quote: string | null = null;
  let index = 0;
  while (index < line.length) {
    const character = line[index];
    if (quote !== null) {
      if (quote === '"' && character === '\\') {
        index += 2;
        continue;
      }
      if (character === quote) {
        if (quote === "'" && line[index + 1] === "'") {
          index += 2;
          continue;
        }
        quote = null;
      }
      index += 1;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      index += 1;
      continue;
    }
    if (character === '#' && (index === 0 || /\s/u.test(line[index - 1] ?? ''))) {
      return index;
    }
    index += 1;
  }
  return -1;
}

function yamlValueTokens(text: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let index = 0;
  while (index < text.length) {
    const rest = text.slice(index);
    const character = text[index] ?? '';

    if (/\s/u.test(character)) {
      let end = index + 1;
      while (end < text.length && /\s/u.test(text[end] ?? '')) end += 1;
      pushToken(tokens, 'plain', text.slice(index, end));
      index = end;
      continue;
    }

    if (character === "'" || character === '"') {
      const end = quotedEnd(text, index, character);
      pushToken(tokens, 'string', text.slice(index, end));
      index = end;
      continue;
    }

    const date = YAML_DATE_PATTERN.exec(rest);
    if (date) {
      pushToken(tokens, 'number', date[0]);
      index += date[0].length;
      continue;
    }

    const number = YAML_NUMBER_PATTERN.exec(rest);
    if (number) {
      pushToken(tokens, 'number', number[0]);
      index += number[0].length;
      continue;
    }

    const word = WORD_PATTERN.exec(rest);
    if (word) {
      const value = word[0];
      const lower = value.toLowerCase();
      if (YAML_BOOLEANS.has(lower)) pushToken(tokens, 'boolean', value);
      else if (YAML_KEYWORDS.has(lower)) pushToken(tokens, 'keyword', value);
      else pushToken(tokens, 'plain', value);
      index += value.length;
      continue;
    }

    if (character === '~') {
      pushToken(tokens, 'boolean', character);
      index += 1;
      continue;
    }

    if (PUNCTUATION.has(character)) {
      pushToken(tokens, 'punctuation', character);
      index += 1;
      continue;
    }

    pushToken(tokens, 'plain', character);
    index += 1;
  }
  return tokens;
}

function yamlLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  if (line.length === 0) return tokens;

  const trimmed = line.trim();
  if (trimmed === '---' || trimmed === '...') {
    const start = line.indexOf(trimmed);
    pushToken(tokens, 'plain', line.slice(0, start));
    pushToken(tokens, 'directive', trimmed);
    pushToken(tokens, 'plain', line.slice(start + trimmed.length));
    return tokens;
  }

  const commentStart = yamlCommentStart(line);
  const code = commentStart === -1 ? line : line.slice(0, commentStart);
  const comment = commentStart === -1 ? '' : line.slice(commentStart);

  const indent = /^\s*/u.exec(code)?.[0] ?? '';
  pushToken(tokens, 'plain', indent);
  let rest = code.slice(indent.length);

  if (rest === '-' || rest.startsWith('- ')) {
    pushToken(tokens, 'punctuation', '-');
    rest = rest.slice(1);
    const space = /^\s*/u.exec(rest)?.[0] ?? '';
    pushToken(tokens, 'plain', space);
    rest = rest.slice(space.length);
  }

  const key = YAML_KEY_PATTERN.exec(rest);
  if (key) {
    pushToken(tokens, 'key', key[1] ?? '');
    pushToken(tokens, 'punctuation', ':');
    rest = rest.slice(key[0].length);
  }

  for (const token of yamlValueTokens(rest)) {
    pushToken(tokens, token.type, token.text);
  }
  pushToken(tokens, 'comment', comment);
  return tokens;
}

function regexEnd(line: string, start: number): number {
  let index = start + 1;
  while (index < line.length) {
    const character = line[index];
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (character === '/') return index + 1;
    index += 1;
  }
  return -1;
}

function yaraLine(line: string, state: YaraState): CodeToken[] {
  const tokens: CodeToken[] = [];
  let index = 0;

  if (state.blockComment) {
    const end = line.indexOf('*/');
    if (end === -1) {
      pushToken(tokens, 'comment', line);
      return tokens;
    }
    pushToken(tokens, 'comment', line.slice(0, end + 2));
    state.blockComment = false;
    index = end + 2;
  }

  while (index < line.length) {
    const rest = line.slice(index);
    const character = line[index] ?? '';

    if (rest.startsWith('//')) {
      pushToken(tokens, 'comment', rest);
      break;
    }

    if (rest.startsWith('/*')) {
      const end = line.indexOf('*/', index + 2);
      if (end === -1) {
        pushToken(tokens, 'comment', rest);
        state.blockComment = true;
        break;
      }
      pushToken(tokens, 'comment', line.slice(index, end + 2));
      index = end + 2;
      continue;
    }

    if (character === '"') {
      const end = quotedEnd(line, index, '"');
      pushToken(tokens, 'string', line.slice(index, end));
      index = end;
      continue;
    }

    if (character === '/') {
      const end = regexEnd(line, index);
      if (end === -1) {
        pushToken(tokens, 'punctuation', character);
        index += 1;
      } else {
        let tokenEnd = end;
        while (tokenEnd < line.length && /[a-z]/u.test(line[tokenEnd] ?? '')) tokenEnd += 1;
        pushToken(tokens, 'regex', line.slice(index, tokenEnd));
        index = tokenEnd;
      }
      continue;
    }

    const variable = YARA_VARIABLE_PATTERN.exec(rest);
    if (variable) {
      pushToken(tokens, 'variable', variable[0]);
      index += variable[0].length;
      continue;
    }

    const number = YARA_NUMBER_PATTERN.exec(rest);
    if (number) {
      pushToken(tokens, 'number', number[0]);
      index += number[0].length;
      continue;
    }

    const word = YARA_WORD_PATTERN.exec(rest);
    if (word) {
      const value = word[0];
      const lower = value.toLowerCase();
      if (YARA_KEYWORDS.has(lower)) pushToken(tokens, 'keyword', value);
      else pushToken(tokens, 'plain', value);
      index += value.length;
      continue;
    }

    if (PUNCTUATION.has(character)) {
      pushToken(tokens, 'punctuation', character);
      index += 1;
      continue;
    }

    pushToken(tokens, 'plain', character);
    index += 1;
  }

  return tokens;
}

/**
 * Highlight text into one token array per line. The concatenation of each
 * line's token text is exactly that line.
 */
export function highlightCode(text: string, language: CodeLanguage): CodeToken[][] {
  const lines = text.split('\n');
  if (language === 'yaml') return lines.map(yamlLine);
  const state: YaraState = { blockComment: false };
  return lines.map((line) => yaraLine(line, state));
}

/** A compact line-number string for a single preformatted gutter node. */
export function lineNumbers(count: number): string {
  if (count <= 0) return '1';
  const numbers: string[] = [];
  for (let index = 1; index <= count; index += 1) numbers.push(String(index));
  return numbers.join('\n');
}
