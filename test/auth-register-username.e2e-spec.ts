import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

describe('Register without choosing a username (e2e)', () => {
  let app: INestApplication;

  const register = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/register').send(body);

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should register with only an email and a password', async () => {
    const res = await register({
      email: 'ana@example.com',
      password: 'secret123',
    }).expect(201);

    expect(res.body.user.email).toBe('ana@example.com');
    expect(res.body.user.username).toMatch(/^lector_[a-z0-9]{6}$/);
    expect(res.body.accessToken).toEqual(expect.any(String));
  });

  it('should not show the email on the public profile of that reader', async () => {
    const registered = await register({
      email: 'juan.perez@example.com',
      password: 'secret123',
    }).expect(201);
    const username: string = registered.body.user.username;

    const res = await request(app.getHttpServer())
      .get(`/api/users/public/${username}`)
      .expect(200);

    expect(JSON.stringify(res.body)).toContain(username);
    expect(JSON.stringify(res.body)).not.toContain('juan.perez');
  });

  it('should give a different username to each reader who does not choose one', async () => {
    const first = await register({
      email: 'ana@example.com',
      password: 'secret123',
    }).expect(201);
    const second = await register({
      email: 'luis@example.com',
      password: 'secret123',
    }).expect(201);

    expect(first.body.user.username).not.toBe(second.body.user.username);
  });

  it('should keep the same username when that reader logs in', async () => {
    const credentials = { email: 'ana@example.com', password: 'secret123' };
    const registered = await register(credentials).expect(201);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send(credentials)
      .expect(200);

    expect(login.body.user.username).toBe(registered.body.user.username);
  });

  it('should keep the username when the reader chooses one', async () => {
    const res = await register({
      email: 'ana@example.com',
      username: 'ana_2',
      password: 'secret123',
    }).expect(201);

    expect(res.body.user.username).toBe('ana_2');
  });

  it('should still refuse an invalid username when one is sent', async () => {
    const res = await register({
      email: 'ana@example.com',
      username: 'ana pérez!',
      password: 'secret123',
    }).expect(400);

    expect(res.body.message).toEqual(
      expect.arrayContaining([expect.stringContaining('username solo puede')]),
    );
  });

  it('should refuse an empty username instead of treating it as missing', async () => {
    const res = await register({
      email: 'ana@example.com',
      username: '',
      password: 'secret123',
    }).expect(400);

    expect(res.body.message).toEqual(
      expect.arrayContaining([
        'username must be longer than or equal to 3 characters',
      ]),
    );
  });
});