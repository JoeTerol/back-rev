import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  type ApiBodyOptions,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../common/roles.enum';
import { PrivateUploadsService } from './private-uploads.service';
import { MAX_IMAGE_BYTES } from './uploads.constants';
import { UploadsService } from './uploads.service';

interface UploadedImage {
  buffer: Buffer;
}

interface HeaderTarget {
  setHeader(name: string, value: string): void;
}

const FILE_BODY: ApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary' } },
  },
};

@ApiTags('uploads')
@Controller()
export class UploadsController {
  constructor(
    private readonly uploadsService: UploadsService,
    private readonly privateUploads: PrivateUploadsService,
  ) {}

  @Roles(Role.EDITOR, Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Subir una imagen (jpg, png, gif o webp, hasta 5 MB)',
    description:
      'Se verifica el contenido real del archivo. La respuesta trae la url para usar en el contenido de una página.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiBadRequestResponse({ description: 'Falta el archivo' })
  @ApiForbiddenResponse({ description: 'No tenés permiso para hacer esto' })
  @ApiPayloadTooLargeResponse({ description: 'El archivo pesa más de 5 MB' })
  @ApiUnsupportedMediaTypeResponse({
    description: 'El archivo no es una imagen válida',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }),
  )
  @Post('admin/uploads/images')
  async upload(@UploadedFile() file: UploadedImage | undefined) {
    if (!file) {
      throw new BadRequestException('Falta el archivo (campo "file")');
    }

    const stored = await this.uploadsService.saveImage(file.buffer);
    return {
      filename: stored.filename,
      url: `/api/uploads/${stored.filename}`,
      mimeType: stored.mimeType,
      size: stored.size,
    };
  }

  @Public()
  @ApiOperation({ summary: 'Ver una imagen subida' })
  @ApiNotFoundResponse({ description: 'Imagen no encontrada' })
  @Get('uploads/:filename')
  async show(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: HeaderTarget,
  ) {
    const image = await this.uploadsService.readImage(filename);

    // Los headers se ponen recién acá: si la imagen no existe, el 404 no
    // debería quedar guardado en caché por un año.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(image.buffer, { type: image.mimeType });
  }

  @Roles(Role.EDITOR, Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Subir la imagen de una página (privada)',
    description:
      'Igual que la subida común, pero la imagen queda en una carpeta privada: no tiene dirección pública. La respuesta trae solo el nombre del archivo, que se usa en el campo image de la página.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiBadRequestResponse({ description: 'Falta el archivo' })
  @ApiForbiddenResponse({ description: 'No tenés permiso para hacer esto' })
  @ApiPayloadTooLargeResponse({ description: 'El archivo pesa más de 5 MB' })
  @ApiUnsupportedMediaTypeResponse({
    description: 'El archivo no es una imagen válida',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }),
  )
  @Post('admin/uploads/page-images')
  async uploadPageImage(@UploadedFile() file: UploadedImage | undefined) {
    if (!file) {
      throw new BadRequestException('Falta el archivo (campo "file")');
    }

    return this.privateUploads.saveImage(file.buffer);
  }

  @Roles(Role.EDITOR, Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ver la imagen de una página (solo equipo de la revista)',
    description:
      'Para revisar lo que se subió. Los lectores ven las imágenes por la ruta de la edición, que controla quién puede verlas.',
  })
  @ApiForbiddenResponse({ description: 'No tenés permiso para hacer esto' })
  @ApiNotFoundResponse({ description: 'Imagen no encontrada' })
  @Get('admin/uploads/page-images/:filename')
  async showPageImage(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: HeaderTarget,
  ) {
    const image = await this.privateUploads.readImage(filename);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(image.buffer, { type: image.mimeType });
  }
}