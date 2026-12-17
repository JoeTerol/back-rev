import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsObject, IsOptional, Matches, Min } from 'class-validator';
import { PAGE_IMAGE_FILE, PAGE_IMAGE_MESSAGE } from './create-page.dto';

export class UpdatePageDto {
  @ApiPropertyOptional({
    description: 'Reemplaza el contenido de la página',
    example: { image: 'tapa.jpg', caption: 'Gallo criollo' },
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Cambia la imagen de la página (el nombre que devolvió POST /api/admin/uploads/page-images). Con null se saca',
    example: '3fe9795b-5d3f-4f9f-97ac-0d7ccb6b8f5e.webp',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Matches(PAGE_IMAGE_FILE, { message: PAGE_IMAGE_MESSAGE })
  image?: string | null;

  @ApiPropertyOptional({
    description: 'Mueve la página a este lugar de la edición (1 = primera)',
    minimum: 1,
    example: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  position?: number;
}