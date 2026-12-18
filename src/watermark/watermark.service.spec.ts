import { InternalServerErrorException } from '@nestjs/common';
import sharp from 'sharp';
import { WatermarkService } from './watermark.service';

type Format = 'jpeg' | 'png' | 'webp' | 'gif';

const GRAY = 120;

const solid = (width: number, height: number, format: Format = 'png') =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: GRAY, g: GRAY, b: GRAY },
    },
  })
    .toFormat(format)
    .toBuffer();

const pixelsOf = async (image: Buffer) => {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

describe('WatermarkService', () => {
  const service = new WatermarkService();
  const EMAIL = 'lector@example.com';

  describe('what comes out', () => {
    const formats: Array<[Format, string, string]> = [
      ['jpeg', 'jpeg', 'image/jpeg'],
      ['png', 'png', 'image/png'],
      ['webp', 'webp', 'image/webp'],
      // El GIF sale como PNG: se marca un solo cuadro y se pierde la animación.
      ['gif', 'png', 'image/png'],
    ];

    it.each(formats)(
      'should give back a %s as a %s with the same size',
      async (format, expectedFormat, mimeType) => {
        const input = await solid(300, 200, format);

        const out = await service.stamp(input, EMAIL);

        const meta = await sharp(out.buffer).metadata();
        expect(meta.format).toBe(expectedFormat);
        expect(meta.width).toBe(300);
        expect(meta.height).toBe(200);
        expect(out.mimeType).toBe(mimeType);
      },
    );

    it('should keep a portrait photo upright when it carries a rotation tag', async () => {
      const tagged = await sharp({
        create: {
          width: 100,
          height: 50,
          channels: 3,
          background: { r: GRAY, g: GRAY, b: GRAY },
        },
      })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer();

      const out = await service.stamp(tagged, EMAIL);

      const meta = await sharp(out.buffer).metadata();
      expect(meta.width).toBe(50);
      expect(meta.height).toBe(100);
    });

    it('should work on very small images', async () => {
      const out = await service.stamp(await solid(40, 30), EMAIL);

      const meta = await sharp(out.buffer).metadata();
      expect([meta.width, meta.height]).toEqual([40, 30]);
    });

    it('should work when the text is much wider than the image', async () => {
      const long = `${'a'.repeat(60)}@example.com`;

      const out = await service.stamp(await solid(100, 100), long);

      const meta = await sharp(out.buffer).metadata();
      expect([meta.width, meta.height]).toEqual([100, 100]);
    });

    it('should not choke on characters it cannot draw', async () => {
      const out = await service.stamp(
        await solid(300, 200),
        'ñandú@example.com',
      );

      expect((await sharp(out.buffer).metadata()).width).toBe(300);
    });
  });

  describe('the mark', () => {
    it('should be visible but leave most of the image untouched', async () => {
      const input = await solid(600, 800);

      const out = await service.stamp(input, EMAIL);

      const { data } = await pixelsOf(out.buffer);
      let changed = 0;
      for (let index = 0; index < data.length; index += 3) {
        if (
          data[index] !== GRAY ||
          data[index + 1] !== GRAY ||
          data[index + 2] !== GRAY
        ) {
          changed += 1;
        }
      }
      const share = changed / (data.length / 3);

      expect(share).toBeGreaterThan(0.01);
      expect(share).toBeLessThan(0.4);
    });

    it('should be repeated all over the image, not only in one corner', async () => {
      const out = await service.stamp(await solid(600, 800), EMAIL);

      const { data, width, height } = await pixelsOf(out.buffer);
      const inkIn = (fromRow: number, toRow: number) => {
        for (let row = fromRow; row < toRow; row += 1) {
          for (let column = 0; column < width; column += 1) {
            if (data[(row * width + column) * 3] !== GRAY) {
              return true;
            }
          }
        }
        return false;
      };

      const quarter = Math.floor(height / 4);
      expect(inkIn(0, quarter)).toBe(true);
      expect(inkIn(quarter, 2 * quarter)).toBe(true);
      expect(inkIn(2 * quarter, 3 * quarter)).toBe(true);
      expect(inkIn(3 * quarter, height)).toBe(true);
    });

    it('should be the same every time for the same reader', async () => {
      const input = await solid(300, 200);

      const first = await service.stamp(input, EMAIL);
      const second = await service.stamp(input, EMAIL);

      expect(first.buffer.equals(second.buffer)).toBe(true);
    });

    it('should be different for a different reader', async () => {
      const input = await solid(300, 200);

      const first = await service.stamp(input, 'ana@example.com');
      const second = await service.stamp(input, 'beto@example.com');

      expect(first.buffer.equals(second.buffer)).toBe(false);
    });

    it('should not depend on upper or lower case', async () => {
      const input = await solid(300, 200);

      const lower = await service.stamp(input, 'lector@example.com');
      const mixed = await service.stamp(input, 'Lector@Example.com');

      expect(lower.buffer.equals(mixed.buffer)).toBe(true);
    });
  });

  describe('when the file cannot be read', () => {
    it('should fail instead of handing back the image without the mark', async () => {
      const promise = service.stamp(Buffer.from('no soy una imagen'), EMAIL);

      await expect(promise).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      await expect(promise).rejects.toThrow('No se pudo preparar la imagen');
    });
  });
});