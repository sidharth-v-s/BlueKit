import { describe, expect, it } from 'vitest';
import { runSigmaLocalTest, SIGMA_MAX_EVENTS } from '@/core/rules/sigma-evaluator';

const POWERSHELL_RULE = `title: PowerShell encoded command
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
`;

function fieldRule(detection: string, condition = 'selection'): string {
  return `title: Local test rule
logsource:
  product: windows
detection:
${detection}
  condition: ${condition}
`;
}

function run(rule: string, events: unknown) {
  return runSigmaLocalTest(rule, JSON.stringify(events));
}

describe('Sigma local test evaluator', () => {
  it('matches fields case-insensitively and combines selections', () => {
    const result = run(POWERSHELL_RULE, [
      {
        Image: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
        CommandLine: 'powershell.exe -NoProfile -enc SQBFAFgA',
      },
      { Image: 'C:\\Windows\\System32\\notepad.exe', CommandLine: 'notepad.exe' },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.eventCount).toBe(2);
    expect(result.matchedCount).toBe(1);
    expect(result.events[0]?.matched).toBe(true);
    expect(result.events[0]?.selectionResults).toEqual({
      selection_image: true,
      selection_command: true,
    });
    expect(result.events[1]?.matched).toBe(false);
    expect(result.condition).toBe('selection_image and selection_command');
    expect(result.warnings.join(' ')).toMatch(/does not verify the detection/iu);
  });

  it('supports all and any modifiers on a field list', () => {
    const allRule = fieldRule(`  selection:
    CommandLine|contains|all:
      - alpha
      - beta`);
    const anyRule = fieldRule(`  selection:
    CommandLine|contains|any:
      - alpha
      - beta`);

    const allResult = run(allRule, [
      { CommandLine: 'alpha only' },
      { CommandLine: 'alpha and beta' },
    ]);
    expect(allResult.ok).toBe(true);
    if (allResult.ok) {
      expect(allResult.events.map((event) => event.matched)).toEqual([false, true]);
    }

    const anyResult = run(anyRule, [{ CommandLine: 'alpha only' }]);
    expect(anyResult.ok).toBe(true);
    if (anyResult.ok) expect(anyResult.events[0]?.matched).toBe(true);
  });

  it('treats a keyword list as OR across all leaf values', () => {
    const rule = `title: Keyword rule
logsource:
  product: windows
detection:
  keywords:
    - evil.example
    - powershell
  condition: keywords
`;

    const result = run(rule, [
      { CommandLine: 'curl https://EVIL.EXAMPLE/a' },
      { Parent: { Image: 'C:\\Windows\\powershell.exe' } },
      { CommandLine: 'cmd.exe' },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events.map((event) => event.matched)).toEqual([true, true, false]);
    }
  });

  it('evaluates boolean conditions, wildcards, and quantifiers', () => {
    const rule = fieldRule(
      `  selection_a:
    EventID: 1
  selection_b:
    EventID: 2
  selection_c:
    EventID: 3`,
      'not (selection_a and selection_b) and 1 of selection_*',
    );

    const result = run(rule, [
      { EventID: 1 },
      { EventID: 2 },
      { EventID: 9 },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events.map((event) => event.matched)).toEqual([true, true, false]);
      expect(result.selections).toEqual(['selection_a', 'selection_b', 'selection_c']);
    }
  });

  it('supports all of them', () => {
    const rule = fieldRule(
      `  selection_a:
    EventID: 1
  selection_b:
    User: alice`,
      'all of them',
    );

    const result = run(rule, [
      { EventID: 1, User: 'alice' },
      { EventID: 1, User: 'bob' },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events.map((event) => event.matched)).toEqual([true, false]);
    }
  });

  it('honours the cased modifier and wildcards', () => {
    const rule = fieldRule(`  selection:
    Name|cased: 'PowerShell*'`);

    const result = run(rule, [
      { Name: 'PowerShell.exe' },
      { Name: 'powershell.exe' },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events.map((event) => event.matched)).toEqual([true, false]);
    }
  });

  it('fails visibly on modifiers outside the subset', () => {
    const rule = fieldRule(`  selection:
    Image|re: '.*powershell.*'`);

    const result = run(rule, [{ Image: 'powershell.exe' }]);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.unsupported.map((item) => item.feature)).toContain('modifier:re');
    expect(result.error).toMatch(/outside the local test subset/iu);
  });

  it('fails visibly on aggregation, time windows, and near', () => {
    const aggregation = run(
      fieldRule(`  selection:
    EventID: 1`, 'selection | count() > 5'),
      [{ EventID: 1 }],
    );
    expect(aggregation.ok).toBe(false);
    if (!aggregation.ok) {
      expect(aggregation.unsupported.map((item) => item.feature)).toContain('aggregation');
    }

    const timeframe = run(
      `title: Time window
logsource:
  product: windows
detection:
  selection:
    EventID: 1
  timeframe: 5m
  condition: selection
`,
      [{ EventID: 1 }],
    );
    expect(timeframe.ok).toBe(false);
    if (!timeframe.ok) {
      expect(timeframe.unsupported.map((item) => item.feature)).toContain('timeframe');
    }

    const near = run(
      fieldRule(`  selection:
    EventID: 1
  other:
    EventID: 2`, 'selection near other'),
      [{ EventID: 1 }, { EventID: 2 }],
    );
    expect(near.ok).toBe(false);
    if (!near.ok) {
      expect(near.unsupported.map((item) => item.feature)).toContain('near');
    }
  });

  it('rejects unknown selections and malformed conditions', () => {
    const unknown = run(
      fieldRule(`  selection:
    EventID: 1`, 'missing'),
      [{ EventID: 1 }],
    );
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toMatch(/unknown selection/iu);

    const malformed = run(
      fieldRule(`  selection:
    EventID: 1`, 'selection and'),
      [{ EventID: 1 }],
    );
    expect(malformed.ok).toBe(false);
  });

  it('enforces the event count and object-shape limits', () => {
    const rule = fieldRule(`  selection:
    EventID: 1`);
    const tooMany = run(rule, Array.from({ length: SIGMA_MAX_EVENTS + 1 }, () => ({ EventID: 1 })));
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error).toMatch(/500-event limit/iu);

    const notObject = runSigmaLocalTest(rule, '["not an object"]');
    expect(notObject.ok).toBe(false);
    if (!notObject.ok) expect(notObject.error).toMatch(/not a JSON object/iu);
  });

  it('does not use logsource to filter events', () => {
    const result = run(POWERSHELL_RULE, [
      { EventID: 1, Image: 'C:\\Windows\\powershell.exe', CommandLine: ' -enc ' },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events[0]?.matched).toBe(true);
      expect(result.warnings.join(' ')).toMatch(/logsource is displayed as metadata/iu);
    }
  });
});

describe('Sigma local test fixtures', () => {
  function runFixtures(rule: string, cases: unknown) {
    return runSigmaLocalTest(
      rule,
      JSON.stringify({ format: 'bluekit.sigma.fixtures', cases }),
    );
  }

  const encoded = {
    Image: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    CommandLine: 'powershell.exe -NoProfile -enc SQBFAFgA',
  };
  const notepad = {
    Image: 'C:\\Windows\\System32\\notepad.exe',
    CommandLine: 'notepad.exe C:\\notes.txt',
  };

  it('labels cases and reports expectation pass and fail counts', () => {
    const result = runFixtures(POWERSHELL_RULE, [
      { name: 'encoded command', expect: 'match', event: encoded },
      { name: 'notepad', expect: 'no-match', event: notepad },
      { name: 'wrong label', expect: 'match', event: notepad },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('fixtures');
    expect(result.expectations).toEqual({ total: 3, passed: 2, failed: 1 });
    expect(result.events[0]).toMatchObject({
      label: 'encoded command',
      expected: true,
      passed: true,
      matched: true,
    });
    expect(result.events[1]).toMatchObject({
      label: 'notepad',
      expected: false,
      passed: true,
      matched: false,
    });
    expect(result.events[2]).toMatchObject({
      label: 'wrong label',
      expected: true,
      passed: false,
      matched: false,
    });
    expect(result.warnings.join(' ')).toMatch(/1 of 3 fixture expectations did not match/iu);
    expect(result.warnings.join(' ')).toMatch(/author-supplied labels/iu);
  });

  it('keeps a mismatched expectation as a result, not a test failure', () => {
    const result = runFixtures(POWERSHELL_RULE, [
      { expect: 'no-match', event: encoded },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.matchedCount).toBe(1);
    expect(result.expectations).toEqual({ total: 1, passed: 0, failed: 1 });
    expect(result.events[0]?.passed).toBe(false);
  });

  it('does not warn about mismatches when every expectation passes', () => {
    const result = runFixtures(POWERSHELL_RULE, [
      { expect: 'match', event: encoded },
      { expect: 'no-match', event: notepad },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.expectations).toEqual({ total: 2, passed: 2, failed: 0 });
    expect(result.warnings.join(' ')).not.toMatch(/did not match/iu);
  });

  it('keeps raw event arrays unlabelled', () => {
    const result = run(POWERSHELL_RULE, [encoded, notepad]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('events');
    expect(result.expectations).toEqual({ total: 0, passed: 0, failed: 0 });
    expect(result.events[0]?.label).toBeNull();
    expect(result.events[0]?.expected).toBeNull();
    expect(result.events[0]?.passed).toBeNull();
  });

  it('treats an event with an unrelated format field as a raw event', () => {
    const rule = fieldRule(`  selection:
    EventID: 1`);
    const result = run(rule, [{ format: 'evtx', EventID: 1 }]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mode).toBe('events');
      expect(result.events[0]?.matched).toBe(true);
    }
  });

  it('rejects a mistyped fixture format instead of treating it as an event', () => {
    const result = runSigmaLocalTest(
      POWERSHELL_RULE,
      JSON.stringify({ format: 'bluekit.sigma.fixture', cases: [] }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Unknown fixture format/iu);
  });

  it('rejects malformed fixture documents and cases', () => {
    const malformed: Array<[unknown, RegExp]> = [
      [{ format: 'bluekit.sigma.fixtures' }, /cases" array/iu],
      [{ format: 'bluekit.sigma.fixtures', cases: [], extra: true }, /unknown key "extra"/iu],
      [{ format: 'bluekit.sigma.fixtures', cases: [] }, /no cases/iu],
      [{ format: 'bluekit.sigma.fixtures', cases: ['nope'] }, /not a JSON object/iu],
      [
        {
          format: 'bluekit.sigma.fixtures',
          cases: [{ expected: 'match', event: {} }],
        },
        /unknown key "expected"/iu,
      ],
      [
        { format: 'bluekit.sigma.fixtures', cases: [{ event: {} }] },
        /needs "expect"/iu,
      ],
      [
        { format: 'bluekit.sigma.fixtures', cases: [{ expect: 'maybe', event: {} }] },
        /needs "expect"/iu,
      ],
      [
        { format: 'bluekit.sigma.fixtures', cases: [{ expect: 'match' }] },
        /needs an event JSON object/iu,
      ],
      [
        { format: 'bluekit.sigma.fixtures', cases: [{ name: '   ', expect: 'match', event: {} }] },
        /empty name/iu,
      ],
      [
        {
          format: 'bluekit.sigma.fixtures',
          cases: [{ name: 'x'.repeat(121), expect: 'match', event: {} }],
        },
        /exceeds 120 characters/iu,
      ],
      [
        {
          format: 'bluekit.sigma.fixtures',
          cases: Array.from({ length: SIGMA_MAX_EVENTS + 1 }, () => ({
            expect: 'match',
            event: {},
          })),
        },
        /500-case limit/iu,
      ],
    ];

    for (const [payload, pattern] of malformed) {
      const result = runSigmaLocalTest(POWERSHELL_RULE, JSON.stringify(payload));
      expect(result.ok, pattern.source).toBe(false);
      if (!result.ok) expect(result.error).toMatch(pattern);
    }
  });
});
