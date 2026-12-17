import { INestApplication, ValidationPipe } from '@nestjs/common';

export interface ConfigureAppOptions {
  // Orígenes del front que pueden llamar a la API desde el navegador.
  // Sin orígenes, CORS queda apagado.
  corsOrigins?: string[];
}

export const configureApp = (
  app: INestApplication,
  options: ConfigureAppOptions = {},
): void => {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (options.corsOrigins && options.corsOrigins.length > 0) {
    app.enableCors({
      origin: options.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    });
  }
};