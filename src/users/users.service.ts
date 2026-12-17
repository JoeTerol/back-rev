import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import {
  FindOptionsWhere,
  IsNull,
  LessThanOrEqual,
  Like,
  MoreThan,
  Repository,
} from 'typeorm';
import { Role } from '../common/roles.enum';
import { generateUsername } from './generate-username';
import { User } from './user.entity';

export interface CreateUserData {
  email: string;
  // Si no viene, se genera uno neutro: el mail no se usa para armarlo.
  username?: string;
  password: string;
}

export interface UserListFilter {
  // true = solo quienes tienen premium vigente; false = solo quienes no.
  paid?: boolean;
  // Parte del email o del nombre de usuario, sin distinguir mayúsculas.
  search?: string;
  page: number;
  limit: number;
}

const GENERATED_USERNAME_ATTEMPTS = 5;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async create(data: CreateUserData): Promise<User> {
    const email = this.normalizeEmail(data.email);

    const emailTaken = await this.users.exists({ where: { email } });
    if (emailTaken) {
      throw new ConflictException('Ya existe una cuenta con ese email');
    }

    if (data.username !== undefined) {
      const usernameTaken = await this.users.exists({
        where: { usernameLower: this.normalizeUsername(data.username) },
      });
      if (usernameTaken) {
        throw new ConflictException('Ese nombre de usuario ya está en uso');
      }
    }
    const username = data.username ?? (await this.generateFreeUsername());

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = this.users.create({
      email,
      username,
      passwordHash,
    });
    return this.users.save(user);
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.users.findOneBy({
      usernameLower: this.normalizeUsername(username),
    });
  }

  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: this.normalizeEmail(email) })
      .getOne();
  }

  // Los más nuevos primero. "Pagó" significa lo mismo que isPremium: un
  // vencimiento en el futuro. En la búsqueda, % y _ funcionan como comodín;
  // alcanza para un uso interno del admin.
  async findPage(
    filter: UserListFilter,
    now: Date,
  ): Promise<{ items: User[]; total: number }> {
    const premiumConditions: FindOptionsWhere<User>[] =
      filter.paid === true
        ? [{ premiumUntil: MoreThan(now) }]
        : filter.paid === false
          ? [{ premiumUntil: IsNull() }, { premiumUntil: LessThanOrEqual(now) }]
          : [{}];

    const term = filter.search?.trim().toLowerCase();
    const searchConditions: FindOptionsWhere<User>[] = term
      ? [{ email: Like(`%${term}%`) }, { usernameLower: Like(`%${term}%`) }]
      : [{}];

    const where = premiumConditions.flatMap((premium) =>
      searchConditions.map((search) => ({ ...premium, ...search })),
    );

    const [items, total] = await this.users.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });
    return { items, total };
  }

  async updateRole(id: string, role: Role): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    user.role = role;
    return this.users.save(user);
  }

  async setBanned(id: string, banned: boolean): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    if (banned && user.role === Role.ADMIN) {
      throw new ForbiddenException('No se puede suspender a un administrador');
    }

    user.banned = banned;
    return this.users.save(user);
  }

  async setPremiumUntil(id: string, premiumUntil: Date | null): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    user.premiumUntil = premiumUntil;
    return this.users.save(user);
  }

  // Los nombres generados tienen 36^6 combinaciones: chocar es casi imposible,
  // pero se verifica igual y se reintenta unas pocas veces.
  private async generateFreeUsername(): Promise<string> {
    for (let attempt = 0; attempt < GENERATED_USERNAME_ATTEMPTS; attempt++) {
      const candidate = generateUsername();
      const taken = await this.users.exists({
        where: { usernameLower: candidate },
      });
      if (!taken) {
        return candidate;
      }
    }
    throw new ConflictException(
      'No se pudo generar un nombre de usuario, probá de nuevo',
    );
  }

  private normalizeEmail(email: string): string {
    return email.toLowerCase();
  }

  private normalizeUsername(username: string): string {
    return username.toLowerCase();
  }
}