import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readConfig } from './config';
import { ApiErrors, handleBodyError } from './http/api-errors';
import { rateLimit } from './http/rate-limit';

export function configureHttp(app: NestExpressApplication) {
  const { origin, mode, trustProxy, useRenderEdgeIp } = readConfig();
  // Render's public ingress is the only trusted hop when proxy mode is enabled.
  app.set('trust proxy', trustProxy ? 1 : false);
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    if (mode === 'production') {
      res.set('Strict-Transport-Security', 'max-age=31536000');
    }
    next();
  });

  const logger = new Logger('HTTP');
  app.useGlobalFilters(new ApiErrors());
  app.setGlobalPrefix('api');
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.set({ 'Cache-Control': 'no-store', 'X-Request-Id': requestId });
    res.on('finish', () => {
      const route = req.route as { path?: string } | undefined;
      const event = {
        request_id: requestId,
        method: req.method,
        route: route?.path ?? 'api',
        status: res.statusCode,
      };
      if (res.statusCode >= 500) logger.error(event);
      else logger.log(event);
    });
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origins = req.headersDistinct.origin;
    if (origins?.length !== 1 || origins[0] !== origin) {
      res.status(403).json({
        code: 'invalid_origin',
        message: 'Недопустимый источник запроса',
      });
      return;
    }
    if (
      req.headersDistinct['content-type']?.length !== 1 ||
      !req.is('application/json')
    ) {
      res.status(415).json({
        code: 'unsupported_media_type',
        message: 'Требуется application/json',
      });
      return;
    }
    next();
  });
  const http = app.getHttpAdapter();
  http.post('/api/auth/login', rateLimit(20, { useRenderEdgeIp }));
  http.post(
    '/api/public/forms/:public_id/submissions',
    rateLimit(60, { useRenderEdgeIp }),
  );
  app.useBodyParser('json', { limit: '512kb' });
  app.use(handleBodyError);
  http.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  const web = join(__dirname, '../../web/dist');
  app.useStaticAssets(web, { index: false });
  for (const route of [
    '/',
    '/login',
    '/forms',
    '/forms/:form_id',
    '/forms/:form_id/responses',
    '/f/:public_id',
  ]) {
    app
      .getHttpAdapter()
      .get(route, (_req: Request, res: Response, next: NextFunction) => {
        res.sendFile(join(web, 'index.html'), (error) => {
          if (error) next(error);
        });
      });
  }
}
