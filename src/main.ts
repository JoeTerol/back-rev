import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module';
import { configureApp } from './configure-app';
import { ConfigService } from '@nestjs/config';
import { parseCorsOrigins } from './config/cors-origins';
import { setupSwagger } from './setup-swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });
  const config = app.get(ConfigService);
  configureApp(app, {
    corsOrigins: parseCorsOrigins(config.get('CORS_ORIGINS')),
  });
  if (config.get('NODE_ENV') !== 'production') {
    setupSwagger(app);
  }
  await app.listen(Number(config.get('PORT')));
}
void bootstrap();