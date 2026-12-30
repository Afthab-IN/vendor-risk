import { describe, expect, it } from 'vitest';
import { escapeCell, toCsv } from './csv';

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell('two\nlines')).toBe('"two\nlines"');
  });
  it('neutralises spreadsheet formulas in text', () => {
    expect(escapeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCell('+1')).toBe("'+1");
    expect(escapeCell('@cmd')).toBe("'@cmd");
    expect(escapeCell(-5)).toBe('-5');
  });
  it('writes CRLF rows and empty cells for null', () => {
    expect(
      toCsv([
        ['a', null, 3],
        ['b', undefined, true],
      ]),
    ).toBe('a,,3\r\nb,,true\r\n');
  });
});
