import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Role } from '../src/common/roles.enum';
import { configureApp } from '../src/configure-app';
import { User } from '../src/users/user.entity';
import { UsersService } from '../src/users/users.service';

describe('Admin users list (e2e)', () => {
  let app: INestApplication;
  let users: Repository<User>;
  let adminId: string;
  let adminToken: string;

  const register = async (
    username: string,
    role?: Role,
    premiumUntil?: Date,
  ) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `${username}@example.com`,
        username,
        password: 'secret123',
      })
      .expect(201);
    const id: string = res.body.user.id;
    if (role) {
      await app.get(UsersService).updateRole(id, role);
    }
    if (premiumUntil) {
      await users.update({ id }, { premiumUntil });
    }
    return { id, token: res.body.accessToken as string };
  };

  // ana pagó (vence en 2099), bruno pagó pero ya venció, carla nunca pagó.
  const seedReaders = async () => ({
    ana: await register('ana', undefined, new Date('2099-12-31T03:00:00.000Z')),
    bruno: await register(
      'bruno',
      undefined,
      new Date('2020-01-01T00:00:00.000Z'),
    ),
    carla: await register('carla'),
  });

  const list = (query = '', token = adminToken) =>
    request(app.getHttpServer())
      .get(`/api/admin/users${query}`)
      .set('Authorization', `Bearer ${token}`);

  const usernames = (body: { items: { username: string }[] }) =>
    body.items.map((item) => item.username);

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    users = app.get(getRepositoryToken(User));
    const admin = await register('admin', Role.ADMIN);
    adminId = admin.id;
    adminToken = admin.token;
  });

  afterEach(async () => {
    await app.close();
  });

  describe('access', () => {
    it('should answer 401 without a token', async () => {
      await request(app.getHttpServer()).get('/api/admin/users').expect(401);
    });

    it('should answer 403 to a reader', async () => {
      const { ana } = await seedReaders();

      await list('', ana.token).expect(403);
    });

    it('should answer 403 to an editor', async () => {
      const editor = await register('editor', Role.EDITOR);

      await list('', editor.token).expect(403);
    });
  });

  describe('listing', () => {
    it('should list the users with the fields the admin needs and nothing else', async () => {
      await seedReaders();

      const res = await list().expect(200);

      expect(Object.keys(res.body).sort()).toEqual([
        'items',
        'limit',
        'page',
        'total',
      ]);
      expect(res.body).toMatchObject({ total: 4, page: 1, limit: 20 });
      expect(res.body.items).toHaveLength(4);
      expect(Object.keys(res.body.items[0]).sort()).toEqual([
        'banned',
        'createdAt',
        'email',
        'id',
        'isPremium',
        'premiumUntil',
        'role',
        'username',
      ]);
    });

    it('should tell who has premium and until when', async () => {
      await seedReaders();

      const res = await list().expect(200);

      const byName = Object.fromEntries(
        res.body.items.map((user: { username: string }) => [
          user.username,
          user,
        ]),
      );
      expect(byName.ana).toMatchObject({
        isPremium: true,
        premiumUntil: '2099-12-31T03:00:00.000Z',
      });
      expect(byName.bruno).toMatchObject({
        isPremium: false,
        premiumUntil: '2020-01-01T00:00:00.000Z',
      });
      expect(byName.carla).toMatchObject({
        isPremium: false,
        premiumUntil: null,
      });
      expect(byName.admin.role).toBe(Role.ADMIN);
    });

    it('should list only those who paid with paid=true', async () => {
      await seedReaders();

      const res = await list('?paid=true').expect(200);

      expect(usernames(res.body)).toEqual(['ana']);
      expect(res.body.total).toBe(1);
    });

    it('should list only those who did not pay with paid=false, expired or never', async () => {
      await seedReaders();

      const res = await list('?paid=false').expect(200);

      expect(usernames(res.body).sort()).toEqual(['admin', 'bruno', 'carla']);
      expect(res.body.total).toBe(3);
    });

    it('should search by part of the username or the email, ignoring case', async () => {
      await seedReaders();

      const byUsername = await list('?search=ANA').expect(200);
      const byEmail = await list('?search=bruno@exam').expect(200);

      expect(usernames(byUsername.body)).toEqual(['ana']);
      expect(usernames(byEmail.body)).toEqual(['bruno']);
    });

    it('should combine the paid filter with the search', async () => {
      await seedReaders();

      const notPaid = await list('?search=carla&paid=false').expect(200);
      const paid = await list('?search=carla&paid=true').expect(200);

      expect(usernames(notPaid.body)).toEqual(['carla']);
      expect(paid.body).toMatchObject({ items: [], total: 0 });
    });

    it('should paginate, with the newest users first', async () => {
      const { ana, bruno, carla } = await seedReaders();
      await users.update(
        { id: ana.id },
        { createdAt: new Date('2026-01-01T12:00:00.000Z') },
      );
      await users.update(
        { id: bruno.id },
        { createdAt: new Date('2026-01-02T12:00:00.000Z') },
      );
      await users.update(
        { id: carla.id },
        { createdAt: new Date('2026-01-03T12:00:00.000Z') },
      );
      await users.update(
        { id: adminId },
        { createdAt: new Date('2026-01-04T12:00:00.000Z') },
      );

      const first = await list('?limit=2&page=1').expect(200);
      const second = await list('?limit=2&page=2').expect(200);

      expect(usernames(first.body)).toEqual(['admin', 'carla']);
      expect(usernames(second.body)).toEqual(['bruno', 'ana']);
      expect(first.body).toMatchObject({ total: 4, page: 1, limit: 2 });
      expect(second.body).toMatchObject({ total: 4, page: 2, limit: 2 });
    });
  });

  describe('invalid filters', () => {
    it.each<[string, string]>([
      ['?paid=maybe', 'paid must be a boolean value'],
      ['?limit=500', 'limit must not be greater than 100'],
      ['?page=0', 'page must not be less than 1'],
      ['?limit=abc', 'limit must be an integer number'],
      ['?foo=1', 'property foo should not exist'],
    ])('should answer 400 for %s', async (query, message) => {
      const res = await list(query).expect(400);

      expect(res.body.message).toEqual(expect.arrayContaining([message]));
    });
  });
});