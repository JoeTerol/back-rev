import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import sharp from 'sharp';
import { GLYPH_HEIGHT, textMask } from './pixel-font';

export interface StampedImage {
  buffer: Buffer;
  mimeType: string;
}

// El texto va inclinado y repetido por toda la imagen, medio transparente:
// se lee, pero no tapa la página, y recortar un pedazo no alcanza para sacarlo.
const ANGLE = -30;
const INK_ALPHA = 120;
const SHADOW_ALPHA = 120;
const MAX_SCALE = 6;

@Injectable()
export class WatermarkService {
  private readonly logger = new Logger(WatermarkService.name);

  // Devuelve la imagen con el texto estampado. Si no se puede, falla: nunca se
  // entrega la imagen sin marca.
  async stamp(image: Buffer, text: string): Promise<StampedImage> {
    try {
      return await this.draw(image, text);
    } catch (error) {
      this.logger.error(
        'No se pudo poner la marca de agua',
        error instanceof Error ? error.stack : String(error),
      );
      throw new InternalServerErrorException('No se pudo preparar la imagen');
    }
  }

  private async draw(image: Buffer, text: string): Promise<StampedImage> {
    const meta = await sharp(image).metadata();
    if (!meta.width || !meta.height) {
      throw new Error('La imagen no tiene medidas');
    }

    // Las fotos de celular traen una etiqueta de giro (5 a 8 = acostadas).
    const turned = (meta.orientation ?? 1) >= 5;
    const width = turned ? meta.height : meta.width;
    const height = turned ? meta.width : meta.height;

    const overlay = await this.overlay(text, width, height);
    const marked = sharp(image)
      .rotate()
      .composite([{ input: overlay, tile: true }]);

    switch (meta.format) {
      case 'jpeg':
        return {
          buffer: await marked.jpeg({ quality: 90 }).toBuffer(),
          mimeType: 'image/jpeg',
        };
      case 'webp':
        return {
          buffer: await marked.webp({ quality: 90 }).toBuffer(),
          mimeType: 'image/webp',
        };
      default:
        // PNG, y también GIF: del GIF se marca un solo cuadro.
        return {
          buffer: await marked.png().toBuffer(),
          mimeType: 'image/png',
        };
    }
  }

  // Un mosaico con el texto una vez, ya inclinado, que se repite por toda la imagen.
  private async overlay(
    text: string,
    width: number,
    height: number,
  ): Promise<Buffer> {
    const mask = textMask(text);
    const scale = Math.min(
      MAX_SCALE,
      Math.max(1, Math.floor((width * 0.5) / Math.max(mask.width, 1))),
    );
    const pad = GLYPH_HEIGHT * scale;
    const tileWidth = mask.width * scale + pad * 2;
    const tileHeight = GLYPH_HEIGHT * scale + pad * 2;
    const shadow = Math.max(1, Math.floor(scale / 2));

    const raw = Buffer.alloc(tileWidth * tileHeight * 4);
    const paint = (left: number, top: number, value: number, alpha: number) => {
      for (let y = 0; y < scale; y += 1) {
        for (let x = 0; x < scale; x += 1) {
          const at = ((top + y) * tileWidth + left + x) * 4;
          raw[at] = value;
          raw[at + 1] = value;
          raw[at + 2] = value;
          raw[at + 3] = alpha;
        }
      }
    };

    // Primero la sombra (negra, corrida) y encima la tinta (blanca): se lee
    // tanto sobre fondos claros como oscuros.
    for (const [value, alpha, offset] of [
      [0, SHADOW_ALPHA, shadow],
      [255, INK_ALPHA, 0],
    ]) {
      for (let y = 0; y < mask.height; y += 1) {
        for (let x = 0; x < mask.width; x += 1) {
          if (mask.pixels[y * mask.width + x] === 1) {
            paint(
              pad + x * scale + offset,
              pad + y * scale + offset,
              value,
              alpha,
            );
          }
        }
      }
    }

    const tilted = await sharp(raw, {
      raw: { width: tileWidth, height: tileHeight, channels: 4 },
    })
      .rotate(ANGLE, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

    // Si el mosaico no entra en la imagen (una imagen muy chica), se achica.
    return sharp(tilted)
      .resize({
        width,
        height,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
  }
}