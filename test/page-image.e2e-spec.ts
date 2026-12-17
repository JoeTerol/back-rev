import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Role } from '../src/common/roles.enum';
import { configureApp } from '../src/configure-app';
import { IssuePage } from '../src/issues/issue-page.entity';
import { IssueStatus } from '../src/issues/issue-status.enum';
import { Issue } from '../src/issues/issue.entity';
import { User } from '../src/users/user.entity';
import { UsersService } from '../src/users/users.service';

const filler = Buffer.from('datos-de-prueba');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  filler,
]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler]);

const PNG_FILE = '3fe9795b-5d3f-4f9f-97ac-0d7ccb6b8f5e.png';
const JPG_FILE = '6c1f0a52-8f3e-4c1d-9d7a-1b2c3d4e5f60.jpg';

const LOCKED_MESSAGE = 'Esta página es solo para lectores con suscripción';

interface Account {
  id: string;
  token: string;
}

describe('Reading the image of a page (e2e)', () => {
  let app: INestApplication;
  let dir: string;
  let issues: Repository<Issue>;
  let pages: Repository<IssuePage>;
  let users: Repository<User>;
  let reader: Account;
  let subscriber: Account;
  let expired: Account;
  let editor: Account;

  const register = async (
    username: string,
    premiumUntil: Date | null = null,
  ): Promise<Account> => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `${username}@example.com`,
        username,
        password: 'secret123',
      })
      .expect(201);
    if (premiumUntil) {
      await users.update({ id: res.body.user.id }, { premiumUntil });
    }
    return { id: res.body.user.id, token: res.body.accessToken };
  };

  // Tres páginas: la 1 con un PNG, la 2 con un JPG y la 3 sin imagen.
  const seedIssue = async (
    slug: string,
    options: { isPremium?: boolean; status?: IssueStatus } = {},
  ) => {
    const issue = await issues.save(
      issues.create({
        title: `Edición ${slug}`,
        slug,
        status: options.status ?? IssueStatus.PUBLISHED,
        isPremium: options.isPremium ?? false,
      }),
    );
    await pages.save([
      pages.create({ issueId: issue.id, pageNumber: 1, imageFile: PNG_FILE }),
      pages.create({ issueId: issue.id, pageNumber: 2, imageFile: JPG_FILE }),
      pages.create({ issueId: issue.id, pageNumber: 3 }),
    ]);
    return issue;
  };

  const image = (slug: string, pageNumber: number | string, token?: string) => {
    const req = request(app.getHttpServer()).get(
      `/api/issues/${slug}/pages/${pageNumber}/image`,
    );
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'revista-private-'));
    process.env.PRIVATE_UPLOADS_DIR = dir;
    await writeFile(join(dir, PNG_FILE), PNG);
    await writeFile(join(dir, JPG_FILE), JPG);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    issues = app.get(getRepositoryToken(Issue));
    pages = app.get(getRepositoryToken(IssuePage));
    users = app.get(getRepositoryToken(User));

    const day = 24 * 60 * 60 * 1000;
    reader = await register('lector');
    subscriber = await register('suscriptora', new Date(Date.now() + day));
    expired = await register('vencida', new Date(Date.now() - day));
    editor = await register('editor');
    await app.get(UsersService).updateRole(editor.id, Role.EDITOR);
  });

  afterEach(async () => {
    await app.close();
    delete process.env.PRIVATE_UPLOADS_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  describe('in a free edition', () => {
    it('should answer 401 without a session', async () => {
      await seedIssue('octubre-2026');

      await image('octubre-2026', 1).expect(401);
    });

    it('should show the image to a reader with a session, without letting anyone keep a copy', async () => {
      await seedIssue('octubre-2026');

      const res = await image('octubre-2026', 1, reader.token).expect(200);

      expect(res.headers['content-type']).toContain('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.body.equals(PNG)).toBe(true);
    });

    it('should give each page its own image', async () => {
      await seedIssue('octubre-2026');

      const res = await image('octubre-2026', 2, reader.token).expect(200);

      expect(res.headers['content-type']).toContain('image/jpeg');
      expect(res.body.equals(JPG)).toBe(true);
    });
  });

  describe('in a premium edition', () => {
    it('should answer 401 without a session, even for the cover', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      await image('premium-2026', 1).expect(401);
    });

    it('should show the cover to a reader without a subscription', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      const res = await image('premium-2026', 1, reader.token).expect(200);

      expect(res.body.equals(PNG)).toBe(true);
    });

    it('should answer 403 for the other pages to a reader without a subscription', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      const res = await image('premium-2026', 2, reader.token).expect(403);

      expect(res.body.message).toBe(LOCKED_MESSAGE);
    });

    it('should answer 403 also for a locked page that has no image', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      const res = await image('premium-2026', 3, reader.token).expect(403);

      expect(res.body.message).toBe(LOCKED_MESSAGE);
    });

    it('should answer 403 when the subscription already ended', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      await image('premium-2026', 2, expired.token).expect(403);
    });

    it('should show every page to a subscriber', async () => {
      await seedIssue('premium-2026', { isPremium: true });

      const res = await image('premium-2026', 2, subscriber.token).expect(200);

      expect(res.body.equals(JPG)).toBe(true);
    });
  });

  describe('when there is nothing to show', () => {
    it('should answer 404 for a draft, even to a subscriber', async () => {
      await seedIssue('borrador-2026', { status: IssueStatus.DRAFT });

      const res = await image('borrador-2026', 1, subscriber.token).expect(404);

      expect(res.body.message).toBe('Edición no encontrada');
    });

    it('should answer 404 for an edition that does not exist', async () => {
      const res = await image('no-existe', 1, reader.token).expect(404);

      expect(res.body.message).toBe('Edición no encontrada');
    });

    it.each([99, 0])(
      'should answer 404 for the page number %s',
      async (pageNumber) => {
        await seedIssue('octubre-2026');

        const res = await image(
          'octubre-2026',
          pageNumber,
          reader.token,
        ).expect(404);

        expect(res.body.message).toBe('Página no encontrada');
      },
    );

    it('should answer 404 for a page that has no image', async () => {
      await seedIssue('octubre-2026');

      const res = await image('octubre-2026', 3, reader.token).expect(404);

      expect(res.body.message).toBe('La página no tiene imagen');
    });

    it('should answer 404 when the file is missing from the folder', async () => {
      await seedIssue('octubre-2026');
      await unlink(join(dir, PNG_FILE));

      const res = await image('octubre-2026', 1, reader.token).expect(404);

      expect(res.body.message).toBe('Imagen no encontrada');
    });

    it.each(['abc', '1.5'])(
      'should answer 400 when the page number is %s',
      async (pageNumber) => {
        await seedIssue('octubre-2026');

        await image('octubre-2026', pageNumber, reader.token).expect(400);
      },
    );
  });

  it('should follow the page, not its old number, when pages are reordered', async () => {
    const issue = await seedIssue('octubre-2026');
    const second = await pages.findOneByOrFail({
      issueId: issue.id,
      pageNumber: 2,
    });

    await request(app.getHttpServer())
      .patch(`/api/admin/issues/${issue.id}/pages/${second.id}`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ position: 1 })
      .expect(200);

    const res = await image('octubre-2026', 1, reader.token).expect(200);

    expect(res.body.equals(JPG)).toBe(true);
  });
});