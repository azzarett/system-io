import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { provisionDemoUser } from '../src/auth/demo-user';
import { FormsService } from '../src/forms/forms.service';
import { initializeDatabase } from '../src/database/initialize';
import { configureHttp } from '../src/http';

const origin = 'http://localhost:3000';
const schema = 'forms_test_' + randomUUID().replaceAll('-', '');
const emailA = 'author-a@example.test';
const emailB = 'author-b@example.test';
const password = randomUUID();
const definition = {
  title: 'Обратная связь',
  fields: [
    {
      id: randomUUID(),
      type: 'text',
      label: 'Что понравилось?',
      required: false,
    },
    {
      id: randomUUID(),
      type: 'single_choice',
      label: 'Оценка',
      required: true,
      options: [
        { id: randomUUID(), label: 'Хорошо' },
        { id: randomUUID(), label: 'Отлично' },
      ],
    },
  ],
};

describe('Формы и ответы с PostgreSQL', () => {
  let admin: Pool;
  let app: NestExpressApplication;
  let server: Server;
  let createdSchema = false;
  const originalEnv = process.env;

  async function openApp() {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureHttp(app);
    await app.init();
    server = app.getHttpServer();
  }

  async function login(email: string) {
    const response = await request(server)
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email, password })
      .expect(200);
    expect(response.body).toMatchObject({ email });
    const [cookie] = response.get('Set-Cookie') ?? [];
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
    expect(cookie).toContain('Max-Age=900');
    return cookie.split(';')[0];
  }

  beforeAll(async () => {
    const url = process.env.TEST_DATABASE_URL;
    if (!url)
      throw new Error(
        'Set TEST_DATABASE_URL to a separate local PostgreSQL database',
      );
    admin = new Pool({ connectionString: url });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    createdSchema = true;
    const isolated = new URL(url);
    isolated.searchParams.set('options', '-c search_path=' + schema);
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '3000',
      SESSION_TTL_SECONDS: '900',
      TRUST_PROXY: 'false',
      DATABASE_URL: isolated.toString(),
      APP_ORIGIN: origin,
    };
    const setup = new Pool({ connectionString: isolated.toString() });
    try {
      await initializeDatabase(setup);
      await provisionDemoUser(setup, emailA, password);
      await provisionDemoUser(setup, emailB, password);
      expect(await provisionDemoUser(setup, emailA, randomUUID())).toBe(false);
    } finally {
      await setup.end();
    }
    await openApp();
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (createdSchema) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin?.end();
      process.env = originalEnv;
    }
  });

  it('требует сессию и проверяет учётные данные и origin', async () => {
    await request(server).get('/api/forms').expect(401);
    await request(server)
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: emailA, password: 'incorrect-password' })
      .expect(401);
    await request(server)
      .post('/api/auth/login')
      .set('Origin', 'http://other.test')
      .send({ email: emailA, password })
      .expect(403);
  });

  it('сохраняет оба типа вопросов, переживает перезапуск и изолирует владельцев', async () => {
    const cookieA = await login(emailA);
    const cookieB = await login(emailB);
    const create = await request(server)
      .post('/api/forms')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({})
      .expect(201);
    const created = create.body as { id: string };
    const id = created.id;
    await request(server)
      .put('/api/forms/' + id)
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send(definition)
      .expect(200);
    await app.close();
    await openApp();
    const mine = await request(server)
      .get('/api/forms/' + id)
      .set('Cookie', cookieA)
      .expect(200);
    expect(mine.body).toMatchObject(definition);
    const myList = await request(server)
      .get('/api/forms')
      .set('Cookie', cookieA)
      .expect(200);
    expect(myList.body).toMatchObject({
      items: [{ id, title: definition.title }],
    });
    const otherList = await request(server)
      .get('/api/forms')
      .set('Cookie', cookieB)
      .expect(200);
    expect(otherList.body).toMatchObject({ items: [] });
    await request(server)
      .get('/api/forms/' + id)
      .set('Cookie', cookieB)
      .expect(404);
    await request(server)
      .put('/api/forms/' + id)
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({ ...definition, title: 'Чужая запись' })
      .expect(404);
    await request(server)
      .get('/api/forms/' + id)
      .expect(401);
    await request(server)
      .get('/api/public/forms/' + id)
      .expect(404);
    await request(server)
      .put('/api/forms/' + id)
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ ...definition, fields: [{ type: 'unknown' }] })
      .expect(422);
    const unchanged = await request(server)
      .get('/api/forms/' + id)
      .set('Cookie', cookieA)
      .expect(200);
    expect(unchanged.body).toMatchObject(definition);
    await request(server)
      .post('/api/auth/logout')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({})
      .expect(204);
    await request(server)
      .get('/api/auth/me')
      .set('Cookie', cookieA)
      .expect(401);
  });
  it('отклоняет истёкшую сессию и запрещает изменение без своего Origin', async () => {
    const cookie = await login(emailA);
    await request(server)
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .send({})
      .expect(403);
    await request(server)
      .post('/api/forms')
      .set('Origin', 'null')
      .set('Cookie', cookie)
      .send({})
      .expect(403);
    await request(server)
      .post('/api/forms')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .type('form')
      .send({ title: 'test' })
      .expect(415);
    await request(server).get('/api/auth/me').set('Cookie', cookie).expect(200);
    const tokenHash = createHash('sha256')
      .update(cookie.split('=')[1])
      .digest('hex');
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const { rowCount } = await db.query(
        'UPDATE sessions SET expires_at = now() WHERE token_hash = $1',
        [tokenHash],
      );
      expect(rowCount).toBe(1);
    } finally {
      await db.end();
    }
    await request(server).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('показывает только статус на health и ограничивает вход', async () => {
    const health = await request(server)
      .get('/api/health')
      .expect(200, { status: 'ok' });
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['content-security-policy']).toContain(
      "frame-ancestors 'none'",
    );
    expect(health.headers['access-control-allow-origin']).toBeUndefined();
    // A fresh process has a fresh per-IP counter.
    await app.close();
    await openApp();
    for (let attempt = 0; attempt < 20; attempt++) {
      await write('/auth/login').send({}).expect(422);
    }
    await write('/auth/login')
      .send({})
      .expect('Retry-After', /^\d+$/)
      .expect(429);
    await app.close();
    await openApp();
  });

  it('ограничивает содержимое логов и скрывает внутреннюю ошибку HTTP', async () => {
    const marker = randomUUID();
    const requestPath = '/public/forms/' + marker + '/submissions';
    const unexpected = jest
      .spyOn(app.get(FormsService), 'submit')
      .mockRejectedValueOnce(new Error(marker));
    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    try {
      const result = await write(requestPath)
        .set('Cookie', 'test=' + marker)
        .send({ answers: { text: marker } })
        .expect(500, {
          code: 'internal_error',
          message: 'Internal server error',
        });
      expect(errorLog).toHaveBeenCalledWith({
        request_id: result.headers['x-request-id'],
        method: 'POST',
        route: '/api/public/forms/:id/submissions',
        status: 500,
      });
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain(marker);
    } finally {
      unexpected.mockRestore();
      errorLog.mockRestore();
    }
  });

  function write(path: string, cookie?: string) {
    const operation = request(server)
      .post('/api' + path)
      .set('Origin', origin);
    return cookie ? operation.set('Cookie', cookie) : operation;
  }

  async function newDraft(cookie: string) {
    const created = await write('/forms', cookie).send({}).expect(201);
    return '/forms/' + (created.body as { id: string }).id;
  }

  function save(path: string, cookie: string, body: typeof definition) {
    return request(server)
      .put('/api' + path)
      .set('Origin', origin)
      .set('Cookie', cookie)
      .send(body);
  }

  it('публикует только валидную сохранённую форму, принимает ответы анонимно и закрывает сбор', async () => {
    const owner = await login(emailA);
    const other = await login(emailB);
    const form = await newDraft(owner);
    const results = '/api' + form + '/submissions';

    await write(form + '/publish', owner)
      .send({})
      .expect(422);
    await save(form, owner, definition).expect(200);
    for (const action of ['publish', 'close']) {
      await write(form + '/' + action, other)
        .send({})
        .expect(404);
      await write(form + '/' + action)
        .send({})
        .expect(401);
    }
    await request(server).get(results).set('Cookie', other).expect(404);
    await request(server).get(results).expect(401);
    const published = await write(form + '/publish', owner)
      .send({})
      .expect(200);
    const { public_id: publicId } = published.body as { public_id: string };
    const publicPath = '/public/forms/' + publicId;
    expect(published.body).toMatchObject({
      status: 'published',
      closed_at: null,
    });
    const publicForm = await request(server)
      .get('/api' + publicPath)
      .expect(200);
    expect(publicForm.body).toEqual(definition);
    expect(publicForm.headers['cache-control']).toEqual('no-store');
    await save(form, owner, definition).expect(409);
    await write(form + '/publish', owner)
      .send({})
      .expect(409);

    const choice = definition.fields[1];
    const text = definition.fields[0];
    const submit = (answers: Record<string, unknown>) =>
      write(publicPath + '/submissions').send({ answers });
    const required = await submit({ [text.id]: 'текст' }).expect(422);
    expect(required.body).toMatchObject({
      issues: [{ path: 'answers.' + choice.id, code: 'required' }],
    });
    const selected = choice.options![0].id;
    await submit({ [choice.id]: randomUUID() }).expect(422);
    await submit({ [choice.id]: selected, [randomUUID()]: 'лишний' }).expect(
      422,
    );
    await submit({ [choice.id]: selected, [text.id]: ['не строка'] }).expect(
      422,
    );
    await submit({ [choice.id]: selected, [text.id]: 'а'.repeat(2001) }).expect(
      422,
    );
    await request(server)
      .get(results)
      .set('Cookie', owner)
      .expect(200, { items: [] });

    await submit({ [choice.id]: selected, [text.id]: '  удобно  ' }).expect(
      201,
      { received: true },
    );
    await submit({ [choice.id]: selected, [text.id]: '   ' }).expect(201, {
      received: true,
    });
    await save(form, owner, definition).expect(409);
    const closed = await write(form + '/close', owner)
      .send({})
      .expect(200);
    expect(closed.body).toMatchObject({
      status: 'closed',
      public_id: publicId,
    });
    await write(form + '/close', owner)
      .send({})
      .expect(409);
    await request(server)
      .get('/api' + publicPath)
      .expect(410);
    await submit({ [choice.id]: selected }).expect(410);
    await app.close();
    await openApp();
    const responses = await request(server)
      .get(results)
      .set('Cookie', owner)
      .expect(200);
    const { items } = responses.body as {
      items: {
        id: string;
        submitted_at: string;
        answers: Record<string, string>;
      }[];
    };
    expect(items.map((item) => item.answers)).toEqual([
      { [choice.id]: selected },
      { [text.id]: 'удобно', [choice.id]: selected },
    ]);
    expect(
      items.every(
        (item) => item.id && !Number.isNaN(Date.parse(item.submitted_at)),
      ),
    ).toBe(true);
    await request(server).get(results).set('Cookie', other).expect(404);
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      await initializeDatabase(db);
    } finally {
      await db.end();
    }
    await request(server)
      .get(results)
      .set('Cookie', owner)
      .expect(200, { items });
  });

  it('согласует сохранение с публикацией и приём отправки с закрытием', async () => {
    const owner = await login(emailA);
    const form = await newDraft(owner);
    await save(form, owner, definition).expect(200);
    const [pub, edit] = await Promise.all([
      write(form + '/publish', owner).send({}),
      save(form, owner, { ...definition, title: 'Правка' }),
    ]);
    expect(pub.status).toBe(200);
    expect([200, 409]).toContain(edit.status);
    const publicPath =
      '/public/forms/' + (pub.body as { public_id: string }).public_id;
    const frozen = await request(server)
      .get('/api' + publicPath)
      .expect(200);
    expect(frozen.body).toMatchObject({
      title: edit.status === 200 ? 'Правка' : definition.title,
    });
    const choice = definition.fields[1];
    const [submission, close] = await Promise.all([
      write(publicPath + '/submissions').send({
        answers: { [choice.id]: choice.options![0].id },
      }),
      write(form + '/close', owner).send({}),
    ]);
    expect(close.status).toBe(200);
    expect([201, 410]).toContain(submission.status);
    const results = await request(server)
      .get('/api' + form + '/submissions')
      .set('Cookie', owner)
      .expect(200);
    expect((results.body as { items: unknown[] }).items).toHaveLength(
      submission.status === 201 ? 1 : 0,
    );
  });

  it('возвращает единый формат ошибок и ограничивает частоту обращения к отправке', async () => {
    const path = '/public/forms/' + randomUUID() + '/submissions';
    const invalid = await write(path)
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);
    expect(invalid.body).toMatchObject({ code: 'invalid_json' });
    expect(invalid.headers['x-request-id']).toBeTruthy();
    await write(path)
      .send({ answers: { x: 'a'.repeat(524288) } })
      .expect(413);
    let lastStatus: number | undefined;
    for (let i = 0; i < 61; i++) {
      const response = await write(path).send({ answers: {} });
      lastStatus = response.status;
      if (lastStatus === 429) {
        expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
        expect(response.body).toMatchObject({ code: 'rate_limited' });
        break;
      }
      expect(response.status).toBe(404);
    }
    expect(lastStatus).toBe(429);
  });
});
