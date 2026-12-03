import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const bodyErrors = new Map([
  ['entity.parse.failed', [400, 'invalid_json', 'Invalid JSON'] as const],
  [
    'entity.too.large',
    [413, 'body_too_large', 'Request body is too large'] as const,
  ],
  ['request.size.invalid', [400, 'request_error', 'Request failed'] as const],
  ['request.aborted', [400, 'request_error', 'Request failed'] as const],
  [
    'charset.unsupported',
    [415, 'unsupported_media_type', 'Unsupported charset'] as const,
  ],
  [
    'encoding.unsupported',
    [415, 'unsupported_media_type', 'Unsupported encoding'] as const,
  ],
]);

export function handleBodyError(
  error: unknown,
  _request: Request,
  response: Response,
  next: NextFunction,
) {
  const type =
    error && typeof error === 'object' && 'type' in error
      ? error.type
      : undefined;
  const match = typeof type === 'string' && bodyErrors.get(type);
  if (!match || response.headersSent) {
    next(error);
    return;
  }
  const [status, code, message] = match;
  response.status(status).json({ code, message });
}

function errorStatus(exception: unknown) {
  const status =
    exception instanceof HttpException
      ? exception.getStatus()
      : exception && typeof exception === 'object' && 'statusCode' in exception
        ? exception.statusCode
        : undefined;
  if (
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 400 &&
    status <= 599
  ) {
    return status;
  }
  return 500;
}

@Catch()
export class ApiErrors implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }

    const status = errorStatus(exception);
    if (status >= 500) {
      response.status(status).json({
        code: 'internal_error',
        message: 'Internal server error',
      });
      return;
    }

    const body = exception instanceof HttpException && exception.getResponse();
    if (
      body &&
      typeof body === 'object' &&
      'code' in body &&
      typeof body.code === 'string' &&
      'message' in body &&
      typeof body.message === 'string'
    ) {
      response.status(status).json({
        code: body.code,
        message: body.message,
        issues: 'issues' in body ? body.issues : undefined,
      });
      return;
    }
    const code = status === 404 ? 'not_found' : 'request_error';
    response
      .status(status)
      .json({ code, message: status === 404 ? 'Not found' : 'Request failed' });
  }
}
