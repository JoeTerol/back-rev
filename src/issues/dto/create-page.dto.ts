import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsObject, IsOptional, Matches, Min } from 'class-validator';

// El nombre que devuelve la subida privada: un UUID y una extensión permitida.
export const PAGE_IMAGE_FILE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/;
export const PAGE_IMAGE_MESSAGE =
  'image tiene que ser el nombre de una imagen subida con /api/admin/uploads/page-images';

export class CreatePageDto {
  @ApiPropertyOptional({
    description: 'Lo que necesite el carrusel: imagen, textos, zonas…',
    example: { image: 'tapa.jpg', caption: 'Gallo criollo' },
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Nombre de la imagen de la página, tal como lo devolvió POST /api/admin/uploads/page-images',
    example: '3fe9795b-5d3f-4f9f-97ac-0d7ccb6b8f5e.webp',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Matches(PAGE_IMAGE_FILE, { message: PAGE_IMAGE_MESSAGE })
  image?: string | null;

  @ApiPropertyOptional({
    description:
      'Lugar de la página en la edición (1 = primera). Si falta, va al final',
    minimum: 1,
    example: 2,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  position?: number;
}