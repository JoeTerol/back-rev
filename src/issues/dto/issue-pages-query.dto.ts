import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class IssuePagesQueryDto {
  @ApiPropertyOptional({
    description:
      'Número de la página desde la que se piden. Se mandan hasta 10 por vez: para seguir, pedí con el nextDesde de la respuesta.',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  desde?: number;
}