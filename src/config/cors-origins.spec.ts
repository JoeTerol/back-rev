import { parseCorsOrigins } from './cors-origins';
import { validateEnv } from './env.validation';

describe('parseCorsOrigins', () => {
  it.each([undefined, '', '   ', ' , '])(
    'should return no origins for %p',
    (value) => {
      expect(parseCorsOrigins(value)).toEqual([]);
    },
  );

  it('should read a single origin', () => {
    expect(parseCorsOrigins('http://localhost:8000')).toEqual([
      'http://localhost:8000',
    ]);
  });

  it('should read several origins, trimming spaces and ignoring empty items', () => {
    const value =
      ' http://localhost:8000 , https://revistacostumbrepopular.com.ar ,, ';

    expect(parseCorsOrigins(value)).toEqual([
      'http://localhost:8000',
      'https://revistacostumbrepopular.com.ar',
    ]);
  });

  it('should lowercase the origins, which is how browsers send them', () => {
    expect(parseCorsOrigins('HTTP://LOCALHOST:8000')).toEqual([
      'http://localhost:8000',
    ]);
  });

  it.each([
    '*',
    'localhost:8000',
    'http://localhost:8000/',
    'http://localhost:8000/panel',
    'ftp://example.com',
    'https://',
    'http://a b.com',
  ])('should refuse the invalid origin "%s"', (value) => {
    expect(() => parseCorsOrigins(value)).toThrow(/CORS_ORIGINS/);
  });
});

describe('validateEnv with CORS_ORIGINS', () => {
  it('should refuse an invalid list at startup', () => {
    expect(() => validateEnv({ CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
  });

  it('should accept a valid list', () => {
    expect(() =>
      validateEnv({ CORS_ORIGINS: 'http://localhost:8000' }),
    ).not.toThrow();
  });
});