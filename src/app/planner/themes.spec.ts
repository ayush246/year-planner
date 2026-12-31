import { customTheme, themeOf, THEMES } from './themes';

const HEX = /^#[0-9a-f]{6}$/;

describe('themes', () => {
  it.each([...THEMES, customTheme('#c2376c'), customTheme('#808080'), customTheme('#000000')])(
    '$name has a colour for every month',
    (theme) => {
      expect(theme.months).toHaveLength(12);
      for (const color of [...theme.months, theme.tint, theme.grade.tint]) {
        expect(color).toMatch(HEX);
      }
    },
  );

  it('keeps the chosen colour in January', () => {
    // Its lightness may change, so compare which channel leads.
    const [r, g, b] = [1, 3, 5].map((i) =>
      parseInt(customTheme('#d02040').months[0].slice(i, i + 2), 16),
    );
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it('finds a theme by its id', () => {
    expect(themeOf('ocean', '#000000').name).toBe('Ocean');
    expect(themeOf('custom', '#336699').id).toBe('custom');
  });
});
