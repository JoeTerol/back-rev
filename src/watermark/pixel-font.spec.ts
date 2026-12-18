import { GLYPH_HEIGHT, GLYPH_WIDTH, glyphFor, textMask } from './pixel-font';

const SUPPORTED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@._-+?';

describe('pixel font', () => {
  it('should draw every supported character as 7 rows of 5 pixels with some ink', () => {
    for (const char of SUPPORTED) {
      const rows = glyphFor(char);

      expect(rows).toHaveLength(GLYPH_HEIGHT);
      for (const row of rows) {
        expect(row).toMatch(/^[#.]{5}$/);
      }
      expect(rows.join('')).toContain('#');
    }
  });

  it('should draw each supported character differently from the others', () => {
    const drawings = new Set(
      [...SUPPORTED].map((char) => glyphFor(char).join('/')),
    );

    expect(drawings.size).toBe(SUPPORTED.length);
  });

  it('should draw lowercase letters like uppercase ones', () => {
    expect(glyphFor('a')).toEqual(glyphFor('A'));
    expect(glyphFor('z')).toEqual(glyphFor('Z'));
  });

  it('should draw a question mark for what it does not know', () => {
    expect(glyphFor('é')).toEqual(glyphFor('?'));
    expect(glyphFor('😀')).toEqual(glyphFor('?'));
  });

  it('should lay the text out with one empty column between characters', () => {
    const mask = textMask('AB');

    expect(GLYPH_WIDTH).toBe(5);
    expect(mask.width).toBe(2 * GLYPH_WIDTH + 1);
    expect(mask.height).toBe(GLYPH_HEIGHT);
    expect(mask.pixels).toHaveLength(mask.width * mask.height);

    const columnIsEmpty = (column: number) =>
      Array.from({ length: mask.height }).every(
        (_, row) => mask.pixels[row * mask.width + column] === 0,
      );
    expect(columnIsEmpty(GLYPH_WIDTH)).toBe(true);
    expect(columnIsEmpty(0)).toBe(false);
  });

  it('should answer an empty mask for an empty text', () => {
    const mask = textMask('');

    expect(mask.width).toBe(0);
    expect(mask.pixels).toHaveLength(0);
  });
});