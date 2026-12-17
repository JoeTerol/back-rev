import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// Saca los espacios de los costados antes de validar.
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Solo la url de una imagen que subimos nosotros con
// POST /api/admin/uploads/images (/api/uploads/<uuid>.<extensión>): nunca
// direcciones de otros sitios.
const COVER_URL =
  /^\/api\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/;

export class CreateIssueDto {
  @ApiProperty({ example: 'Edición de octubre 2026' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Gallos criollos y tradiciones de campo' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @ApiPropertyOptional({
    description:
      'Si es premium, quien no tiene suscripción solo ve las primeras páginas. Por defecto es gratis',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isPremium?: boolean;

  @ApiPropertyOptional({
    description:
      'Portada pública: la url que devuelve POST /api/admin/uploads/images. Al editar, mandá null para sacarla',
    example: '/api/uploads/0b9c1f2e-3d4a-4b5c-8d6e-7f8091a2b3c4.png',
    nullable: true,
  })
  @IsOptional()
  @Matches(COVER_URL, {
    message:
      'coverUrl tiene que ser la url de una imagen subida a este servidor',
  })
  coverUrl?: string | null;
}