import { UnprocessableEntityException } from '@nestjs/common';
import type { ZodType } from 'zod';

export type ValidationIssue = { path: string; code: string };

export function rejectInvalidBody(issues: ValidationIssue[]): never {
  throw new UnprocessableEntityException({
    code: 'validation_error',
    message: 'Invalid request body',
    issues,
  });
}

export function validateBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    rejectInvalidBody(
      result.error.issues.flatMap<ValidationIssue>((issue) => {
        const path = issue.path.map(String);
        if (issue.code === 'unrecognized_keys') {
          return issue.keys.map((key) => ({
            path: [...path, key].join('.'),
            code: issue.code,
          }));
        }
        return [{ path: path.join('.'), code: issue.code }];
      }),
    );
  }
  return result.data;
}
