import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { AppModule } from './app.module';

const DEFAULT_CORS_ORIGINS = [
  'https://it-18-aiem-1-capilitan-backend.vercel.app',
  'https://it-18-aiem-1-capilitan.vercel.app',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
];

export async function createApplication() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('etag');
  app.use(express.json({ limit: '7mb' }));
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  app.setGlobalPrefix('api');
  const corsOrigins = new Set(
    [
      ...DEFAULT_CORS_ORIGINS,
      ...(process.env.CORS_ORIGINS ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
      process.env.FRONTEND_URL?.trim(),
    ].filter((origin): origin is string => Boolean(origin)),
  );

  app.enableCors({
    origin: (origin, callback) => {
      const isVercelPreview = (() => {
        if (!origin) return false;
        try {
          const parsedOrigin = new URL(origin);
          return (
            parsedOrigin.protocol === 'https:' &&
            parsedOrigin.hostname.endsWith('.vercel.app')
          );
        } catch {
          return false;
        }
      })();
      if (!origin || corsOrigins.has(origin) || isVercelPreview) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin is not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'x-callback-token',
      'X-Savings-Token',
    ],
    exposedHeaders: ['Content-Disposition'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
  return app;
}

async function bootstrap() {
  const app = await createApplication();
  await app.listen(Number(process.env.PORT ?? 3000));
}

if (require.main === module) {
  void bootstrap();
}
