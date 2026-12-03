import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Express, Request, Response } from 'express';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { readConfig } from '../config';
import { configureHttp } from '../http';
import { rateLimit } from './rate-limit';

jest.mock('../config');
const config = jest.mocked(readConfig);

describe('HTTP rate limiting', () => {
  let app: NestExpressApplication;
  let express: Express;

  async function configure(trustProxy: boolean) {
    config.mockReturnValue({
      databaseUrl: 'postgres://localhost/forms_test',
      origin: 'https://forms.example.test',
      mode: 'production',
      port: 3000,
      sessionTtlSeconds: 3600,
      trustProxy,
      useRenderEdgeIp: false,
    });
    const module = await Test.createTestingModule({}).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });
    configureHttp(app);
    express = app.getHttpAdapter().getInstance();
  }

  function tryRequest(
    limit: ReturnType<typeof rateLimit>,
    forwarded?: string,
    peer = '192.0.2.5',
    edgeClient?: string,
  ) {
    const socket = new Socket();
    Object.defineProperty(socket, 'remoteAddress', { value: peer });
    const request = Object.setPrototypeOf(
      new IncomingMessage(socket),
      express.request,
    ) as Request;
    if (forwarded) request.headers['x-forwarded-for'] = forwarded;
    if (edgeClient) request.headers['cf-connecting-ip'] = edgeClient;
    const response = Object.setPrototypeOf(
      new ServerResponse(request),
      express.response,
    ) as Response;
    const next = jest.fn();
    const set = jest.spyOn(response, 'set').mockReturnValue(response);
    const status = jest.spyOn(response, 'status').mockReturnValue(response);
    const json = jest.spyOn(response, 'json').mockReturnValue(response);
    limit(request, response, next);
    return { next, set, status, json };
  }

  afterEach(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  it('uses the direct socket address when proxy trust is disabled', async () => {
    await configure(false);
    const limit = rateLimit(1);
    expect(tryRequest(limit, '198.51.100.1').next).toHaveBeenCalledTimes(1);
    expect(tryRequest(limit, '198.51.100.2').status).toHaveBeenCalledWith(429);
    expect(
      tryRequest(limit, undefined, '192.0.2.6').next,
    ).toHaveBeenCalledTimes(1);
  });

  it('uses the address nearest the trusted proxy and groups equivalent addresses', async () => {
    await configure(true);
    const limit = rateLimit(1);
    expect(
      tryRequest(limit, '198.51.100.1, ::ffff:192.0.2.10').next,
    ).toHaveBeenCalledTimes(1);
    expect(
      tryRequest(limit, '198.51.100.2, 192.0.2.10').status,
    ).toHaveBeenCalledWith(429);
    expect(tryRequest(limit, '192.0.2.11').next).toHaveBeenCalledTimes(1);
    expect(tryRequest(limit, 'invalid').next).toHaveBeenCalledTimes(1);
    expect(tryRequest(limit).status).toHaveBeenCalledWith(429);
  });

  it('keeps the same Render client quota across edge changes and isolates a second client', async () => {
    await configure(true);
    const limit = rateLimit(1, { useRenderEdgeIp: true });
    expect(
      tryRequest(limit, '192.0.2.1', undefined, '198.51.100.1').next,
    ).toHaveBeenCalled();
    expect(
      tryRequest(limit, '192.0.2.2', undefined, '198.51.100.1').status,
    ).toHaveBeenCalledWith(429);
    expect(
      tryRequest(limit, '192.0.2.2', undefined, '198.51.100.2').next,
    ).toHaveBeenCalled();
    expect(tryRequest(limit, '192.0.2.3').next).toHaveBeenCalled();
    expect(
      tryRequest(limit, '192.0.2.4', undefined, 'invalid').status,
    ).toHaveBeenCalledWith(429);
  });

  it('ignores the edge header outside the Render configuration', async () => {
    await configure(false);
    const limit = rateLimit(1);
    expect(
      tryRequest(limit, undefined, undefined, '198.51.100.1').next,
    ).toHaveBeenCalled();
    expect(
      tryRequest(limit, undefined, undefined, '198.51.100.2').status,
    ).toHaveBeenCalledWith(429);
  });

  it('caps distinct clients without evicting existing counts and resets each minute', async () => {
    await configure(true);
    const clock = jest.spyOn(performance, 'now').mockReturnValue(1000);
    const limit = rateLimit(2, { maxClients: 2 });
    const otherEndpoint = rateLimit(2, { maxClients: 2 });
    expect(tryRequest(limit, '192.0.2.1').next).toHaveBeenCalledTimes(1);
    expect(tryRequest(limit, '192.0.2.2').next).toHaveBeenCalledTimes(1);
    const saturated = tryRequest(limit, '192.0.2.3');
    expect(saturated.status).toHaveBeenCalledWith(429);
    expect(saturated.set).toHaveBeenCalledWith('Retry-After', '60');
    expect(saturated.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'rate_limited' }),
    );
    expect(tryRequest(limit, '192.0.2.1').next).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(60_999);
    const exhausted = tryRequest(limit, '192.0.2.1');
    expect(exhausted.status).toHaveBeenCalledWith(429);
    expect(exhausted.set).toHaveBeenCalledWith('Retry-After', '1');
    expect(tryRequest(otherEndpoint, '192.0.2.1').next).toHaveBeenCalledTimes(
      1,
    );
    clock.mockReturnValue(61_000);
    expect(tryRequest(limit, '192.0.2.3').next).toHaveBeenCalledTimes(1);
  });
});
