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
import { ADMIN_SEED } from '../src/users/admin-seeder.service';

const IMAGE = '3fe9795b-5d3f-4f9f-97ac-0d7ccb6b8f5e.webp';
const OTHER_IMAGE = '6c1f0a52-8f3e-4c1d-9d7a-1b2c3d4e5f60.png';
const INVALID_IMAGE_MESSAGE =
  'image tiene que ser el nombre de una imagen subida con /api/admin/uploads/page-images';

describe('Images of the pages (e2e)', () => {
  let app: INestApplication;
  let issues: Repository<Issue>;
  let pages: Repository<IssuePage>;
  let token: string;

  const root = {
    email: 'root@example.com',
    username: 'root',
    password: 'clave-segura-123',
  };

  const auth = (req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);

  const pagesPath = (issueId: string, pageId?: string) =>
    `/api/admin/issues/${issueId}/pages${pageId ? `/${pageId}` : ''}`;

  const seedIssue = (slug: string, status = IssueStatus.DRAFT) =>
    issues.save(issues.create({ title: `Edición ${slug}`, slug, status }));

  const addPage = (issueId: string, body: object) =>
    auth(request(app.getHttpServer()).post(pagesPath(issueId))).send(body);

  const savedImage = async (pageId: string) =>
    (await pages.findOneByOrFail({ id: pageId })).imageFile;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ADMIN_SEED)
      .useValue(root)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    issues = app.get(getRepositoryToken(Issue));
    pages = app.get(getRepositoryToken(IssuePage));

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: root.email, password: root.password })
      .expect(200);
    token = login.body.accessToken;
  });

  afterEach(async () => {
    await app.close();
  });

  describe('adding a page', () => {
    it('should keep the uploaded image the page points to', async () => {
      const issue = await seedIssue('octubre-2026');

      const res = await addPage(issue.id, {
        data: { name: 'A' },
        image: IMAGE,
      }).expect(201);

      expect(res.body.image).toBe(IMAGE);
      expect(await savedImage(res.body.id)).toBe(IMAGE);
    });

    it('should leave the image empty when none is given', async () => {
      const issue = await seedIssue('octubre-2026');

      const res = await addPage(issue.id, { data: { name: 'A' } }).expect(201);

      expect(res.body.image).toBeNull();
      expect(await savedImage(res.body.id)).toBeNull();
    });

    const invalid: Array<[string, unknown]> = [
      ['a name that is not ours', 'foto.png'],
      ['a path trying to leave the folder', '../../.env'],
      ['an SVG name', '3fe9795b-5d3f-4f9f-97ac-0d7ccb6b8f5e.svg'],
      ['a public address', `/api/uploads/${IMAGE}`],
      ['an empty text', ''],
      ['a number', 123],
    ];

    it.each(invalid)('should refuse %s as the image', async (_name, image) => {
      const issue = await seedIssue('octubre-2026');

      const res = await addPage(issue.id, { image }).expect(400);

      expect(res.body.message).toEqual([INVALID_IMAGE_MESSAGE]);
      expect(await pages.countBy({ issueId: issue.id })).toBe(0);
    });
  });

  describe('editing a page', () => {
    it('should set the image of a page', async () => {
      const issue = await seedIssue('octubre-2026');
      const page = await addPage(issue.id, { data: { name: 'A' } }).expect(201);

      const res = await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, page.body.id)),
      )
        .send({ image: IMAGE })
        .expect(200);

      expect(res.body.image).toBe(IMAGE);
      expect(await savedImage(page.body.id)).toBe(IMAGE);
    });

    it('should keep the image when only the data changes', async () => {
      const issue = await seedIssue('octubre-2026');
      const page = await addPage(issue.id, {
        data: { name: 'A' },
        image: IMAGE,
      }).expect(201);

      const res = await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, page.body.id)),
      )
        .send({ data: { name: 'A corregida' } })
        .expect(200);

      expect(res.body.image).toBe(IMAGE);
      expect(res.body.data).toEqual({ name: 'A corregida' });
    });

    it('should replace the image with another one', async () => {
      const issue = await seedIssue('octubre-2026');
      const page = await addPage(issue.id, { image: IMAGE }).expect(201);

      await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, page.body.id)),
      )
        .send({ image: OTHER_IMAGE })
        .expect(200);

      expect(await savedImage(page.body.id)).toBe(OTHER_IMAGE);
    });

    it('should take the image off with null', async () => {
      const issue = await seedIssue('octubre-2026');
      const page = await addPage(issue.id, { image: IMAGE }).expect(201);

      const res = await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, page.body.id)),
      )
        .send({ image: null })
        .expect(200);

      expect(res.body.image).toBeNull();
      expect(await savedImage(page.body.id)).toBeNull();
    });

    it('should refuse an invalid image and keep the one it had', async () => {
      const issue = await seedIssue('octubre-2026');
      const page = await addPage(issue.id, { image: IMAGE }).expect(201);

      const res = await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, page.body.id)),
      )
        .send({ image: '../../.env' })
        .expect(400);

      expect(res.body.message).toEqual([INVALID_IMAGE_MESSAGE]);
      expect(await savedImage(page.body.id)).toBe(IMAGE);
    });
  });

  describe('listing for the editorial team', () => {
    it('should show the image of each page', async () => {
      const issue = await seedIssue('octubre-2026');
      await addPage(issue.id, { image: IMAGE }).expect(201);
      await addPage(issue.id, {}).expect(201);

      const res = await auth(
        request(app.getHttpServer()).get(pagesPath(issue.id)),
      ).expect(200);

      expect(
        res.body.map((page: { image: string | null }) => page.image),
      ).toEqual([IMAGE, null]);
    });
  });

  describe('reading an edition', () => {
    it('should give the address to ask for each image, never the file name', async () => {
      const issue = await seedIssue('octubre-2026', IssueStatus.PUBLISHED);
      await addPage(issue.id, { image: IMAGE }).expect(201);
      await addPage(issue.id, {}).expect(201);

      const res = await request(app.getHttpServer())
        .get('/api/issues/octubre-2026')
        .expect(200);

      expect(
        res.body.pages.map(
          (page: { imageUrl: string | null }) => page.imageUrl,
        ),
      ).toEqual(['/api/issues/octubre-2026/pages/1/image', null]);
      expect(JSON.stringify(res.body)).not.toContain(IMAGE);
    });

    it('should point to the new number when a page moves', async () => {
      const issue = await seedIssue('octubre-2026', IssueStatus.PUBLISHED);
      await addPage(issue.id, {}).expect(201);
      const second = await addPage(issue.id, { image: IMAGE }).expect(201);

      await auth(
        request(app.getHttpServer()).patch(pagesPath(issue.id, second.body.id)),
      )
        .send({ position: 1 })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get('/api/issues/octubre-2026')
        .expect(200);

      expect(
        res.body.pages.map(
          (page: { imageUrl: string | null }) => page.imageUrl,
        ),
      ).toEqual(['/api/issues/octubre-2026/pages/1/image', null]);
    });
  });
});