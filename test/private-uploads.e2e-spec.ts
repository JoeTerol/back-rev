import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Role } from '../src/common/roles.enum';
import { configureApp } from '../src/configure-app';
import { UsersService } from '../src/users/users.service';

const MAX_BYTES = 5 * 1024 * 1024;
const filler = Buffer.from('datos-de-prueba');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  filler,
]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), filler]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x20, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
  filler,
]);

const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
);
const HTML = Buffer.from('<html><body><script>alert(1)</script></body></html>');
const TEXT = Buffer.from('hola, esto no es una imagen');
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x20, 0, 0, 0]),
  Buffer.from('WAVEfmt '),
  filler,
]);

interface Account {
  id: string;
  token: string;
}

describe('Private page images (e2e)', () => {
  let app: INestApplication;
  let publicDir: string;
  let privateDir: string;
  let admin: Account;
  let editor: Account;
  let luis: Account;

  const register = async (username: string, role?: Role): Promise<Account> => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `${username}@example.com`,
        username,
        password: 'secret123',
      })
      .expect(201);
    if (role) {
      await app.get(UsersService).updateRole(res.body.user.id, role);
    }
    return { id: res.body.user.id, token: res.body.accessToken };
  };

  const upload = (token: string | undefined, file: Buffer) => {
    const req = request(app.getHttpServer())
      .post('/api/admin/uploads/page-images')
      .attach('file', file, { filename: 'foto.png', contentType: 'image/png' });
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  const preview = (token: string | undefined, filename: string) => {
    const req = request(app.getHttpServer()).get(
      `/api/admin/uploads/page-images/${filename}`,
    );
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeEach(async () => {
    publicDir = await mkdtemp(join(tmpdir(), 'revista-public-'));
    privateDir = await mkdtemp(join(tmpdir(), 'revista-private-'));
    process.env.UPLOADS_DIR = publicDir;
    process.env.PRIVATE_UPLOADS_DIR = privateDir;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    admin = await register('jefa', Role.ADMIN);
    editor = await register('editor', Role.EDITOR);
    luis = await register('luis');
  });

  afterEach(async () => {
    await app.close();
    delete process.env.UPLOADS_DIR;
    delete process.env.PRIVATE_UPLOADS_DIR;
    await rm(publicDir, { recursive: true, force: true });
    await rm(privateDir, { recursive: true, force: true });
  });

  describe('uploading', () => {
    const accepted: Array<[string, Buffer, string, string]> = [
      ['a JPEG', JPG, 'jpg', 'image/jpeg'],
      ['a PNG', PNG, 'png', 'image/png'],
      ['a GIF', GIF, 'gif', 'image/gif'],
      ['a WebP', WEBP, 'webp', 'image/webp'],
    ];

    it.each(accepted)(
      'should accept %s and answer with its name but no public address',
      async (_name, file, extension, mimeType) => {
        const res = await upload(editor.token, file).expect(201);

        expect(res.body).toEqual({
          filename: expect.stringMatching(
            new RegExp(`^[0-9a-f-]{36}\\.${extension}$`),
          ),
          mimeType,
          size: file.length,
        });
      },
    );

    it('should keep the file in the private folder and not in the public one', async () => {
      const res = await upload(editor.token, PNG).expect(201);

      expect(await readdir(privateDir)).toEqual([res.body.filename]);
      expect(await readdir(publicDir)).toEqual([]);
      const stored = await readFile(join(privateDir, res.body.filename));
      expect(stored.equals(PNG)).toBe(true);
    });

    it('should not be reachable from the public address', async () => {
      const res = await upload(editor.token, PNG).expect(201);

      const found = await request(app.getHttpServer())
        .get(`/api/uploads/${res.body.filename}`)
        .expect(404);

      expect(found.body.message).toBe('Imagen no encontrada');
    });

    it('should let an admin upload too', async () => {
      await upload(admin.token, JPG).expect(201);
    });
  });

  describe('refusing what is not an image', () => {
    const disguised: Array<[string, Buffer]> = [
      ['an SVG', SVG],
      ['an HTML page', HTML],
      ['a text file', TEXT],
      ['a WAV audio', WAV],
    ];

    it.each(disguised)(
      'should refuse %s even if it says it is a PNG',
      async (_name, file) => {
        const res = await upload(editor.token, file).expect(415);

        expect(res.body.message).toBe(
          'El archivo no es una imagen válida (jpg, png, gif o webp)',
        );
        expect(await readdir(privateDir)).toEqual([]);
      },
    );

    it('should answer 400 when the request has no file', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/admin/uploads/page-images')
        .set('Authorization', `Bearer ${editor.token}`)
        .field('nota', 'hola')
        .expect(400);

      expect(res.body.message).toBe('Falta el archivo (campo "file")');
    });

    it('should answer 413 when the file is bigger than 5 MB', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES)]);

      await upload(editor.token, big).expect(413);

      expect(await readdir(privateDir)).toEqual([]);
    });
  });

  describe('who can upload', () => {
    it('should answer 403 to a regular user', async () => {
      await upload(luis.token, PNG).expect(403);

      expect(await readdir(privateDir)).toEqual([]);
    });

    it('should answer 401 without a token', async () => {
      await upload(undefined, PNG).expect(401);
    });
  });

  describe('previewing for the editorial team', () => {
    it('should show the image to an editor, without letting anyone keep a copy', async () => {
      const uploaded = await upload(editor.token, PNG).expect(201);

      const res = await preview(editor.token, uploaded.body.filename).expect(
        200,
      );

      expect(res.headers['content-type']).toContain('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.body.equals(PNG)).toBe(true);
    });

    it('should show it to an admin too', async () => {
      const uploaded = await upload(editor.token, JPG).expect(201);

      await preview(admin.token, uploaded.body.filename).expect(200);
    });

    it('should answer 403 to a regular user', async () => {
      const uploaded = await upload(editor.token, PNG).expect(201);

      await preview(luis.token, uploaded.body.filename).expect(403);
    });

    it('should answer 401 without a token', async () => {
      const uploaded = await upload(editor.token, PNG).expect(201);

      await preview(undefined, uploaded.body.filename).expect(401);
    });

    it('should answer 404 for an image that does not exist', async () => {
      const res = await preview(editor.token, `${randomUUID()}.png`).expect(
        404,
      );

      expect(res.body.message).toBe('Imagen no encontrada');
    });

    const badNames: Array<[string, string]> = [
      ['a path trying to leave the folder', '..%2F..%2Fetc%2Fpasswd'],
      ['an SVG name', `${randomUUID()}.svg`],
      ['a short name', 'abc.png'],
    ];

    it.each(badNames)('should answer 404 for %s', async (_name, filename) => {
      const res = await preview(editor.token, filename).expect(404);

      expect(res.body.message).toBe('Imagen no encontrada');
    });
  });
});