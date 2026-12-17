import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  Inject,
  Injectable,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { detectImage, IMAGE_MIME_TYPES, ImageExtension } from './image-type';
import { UPLOADS_DIR } from './uploads.constants';

// Solo se sirven nombres que generamos nosotros: un UUID y una extensión permitida.
const STORED_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/;

export interface StoredImage {
  filename: string;
  mimeType: string;
  size: number;
}

@Injectable()
export class UploadsService {
  constructor(@Inject(UPLOADS_DIR) private readonly dir: string) {}

  async saveImage(buffer: Buffer): Promise<StoredImage> {
    const image = detectImage(buffer);
    if (!image) {
      throw new UnsupportedMediaTypeException(
        'El archivo no es una imagen válida (jpg, png, gif o webp)',
      );
    }

    const filename = `${randomUUID()}.${image.extension}`;
    await mkdir(this.dir, { recursive: true });
    // 'wx': falla si el archivo ya existe, así nunca se pisa una imagen.
    await writeFile(join(this.dir, filename), buffer, { flag: 'wx' });

    return { filename, mimeType: image.mimeType, size: buffer.length };
  }

  async readImage(
    filename: string,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const match = STORED_NAME.exec(filename);
    if (!match) {
      throw new NotFoundException('Imagen no encontrada');
    }
    const extension = match[1] as ImageExtension;

    try {
      const buffer = await readFile(join(this.dir, filename));
      return { buffer, mimeType: IMAGE_MIME_TYPES[extension] };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Imagen no encontrada');
      }
      throw error;
    }
  }
}