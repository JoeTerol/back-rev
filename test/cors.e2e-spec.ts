import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

const FRONT = 'http://localhost:8000';
const PRODUCTION_FRONT = 'https://revistacostumbrepopular.com.ar';
const OTHER = 'http://sitio-malicioso.example';

describe('CORS (e2e)', () => {
  let app: INestApplication;

  const start = async (corsOrigins?: string[]) => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app, { corsOrigins });
    await app.init();
  };

  afterEach(async () => {
    await app.close();
  });

  const call = (origin: string) =>
    request(app.getHttpServer()).get('/api/health').set('Origin', origin);

  const preflight = (origin: string) =>
    request(app.getHttpServer())
      .options('/api/users/me')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');

  it('should send no CORS headers when no origin is configured', async () => {
    await start();

    const res = await call(FRONT).expect(200);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('should allow the configured origin, without credentials', async () => {
    await start([FRONT]);

    const res = await call(FRONT).expect(200);

    expect(res.headers['access-control-allow-origin']).toBe(FRONT);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('should not allow an origin that is not configured', async () => {
    await start([FRONT]);

    const res = await call(OTHER).expect(200);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('should answer the preflight of a request with the Authorization header', async () => {
    await start([FRONT]);

    const res = await preflight(FRONT).expect(204);

    expect(res.headers['access-control-allow-origin']).toBe(FRONT);
    expect(res.headers['access-control-allow-headers']).toMatch(
      /authorization/i,
    );
    expect(res.headers['access-control-allow-methods']).toMatch(/GET/);
  });

  it('should not allow the preflight of an origin that is not configured', async () => {
    await start([FRONT]);

    const res = await preflight(OTHER);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it.each([FRONT, PRODUCTION_FRONT])(
    'should allow %s when several origins are configured',
    async (origin) => {
      await start([FRONT, PRODUCTION_FRONT]);

      const res = await call(origin).expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(origin);
    },
  );

  it('should let the allowed origin read an error response', async () => {
    await start([FRONT]);

    const res = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Origin', FRONT)
      .expect(401);

    expect(res.headers['access-control-allow-origin']).toBe(FRONT);
  });
});