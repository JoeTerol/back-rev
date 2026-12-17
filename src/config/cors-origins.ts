const ORIGIN_FORMAT = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/;

// Convierte CORS_ORIGINS ("origen1, origen2") en una lista de orígenes válidos.
// Sin valor devuelve una lista vacía, y con eso CORS queda apagado.
export const parseCorsOrigins = (value: unknown): string[] => {
  if (typeof value !== 'string') {
    return [];
  }

  return value
    .split(',')
    .map((origin) => origin.trim().toLowerCase())
    .filter((origin) => origin.length > 0)
    .map((origin) => {
      if (!ORIGIN_FORMAT.test(origin)) {
        throw new Error(
          `CORS_ORIGINS tiene un origen inválido: "${origin}". Usá el formato http://localhost:8000 o https://dominio.com, sin barra final y separados por coma`,
        );
      }
      return origin;
    });
};