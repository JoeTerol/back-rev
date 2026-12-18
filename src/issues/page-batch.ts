// El front pide las páginas de a tantas por vez, para no cargar de golpe una
// revista de decenas de páginas.
export const PAGES_PER_BATCH = 10;

export interface PageBatch<T> {
  pages: T[];
  // Desde qué página seguir con el próximo pedido. null = no hay más.
  nextDesde: number | null;
}

// Devuelve hasta `size` páginas a partir de la página número `desde`.
// Se guía por el número de página, no por la posición en la lista.
export function pageBatch<T extends { pageNumber: number }>(
  pages: readonly T[],
  desde = 1,
  size = PAGES_PER_BATCH,
): PageBatch<T> {
  const rest = pages
    .filter((page) => page.pageNumber >= desde)
    .sort((a, b) => a.pageNumber - b.pageNumber);

  return {
    pages: rest.slice(0, size),
    nextDesde: rest.length > size ? rest[size].pageNumber : null,
  };
}