import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { IssuePage } from '../src/issues/issue-page.entity';
import { IssueStatus } from '../src/issues/issue-status.enum';
import { Issue } from '../src/issues/issue.entity';
import { User } from '../src/users/user.entity';

interface PageView {
  pageNumber: number;
}

const numbers = (pages: PageView[]) => pages.map((page) => page.pageNumber);

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('Issue pages in batches (e2e)', () => {
  let app: INestApplication;
  let issues: Repository<Issue>;
  let pages: Repository<IssuePage>;
  let users: Repository<User>;

  const get = (url: string, token?: string) => {
    const req = request(app.getHttpServer()).get(url);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  // Una edición publicada con la cantidad de páginas que se pida.
  const seedIssue = async (
    slug: string,
    totalPages: number,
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
    await pages.save(
      range(1, totalPages).map((pageNumber) =>
        pages.create({ issueId: issue.id, pageNumber }),
      ),
    );
    return issue;
  };

  const subscriberToken = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'suscriptora@example.com',
        username: 'suscriptora',
        password: 'secret123',
      })
      .expect(201);
    await users.update(
      { id: res.body.user.id },
      { premiumUntil: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    );
    return res.body.accessToken as string;
  };

  const readerToken = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'lector@example.com',
        username: 'lector',
        password: 'secret123',
      })
      .expect(201);
    return res.body.accessToken as string;
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    issues = app.get(getRepositoryToken(Issue));
    pages = app.get(getRepositoryToken(IssuePage));
    users = app.get(getRepositoryToken(User));
  });

  afterEach(async () => {
    await app.close();
  });

  describe('in a free edition', () => {
    it('should send the first 10 pages when nothing is asked', async () => {
      await seedIssue('octubre-2026', 25);

      const res = await get('/api/issues/octubre-2026').expect(200);

      expect(numbers(res.body.pages)).toEqual(range(1, 10));
      expect(res.body.nextDesde).toBe(11);
      expect(res.body.totalPages).toBe(25);
    });

    it('should send the same as the default when desde is 1', async () => {
      await seedIssue('octubre-2026', 25);

      const first = await get('/api/issues/octubre-2026').expect(200);
      const same = await get('/api/issues/octubre-2026?desde=1').expect(200);

      expect(same.body).toEqual(first.body);
    });

    it('should continue from the page asked in desde', async () => {
      await seedIssue('octubre-2026', 25);

      const res = await get('/api/issues/octubre-2026?desde=11').expect(200);

      expect(numbers(res.body.pages)).toEqual(range(11, 20));
      expect(res.body.nextDesde).toBe(21);
    });

    it('should send what is left in the last batch and say there is no more', async () => {
      await seedIssue('octubre-2026', 25);

      const res = await get('/api/issues/octubre-2026?desde=21').expect(200);

      expect(numbers(res.body.pages)).toEqual(range(21, 25));
      expect(res.body.nextDesde).toBeNull();
    });

    it('should let the reader get every page by following nextDesde', async () => {
      await seedIssue('octubre-2026', 25);
      const received: number[] = [];

      let desde: number | null = 1;
      while (desde !== null) {
        const res = await get(`/api/issues/octubre-2026?desde=${desde}`).expect(
          200,
        );
        received.push(...numbers(res.body.pages));
        desde = res.body.nextDesde as number | null;
      }

      expect(received).toEqual(range(1, 25));
    });

    it('should send a short edition in one batch', async () => {
      await seedIssue('corta-2026', 3);

      const res = await get('/api/issues/corta-2026').expect(200);

      expect(numbers(res.body.pages)).toEqual([1, 2, 3]);
      expect(res.body.nextDesde).toBeNull();
    });

    it('should send no pages and no next batch past the last page', async () => {
      await seedIssue('octubre-2026', 25);

      const res = await get('/api/issues/octubre-2026?desde=99').expect(200);

      expect(res.body.pages).toEqual([]);
      expect(res.body.nextDesde).toBeNull();
      expect(res.body.totalPages).toBe(25);
    });

    it('should send an edition without pages as an empty first batch', async () => {
      await seedIssue('vacia-2026', 0);

      const res = await get('/api/issues/vacia-2026').expect(200);

      expect(res.body.pages).toEqual([]);
      expect(res.body.nextDesde).toBeNull();
    });
  });

  describe('when desde is not valid', () => {
    it.each([
      ['abc', 'desde must be an integer number'],
      ['1.5', 'desde must be an integer number'],
      ['0', 'desde must not be less than 1'],
      ['-3', 'desde must not be less than 1'],
    ])('should answer 400 for desde=%s', async (desde, message) => {
      await seedIssue('octubre-2026', 25);

      const res = await get(`/api/issues/octubre-2026?desde=${desde}`).expect(
        400,
      );

      expect(res.body.message).toContain(message);
    });
  });

  describe('in a premium edition', () => {
    it('should send only the cover to a reader without a subscription, with no next batch', async () => {
      await seedIssue('premium-2026', 25, { isPremium: true });
      const token = await readerToken();

      const res = await get('/api/issues/premium-2026', token).expect(200);

      expect(numbers(res.body.pages)).toEqual([1]);
      expect(res.body.locked).toBe(true);
      expect(res.body.nextDesde).toBeNull();
      expect(res.body.totalPages).toBe(25);
    });

    it('should not let desde get past the cover to a reader without a subscription', async () => {
      await seedIssue('premium-2026', 25, { isPremium: true });
      const token = await readerToken();

      const res = await get('/api/issues/premium-2026?desde=2', token).expect(
        200,
      );

      expect(res.body.pages).toEqual([]);
      expect(res.body.locked).toBe(true);
      expect(res.body.nextDesde).toBeNull();
    });

    it('should not let a visitor without a session get past the cover either', async () => {
      await seedIssue('premium-2026', 25, { isPremium: true });

      const res = await get('/api/issues/premium-2026?desde=11').expect(200);

      expect(res.body.pages).toEqual([]);
      expect(res.body.nextDesde).toBeNull();
    });

    it('should send batches of 10 to a subscriber', async () => {
      await seedIssue('premium-2026', 25, { isPremium: true });
      const token = await subscriberToken();

      const first = await get('/api/issues/premium-2026', token).expect(200);
      const last = await get('/api/issues/premium-2026?desde=21', token).expect(
        200,
      );

      expect(numbers(first.body.pages)).toEqual(range(1, 10));
      expect(first.body.locked).toBe(false);
      expect(first.body.nextDesde).toBe(11);
      expect(numbers(last.body.pages)).toEqual(range(21, 25));
      expect(last.body.nextDesde).toBeNull();
    });
  });

  describe('when there is nothing to show', () => {
    it('should answer 404 for a draft, whatever desde says', async () => {
      await seedIssue('borrador-2026', 25, { status: IssueStatus.DRAFT });

      await get('/api/issues/borrador-2026?desde=11').expect(404);
    });
  });
});