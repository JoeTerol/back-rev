import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PAYMENT_INFO, PaymentInfo } from '../src/payment/payment-info';

describe('Payment info (e2e)', () => {
  let app: INestApplication;

  const configured: PaymentInfo = {
    link: 'https://mpago.la/abc123',
    alias: 'costumbre.popular',
    holder: 'Titular de Prueba',
    amount: 5000,
  };

  const startApp = async (info: PaymentInfo) => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PAYMENT_INFO)
      .useValue(info)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  };

  const registerReader = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'lector@example.com', password: 'secret123' })
      .expect(201);
    return res.body.accessToken as string;
  };

  const getPaymentInfo = (token: string) =>
    request(app.getHttpServer())
      .get('/api/payment-info')
      .set('Authorization', `Bearer ${token}`);

  afterEach(async () => {
    await app.close();
  });

  it('should answer 401 without a token', async () => {
    await startApp(configured);

    await request(app.getHttpServer()).get('/api/payment-info').expect(401);
  });

  it('should give a reader the link, alias, holder and amount to pay', async () => {
    await startApp(configured);
    const token = await registerReader();

    const res = await getPaymentInfo(token).expect(200);

    expect(res.body).toEqual(configured);
  });

  it('should answer null for what is not configured', async () => {
    const nothing: PaymentInfo = {
      link: null,
      alias: null,
      holder: null,
      amount: null,
    };
    await startApp(nothing);
    const token = await registerReader();

    const res = await getPaymentInfo(token).expect(200);

    expect(res.body).toEqual(nothing);
  });
});