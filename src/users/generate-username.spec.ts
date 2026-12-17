import { generateUsername } from './generate-username';

describe('generateUsername', () => {
  it('should build a neutral name: "lector_" plus six letters or digits', () => {
    expect(generateUsername()).toMatch(/^lector_[a-z0-9]{6}$/);
  });

  it('should respect the rules of a chosen username', () => {
    const username = generateUsername();

    expect(username.length).toBeGreaterThanOrEqual(3);
    expect(username.length).toBeLessThanOrEqual(30);
    expect(username).toMatch(/^[a-zA-Z0-9_]+$/);
  });

  it('should give a different name each time', () => {
    const names = new Set(Array.from({ length: 50 }, () => generateUsername()));

    expect(names.size).toBe(50);
  });
});