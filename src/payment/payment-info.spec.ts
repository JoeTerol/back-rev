import { parsePaymentInfo } from './payment-info';

describe('parsePaymentInfo', () => {
  it('should answer null for everything that is not configured', () => {
    expect(parsePaymentInfo({})).toEqual({
      link: null,
      alias: null,
      holder: null,
      amount: null,
    });
  });

  it('should read the four values, with the amount as a number', () => {
    expect(
      parsePaymentInfo({
        PAYMENT_LINK: 'https://mpago.la/abc123',
        PAYMENT_ALIAS: 'costumbre.popular',
        PAYMENT_HOLDER: 'Titular de Prueba',
        PAYMENT_AMOUNT: '5000',
      }),
    ).toEqual({
      link: 'https://mpago.la/abc123',
      alias: 'costumbre.popular',
      holder: 'Titular de Prueba',
      amount: 5000,
    });
  });

  it('should trim the values and treat blank ones as not configured', () => {
    const info = parsePaymentInfo({
      PAYMENT_ALIAS: '   ',
      PAYMENT_HOLDER: '  Titular de Prueba  ',
      PAYMENT_AMOUNT: '',
    });

    expect(info.alias).toBeNull();
    expect(info.holder).toBe('Titular de Prueba');
    expect(info.amount).toBeNull();
  });

  it.each(['hola', 'http://mpago.la/abc123', 'ftp://mpago.la/abc123'])(
    'should reject a PAYMENT_LINK that is not an https address: %s',
    (link) => {
      expect(() => parsePaymentInfo({ PAYMENT_LINK: link })).toThrow(
        'PAYMENT_LINK',
      );
    },
  );

  it.each(['abc', '0', '-5', '12.5'])(
    'should reject a PAYMENT_AMOUNT that is not a whole number above zero: %s',
    (amount) => {
      expect(() => parsePaymentInfo({ PAYMENT_AMOUNT: amount })).toThrow(
        'PAYMENT_AMOUNT',
      );
    },
  );
});