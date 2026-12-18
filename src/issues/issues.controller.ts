import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { OptionalAuth } from '../auth/optional-auth.decorator';
import { Public } from '../auth/public.decorator';
import { isPremium, pagesVisibleTo } from '../premium/premium-rules';
import { PrivateUploadsService } from '../uploads/private-uploads.service';
import { User } from '../users/user.entity';
import { WatermarkService } from '../watermark/watermark.service';
import { IssuePagesQueryDto } from './dto/issue-pages-query.dto';
import { Issue } from './issue.entity';
import { pageBatch } from './page-batch';
import { IssuesService } from './issues.service';

interface HeaderTarget {
  setHeader(name: string, value: string): void;
}

@ApiTags('issues')
@Controller('issues')
export class IssuesController {
  constructor(
    private readonly issuesService: IssuesService,
    private readonly privateUploads: PrivateUploadsService,
    private readonly watermark: WatermarkService,
  ) {}

  @Public()
  @ApiOperation({ summary: 'Listar las ediciones publicadas' })
  @Get()
  async list() {
    const issues = await this.issuesService.findPublished();
    return issues.map((issue) => this.toSummary(issue));
  }

  @OptionalAuth()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ver una edición publicada con sus páginas',
    description:
      'Si la edición es premium y quien la pide no tiene premium (o no inició sesión), trae solo las primeras páginas y locked: true. Las páginas vienen de a 10: si nextDesde no es null, hay más y se piden con ?desde=nextDesde. Cada página con imagen trae imageUrl, la dirección para pedirla.',
  })
  @ApiNotFoundResponse({ description: 'Edición no encontrada' })
  @ApiUnauthorizedResponse({
    description: 'Mandaste un token que no es válido o venció',
  })
  @Get(':slug')
  async show(
    @Param('slug') slug: string,
    @Query() query: IssuePagesQueryDto,
    @CurrentUser() reader: User | undefined,
  ) {
    const issue = await this.issuesService.getPublishedBySlug(slug);
    const access = this.accessTo(issue, reader);
    const batch = pageBatch(access.pages, query.desde);

    return {
      ...this.toSummary(issue),
      locked: access.locked,
      totalPages: access.totalPages,
      nextDesde: batch.nextDesde,
      pages: batch.pages.map((page) => ({
        id: page.id,
        pageNumber: page.pageNumber,
        data: page.data,
        // Nunca el nombre del archivo: la imagen se pide por esta dirección,
        // que exige sesión y revisa si esa página se puede ver.
        imageUrl: page.imageFile
          ? `/api/issues/${issue.slug}/pages/${page.pageNumber}/image`
          : null,
      })),
    };
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ver la imagen de una página de una edición publicada',
    description:
      'Hace falta iniciar sesión. En una edición premium, quien no tiene suscripción vigente solo puede pedir la portada (página 1). La imagen llega con el mail de quien la pide escrito encima, para poder rastrearla si se filtra.',
  })
  @ApiUnauthorizedResponse({ description: 'Falta iniciar sesión' })
  @ApiForbiddenResponse({
    description: 'La página es solo para lectores con suscripción',
  })
  @ApiNotFoundResponse({
    description: 'No existe la edición, la página o su imagen',
  })
  @Get(':slug/pages/:pageNumber/image')
  async pageImage(
    @Param('slug') slug: string,
    @Param('pageNumber', ParseIntPipe) pageNumber: number,
    @CurrentUser() reader: User,
    @Res({ passthrough: true }) res: HeaderTarget,
  ) {
    const issue = await this.issuesService.getPublishedBySlug(slug);
    const page = issue.pages.find((other) => other.pageNumber === pageNumber);
    if (!page) {
      throw new NotFoundException('Página no encontrada');
    }

    // Primero el permiso y después la imagen: así a quien no puede ver la
    // página no se le cuenta si tiene imagen o no.
    if (!this.accessTo(issue, reader).pages.includes(page)) {
      throw new ForbiddenException(
        'Esta página es solo para lectores con suscripción',
      );
    }
    if (!page.imageFile) {
      throw new NotFoundException('La página no tiene imagen');
    }

    const original = await this.privateUploads.readImage(page.imageFile);
    // Cada lector recibe la página con su propio mail encima. Si no se puede
    // poner la marca, falla: nunca se entrega la imagen sin marcar.
    const image = await this.watermark.stamp(original.buffer, reader.email);

    // Nada de caché compartida ni del navegador: cada pedido se revisa.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(image.buffer, { type: image.mimeType });
  }

  private accessTo(issue: Issue, reader: User | undefined) {
    return pagesVisibleTo(issue.pages, {
      editionIsPremium: issue.isPremium,
      readerIsPremium: isPremium(reader?.premiumUntil, new Date()),
    });
  }

  private toSummary(issue: Issue) {
    return {
      id: issue.id,
      title: issue.title,
      slug: issue.slug,
      summary: issue.summary,
      isPremium: issue.isPremium,
      coverUrl: issue.coverUrl,
      createdAt: issue.createdAt,
    };
  }
}