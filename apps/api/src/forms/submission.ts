import { z } from 'zod';
import {
  rejectInvalidBody,
  validateBody,
  type ValidationIssue,
} from '../http/validation';
import { isStorableText, type DraftContents } from './draft';

function isAnswerObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Keep the raw keys so every unknown field, including "__proto__", is rejected.
const submissionSchema = z.strictObject({
  answers: z.transform((input, context) => {
    if (isAnswerObject(input)) return input;
    context.addIssue({ code: 'invalid_type', expected: 'object', input });
    return z.NEVER;
  }),
});

export type Answers = Record<string, string>;

function answerIssue(
  field: DraftContents['fields'][number],
  value: unknown,
): string | undefined {
  if (value === undefined || value === '') {
    return field.required ? 'required' : undefined;
  }
  if (typeof value !== 'string') return 'invalid_type';
  if (field.type === 'single_choice') {
    return field.options.some(({ id }) => id === value)
      ? undefined
      : 'invalid_option';
  }
  if (Array.from(value).length > 2000) return 'too_big';
  if (!isStorableText(value)) return 'invalid_characters';
}

export function normalizeAnswers(
  fields: DraftContents['fields'],
  body: unknown,
) {
  const { answers } = validateBody(submissionSchema, body);
  const issues: ValidationIssue[] = [];
  const normalized: Answers = {};

  const fieldIds = new Set(fields.map(({ id }) => id));
  for (const id of Object.keys(answers)) {
    if (!fieldIds.has(id)) {
      issues.push({ path: `answers.${id}`, code: 'unknown_field' });
    }
  }

  for (const field of fields) {
    const raw = answers[field.id];
    const value =
      field.type === 'text' && typeof raw === 'string' ? raw.trim() : raw;
    const code = answerIssue(field, value);
    if (code) {
      issues.push({ path: `answers.${field.id}`, code });
    } else if (typeof value === 'string' && value !== '') {
      normalized[field.id] = value;
    }
  }

  if (issues.length) rejectInvalidBody(issues);
  return normalized;
}
