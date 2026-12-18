import { PAGES_PER_BATCH, pageBatch } from './page-batch';

const pagesNumbered = (total: number) =>
  Array.from({ length: total }, (_, index) => ({ pageNumber: index + 1 }));

const numbers = (pages: { pageNumber: number }[]) =>
  pages.map((page) => page.pageNumber);

describe('pageBatch', () => {
  it('should send the pages in batches of 10', () => {
    expect(PAGES_PER_BATCH).toBe(10);
  });

  it('should start from the first page when nothing is asked', () => {
    const batch = pageBatch(pagesNumbered(25));

    expect(numbers(batch.pages)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(batch.nextDesde).toBe(11);
  });

  it('should continue where the previous batch ended', () => {
    const batch = pageBatch(pagesNumbered(25), 11);

    expect(numbers(batch.pages)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
    expect(batch.nextDesde).toBe(21);
  });

  it('should send what is left in the last batch and then stop', () => {
    const batch = pageBatch(pagesNumbered(25), 21);

    expect(numbers(batch.pages)).toEqual([21, 22, 23, 24, 25]);
    expect(batch.nextDesde).toBeNull();
  });

  it('should stop right after a batch that ends exactly on the last page', () => {
    const batch = pageBatch(pagesNumbered(10));

    expect(batch.pages).toHaveLength(10);
    expect(batch.nextDesde).toBeNull();
  });

  it('should start from any page, not only from the start of a batch', () => {
    const batch = pageBatch(pagesNumbered(20), 5);

    expect(numbers(batch.pages)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(batch.nextDesde).toBe(15);
  });

  it('should send an empty batch past the last page', () => {
    expect(pageBatch(pagesNumbered(5), 6)).toEqual({
      pages: [],
      nextDesde: null,
    });
  });

  it('should send an empty batch when there are no pages', () => {
    expect(pageBatch([])).toEqual({ pages: [], nextDesde: null });
  });

  it('should go by page number, so a gap in the numbering changes nothing', () => {
    const pages = [1, 2, 3, 20, 21].map((pageNumber) => ({ pageNumber }));

    const batch = pageBatch(pages, 2, 2);

    expect(numbers(batch.pages)).toEqual([2, 3]);
    expect(batch.nextDesde).toBe(20);
  });

  it('should not depend on the order the pages arrive in', () => {
    const pages = [4, 1, 3, 2].map((pageNumber) => ({ pageNumber }));

    const batch = pageBatch(pages, 1, 3);

    expect(numbers(batch.pages)).toEqual([1, 2, 3]);
    expect(batch.nextDesde).toBe(4);
  });

  it('should accept another batch size', () => {
    const batch = pageBatch(pagesNumbered(7), 1, 3);

    expect(numbers(batch.pages)).toEqual([1, 2, 3]);
    expect(batch.nextDesde).toBe(4);
  });

  it('should not change the list it receives', () => {
    const pages = [3, 1, 2].map((pageNumber) => ({ pageNumber }));

    pageBatch(pages, 1, 2);

    expect(numbers(pages)).toEqual([3, 1, 2]);
  });
});