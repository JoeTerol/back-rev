// Datos para que el lector pague la suscripción. Salen del .env.
export const PAYMENT_INFO = Symbol('PAYMENT_INFO');

export interface PaymentInfo {
  link: string | null;
  alias: string | null;
  holder: string | null;
  // En pesos, sin decimales.
  amount: number | null;
}

// Lo que no está o está en blanco cuenta como "no configurado".
const clean = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const parseLink = (value: string | null): string | null => {
  if (value !== null && !isHttpsUrl(value)) {
    throw new Error(
      'PAYMENT_LINK debe ser una dirección que empiece con https://',
    );
  }
  return value;
};

const parseAmount = (value: string | null): number | null => {
  if (value === null) {
    return null;
  }
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(
      'PAYMENT_AMOUNT debe ser un número entero mayor a 0, en pesos',
    );
  }
  return Number(value);
};

export const parsePaymentInfo = (
  config: Record<string, unknown>,
): PaymentInfo => ({
  link: parseLink(clean(config.PAYMENT_LINK)),
  alias: clean(config.PAYMENT_ALIAS),
  holder: clean(config.PAYMENT_HOLDER),
  amount: parseAmount(clean(config.PAYMENT_AMOUNT)),
});