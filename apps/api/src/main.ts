import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ConfigError, readConfig } from './config';
import { Database } from './database/database.service';
import { configureHttp } from './http';

async function bootstrap() {
  const config = readConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  configureHttp(app);
  app.enableShutdownHooks();
  try {
    await app.get(Database).query('SELECT 1', []);
  } catch {
    await app.close();
    throw new ConfigError(
      'Cannot connect to PostgreSQL. Check DATABASE_URL and database availability.',
    );
  }
  try {
    await app.listen(
      config.port,
      config.mode === 'production' ? '0.0.0.0' : '127.0.0.1',
    );
  } catch {
    await app.close();
    throw new ConfigError('Cannot listen on PORT. Check port availability.');
  }
}

void bootstrap().catch((error: unknown) => {
  console.error(
    error instanceof ConfigError ? error.message : 'Service startup failed.',
  );
  process.exitCode = 1;
});
