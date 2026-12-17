import { parsePaymentInfo } from '../payment/payment-info';
import { parseCorsOrigins } from './cors-origins';

export const DEV_JWT_SECRET = 'dev-only-secret-do-not-use-in-production';
const MIN_SECRET_LENGTH = 32;

export const validateEnv = (
  config: Record<string, unknown>,
): Record<string, unknown> => {
  const nodeEnv = String(config.NODE_ENV ?? 'development');

  const port = String(config.PORT ?? '3000');
  if (!/^\d+$/.test(port)) {
    throw new Error('PORT debe ser un número');
  }

  // Falla al arrancar si la lista de orígenes permitidos está mal escrita.
  parseCorsOrigins(config.CORS_ORIGINS);

  // Falla al arrancar si el link o el monto de pago están mal escritos.
  const payment = parsePaymentInfo(config);

  const secret = config.JWT_ACCESS_SECRET;
  if (nodeEnv === 'production') {
    const valid =
      typeof secret === 'string' &&
      secret.length >= MIN_SECRET_LENGTH &&
      secret !== DEV_JWT_SECRET;
    if (!valid) {
      throw new Error(
        `JWT_ACCESS_SECRET es obligatorio en producción, de al menos ${MIN_SECRET_LENGTH} caracteres y distinto del de desarrollo`,
      );
    }

    // El link es opcional: con el alias alcanza para transferir.
    if (
      payment.alias === null ||
      payment.holder === null ||
      payment.amount === null
    ) {
      throw new Error(
        'En producción hacen falta PAYMENT_ALIAS, PAYMENT_HOLDER y PAYMENT_AMOUNT',
      );
    }
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
    PORT: port,
    JWT_ACCESS_SECRET:
      typeof secret === 'string' && secret.length > 0 ? secret : DEV_JWT_SECRET,
  };
};