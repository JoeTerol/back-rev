import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../common/roles.enum';
import { isPremium } from '../premium/premium-rules';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { User } from './user.entity';
import { UsersService } from './users.service';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

const toAdminView = (user: User, now: Date) => ({
  id: user.id,
  email: user.email,
  username: user.username,
  role: user.role,
  banned: user.banned,
  createdAt: user.createdAt,
  premiumUntil: user.premiumUntil,
  isPremium: isPremium(user.premiumUntil, now),
});

@ApiTags('admin-users')
@ApiBearerAuth()
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Listar usuarios, con filtro de quién pagó y quién no',
  })
  @ApiForbiddenResponse({ description: 'Solo para administradores' })
  @Get()
  async list(@Query() query: ListUsersQueryDto) {
    const now = new Date();
    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;

    const { items, total } = await this.usersService.findPage(
      { paid: query.paid, search: query.search, page, limit },
      now,
    );

    return {
      items: items.map((user) => toAdminView(user, now)),
      total,
      page,
      limit,
    };
  }
}