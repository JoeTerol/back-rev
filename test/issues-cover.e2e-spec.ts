import { mkdtemp, rm } from 'node:fs/promises';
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
import { IssueStatus } from '../src/issues/issue-status.enum';
import { Issue } from '../src/issues/issue.entity';
import { UsersService } from '../src/users/users.service';

const COVER = '/api/uploads/0b9c1f2e-3d4a-4b5c-8d6e-7f8091a2b3c4.png';
const OTHER_COVER = '/api/uploads/11111111-2222-4333-8444-555555555555.jpg';
const COVER_ERROR =
  'coverUrl tiene que ser la url de una imagen subida a este servidor';
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('datos-de-prueba'),
]);

describe('Issue covers (e2e)', () => {
  let app: INestApplication;
  let issues: Repository<Issue>;
  let dir: string;
  let editorToken: string;

  const createIssue = (body: object) =>
    request(app.getHttpServer())
      .post('/api/admin/issues')
      .set('Authorization', `Bearer ${editorToken}`)
      .send(body);

  const updateIssue = (id: string, body: object) =>
    request(app.getHttpServer())
      .patch(`/api/admin/issues/${id}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send(body);

  const seedPublished = (slug: string, isPremium: boolean) =>
    issues.save(
      issues.create({
        title: `Edición ${slug}`,
        slug,
        status: IssueStatus.PUBLISHED,
        isPremium,
        coverUrl: COVER,
      }),
    );

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'revista-uploads-'));
    process.env.UPLOADS_DIR = dir;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    issues = app.get(getRepositoryToken(Issue));

    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'editor@example.com', password: 'secret123' })
      .expect(201);
    await app.get(UsersService).updateRole(res.body.user.id, Role.EDITOR);
    editorToken = res.body.accessToken;
  });

  afterEach(async () => {
    await app.close();
    delete process.env.UPLOADS_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  describe('setting the cover', () => {
    it('should save the cover when the issue is created', async () => {
      const res = await createIssue({
        title: 'Octubre 2026',
        coverUrl: COVER,
      }).expect(201);

      expect(res.body.coverUrl).toBe(COVER);
    });

    it('should leave the cover empty when none is given', async () => {
      const res = await createIssue({ title: 'Octubre 2026' }).expect(201);

      expect(res.body.coverUrl).toBeNull();
    });

    it('should change the cover and remove it with null', async () => {
      const created = await createIssue({
        title: 'Octubre 2026',
        coverUrl: COVER,
      }).expect(201);

      const changed = await updateIssue(created.body.id, {
        coverUrl: OTHER_COVER,
      }).expect(200);
      const removed = await updateIssue(created.body.id, {
        coverUrl: null,
      }).expect(200);

      expect(changed.body.coverUrl).toBe(OTHER_COVER);
      expect(removed.body.coverUrl).toBeNull();
    });

    it('should keep the cover when another field is edited', async () => {
      const created = await createIssue({
        title: 'Octubre 2026',
        coverUrl: COVER,
      }).expect(201);

      const res = await updateIssue(created.body.id, {
        title: 'Octubre de 2026',
      }).expect(200);

      expect(res.body.coverUrl).toBe(COVER);
    });

    it('should accept the address that the image upload answers with', async () => {
      const upload = await request(app.getHttpServer())
        .post('/api/admin/uploads/images')
        .set('Authorization', `Bearer ${editorToken}`)
        .attach('file', PNG, { filename: 'tapa.png', contentType: 'image/png' })
        .expect(201);

      const res = await createIssue({
        title: 'Octubre 2026',
        coverUrl: upload.body.url,
      }).expect(201);

      expect(res.body.coverUrl).toBe(upload.body.url);
    });

    it.each<[string, string]>([
      ['an address on another site', 'https://example.com/portada.png'],
      ['a path outside the uploads folder', '/api/uploads/../secreto.png'],
      ['a name the upload did not generate', '/api/uploads/portada.png'],
      [
        'a file that is not an image',
        '/api/uploads/0b9c1f2e-3d4a-4b5c-8d6e-7f8091a2b3c4.svg',
      ],
      ['a script', 'javascript:alert(1)'],
    ])('should reject a cover that is %s', async (_name, coverUrl) => {
      const res = await createIssue({ title: 'Octubre 2026', coverUrl }).expect(
        400,
      );

      expect(res.body.message).toEqual([COVER_ERROR]);
    });

    it('should reject an invalid cover when editing too', async () => {
      const created = await createIssue({ title: 'Octubre 2026' }).expect(201);

      const res = await updateIssue(created.body.id, {
        coverUrl: 'https://example.com/portada.png',
      }).expect(400);

      expect(res.body.message).toEqual([COVER_ERROR]);
    });
  });

  describe('showing the cover', () => {
    it('should show the cover of a published issue in the list and in the detail', async () => {
      await seedPublished('octubre-2026', false);

      const list = await request(app.getHttpServer())
        .get('/api/issues')
        .expect(200);
      const detail = await request(app.getHttpServer())
        .get('/api/issues/octubre-2026')
        .expect(200);

      expect(list.body[0].coverUrl).toBe(COVER);
      expect(detail.body.coverUrl).toBe(COVER);
    });

    it('should show the cover of a premium issue to someone who is not logged in', async () => {
      await seedPublished('octubre-2026', true);

      const list = await request(app.getHttpServer())
        .get('/api/issues')
        .expect(200);
      const detail = await request(app.getHttpServer())
        .get('/api/issues/octubre-2026')
        .expect(200);

      expect(list.body[0].coverUrl).toBe(COVER);
      expect(detail.body).toMatchObject({ locked: true, coverUrl: COVER });
    });
  });
});