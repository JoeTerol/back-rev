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

describe('Image uploads (e2e)', () => {
  let app: INestApplication;
  let dir: string;
  let admin: Account;
  let editor: Account;
  let luis: Account;

  const register = async (
    username: string,
    role?: Role,
  ): Promise<Account> => {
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

  // Por defecto el cliente dice que es un PNG: lo que declara no importa.
  const upload = (
    token: string | undefined,
    file: Buffer,
    options = { filename: 'foto.png', contentType: 'image/png' },
  ) => {
    const req = request(app.getHttpServer())
      .post('/api/admin/uploads/images')
      .attach('file', file, options);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'revista-uploads-'));
    process.env.UPLOADS_DIR = dir;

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
    await rm(dir, { recursive: true, force: true });
  });

  describe('uploading', () => {
    const accepted: Array<[string, Buffer, string, string]> = [
      ['a JPEG', JPG, 'jpg', 'image/jpeg'],
      ['a PNG', PNG, 'png', 'image/png'],
      ['a GIF', GIF, 'gif', 'image/gif'],
      ['a WebP', WEBP, 'webp', 'image/webp'],
    ];

    it.each(accepted)(
      'should accept %s and answer with its address',
      async (_name, file, extension, mimeType) => {
        const res = await upload(editor.token, file).expect(201);

        expect(res.body).toEqual({
          filename: expect.stringMatching(
            new RegExp(`^[0-9a-f-]{36}\\.${extension}$`),
          ),
          url: expect.stringMatching(
            new RegExp(`^/api/uploads/[0-9a-f-]{36}\\.${extension}$`),
          ),
          mimeType,
          size: file.length,
        });
        expect(res.body.url).toBe(`/api/uploads/${res.body.filename}`);
      },
    );

    it('should save the file on disk exactly as it came', async () => {
      const res = await upload(editor.token, PNG).expect(201);

      const stored = await readFile(join(dir, res.body.filename));

      expect(stored.equals(PNG)).toBe(true);
    });

    it('should give a different name to every upload, even for the same file', async () => {
      const first = await upload(editor.token, PNG).expect(201);
      const second = await upload(editor.token, PNG).expect(201);

      expect(first.body.filename).not.toBe(second.body.filename);
      expect(await readdir(dir)).toHaveLength(2);
    });

    it('should ignore the name and the type the client declares', async () => {
      const res = await upload(editor.token, PNG, {
        filename: '../../evil.svg',
        contentType: 'image/svg+xml',
      }).expect(201);

      expect(res.body.filename).toMatch(/\.png$/);
      expect(res.body.filename).not.toContain('evil');
      expect(await readdir(dir)).toEqual([res.body.filename]);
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
        expect(await readdir(dir)).toEqual([]);
      },
    );

    it('should answer 400 when the request has no file', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/admin/uploads/images')
        .set('Authorization', `Bearer ${editor.token}`)
        .field('nota', 'hola')
        .expect(400);

      expect(res.body.message).toBe('Falta el archivo (campo "file")');
    });

    it('should answer 400 when the file comes in another field', async () => {
      await request(app.getHttpServer())
        .post('/api/admin/uploads/images')
        .set('Authorization', `Bearer ${editor.token}`)
        .attach('foto', PNG, 'foto.png')
        .expect(400);
    });

    it('should answer 413 when the file is bigger than 5 MB', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES)]);

      await upload(editor.token, big).expect(413);

      expect(await readdir(dir)).toEqual([]);
    });
  });

  describe('who can upload', () => {
    it('should answer 403 to a regular user', async () => {
      await upload(luis.token, PNG).expect(403);

      expect(await readdir(dir)).toEqual([]);
    });

    it('should answer 401 without a token', async () => {
      await upload(undefined, PNG).expect(401);
    });
  });

  describe('reading', () => {
    it('should serve the image to anyone, with safe headers', async () => {
      const uploaded = await upload(editor.token, PNG).expect(201);

      const res = await request(app.getHttpServer())
        .get(uploaded.body.url)
        .expect(200);

      expect(res.headers['content-type']).toContain('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toContain('immutable');
      expect(res.body.equals(PNG)).toBe(true);
    });

    it('should answer 404 for an image that does not exist', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/uploads/${randomUUID()}.png`)
        .expect(404);

      expect(res.body.message).toBe('Imagen no encontrada');
    });

    const badNames: Array<[string, string]> = [
      ['a path trying to leave the folder', '..%2F..%2Fetc%2Fpasswd'],
      ['an SVG name', `${randomUUID()}.svg`],
      ['a short name', 'abc.png'],
      ['a name without extension', randomUUID()],
    ];

    it.each(badNames)(
      'should answer 404 for %s',
      async (_name, filename) => {
        const res = await request(app.getHttpServer())
          .get(`/api/uploads/${filename}`)
          .expect(404);

        expect(res.body.message).toBe('Imagen no encontrada');
      },
    );
  });
});