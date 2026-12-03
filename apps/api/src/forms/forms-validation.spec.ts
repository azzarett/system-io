import { UnprocessableEntityException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DraftContents } from './draft';
import { validatePublication } from './publication';
import { normalizeAnswers } from './submission';

const textField = {
  id: randomUUID(),
  type: 'text',
  label: 'Comment',
  required: true,
} satisfies DraftContents['fields'][number];

const choiceField = {
  id: randomUUID(),
  type: 'single_choice',
  label: 'Rating',
  required: true,
  options: [
    { id: randomUUID(), label: 'Good' },
    { id: randomUUID(), label: 'Great' },
  ],
} satisfies DraftContents['fields'][number];

function validationResponse(validate: () => unknown) {
  try {
    validate();
  } catch (error) {
    if (error instanceof UnprocessableEntityException) {
      expect(error.getStatus()).toBe(422);
      return error.getResponse();
    }
    throw error;
  }
  throw new Error('Expected validation to fail');
}

describe('publication validation', () => {
  it('accepts a complete saved definition', () => {
    expect(() =>
      validatePublication({
        title: 'Feedback',
        fields: [textField, choiceField],
      }),
    ).not.toThrow();
  });

  it('reports missing title and questions on an empty saved draft', () => {
    expect(
      validationResponse(() => validatePublication({ title: ' ', fields: [] })),
    ).toMatchObject({
      code: 'validation_error',
      issues: [
        { path: 'title', code: 'required' },
        { path: 'fields', code: 'too_small' },
      ],
    });
  });

  it('rejects blank and duplicate labels and questions with too few options', () => {
    const options = [
      choiceField.options[0],
      { ...choiceField.options[1], label: ' good ' },
      { id: randomUUID(), label: ' ' },
    ];
    expect(
      validationResponse(() =>
        validatePublication({
          title: 'Feedback',
          fields: [
            { ...textField, label: ' ' },
            { ...choiceField, options },
            { ...choiceField, id: randomUUID(), options: [options[0]] },
          ],
        }),
      ),
    ).toMatchObject({
      issues: [
        { path: 'fields.0.label', code: 'required' },
        { path: 'fields.1.options.1.label', code: 'duplicate_label' },
        { path: 'fields.1.options.2.label', code: 'required' },
        { path: 'fields.2.options', code: 'too_small' },
      ],
    });
  });

  it('checks the entire stored structure before publication', () => {
    expect(
      validationResponse(() =>
        validatePublication({
          title: 'Feedback',
          fields: [{ ...textField, options: [] }],
        }),
      ),
    ).toMatchObject({
      issues: [{ path: 'fields.0.options', code: 'unrecognized_keys' }],
    });
  });
});

describe('submission validation', () => {
  const optionalTextField = { ...textField, required: false, id: randomUUID() };
  const optionId = choiceField.options[0].id;
  const fields = [textField, choiceField, optionalTextField];

  it('trims text by code point, preserves option IDs and omits blank optional answers', () => {
    const text = '🌿'.repeat(2000);
    expect(
      normalizeAnswers(fields, {
        answers: {
          [textField.id]: ` ${text}\n`,
          [choiceField.id]: optionId,
          [optionalTextField.id]: ' ',
        },
      }),
    ).toEqual({ [textField.id]: text, [choiceField.id]: optionId });
    expect(
      normalizeAnswers([{ ...choiceField, required: false }], {
        answers: { [choiceField.id]: '' },
      }),
    ).toEqual({});
  });

  it('reports missing required answers including whitespace-only text', () => {
    expect(
      validationResponse(() =>
        normalizeAnswers(fields, { answers: { [textField.id]: ' \n' } }),
      ),
    ).toMatchObject({
      issues: [
        { path: `answers.${textField.id}`, code: 'required' },
        { path: `answers.${choiceField.id}`, code: 'required' },
      ],
    });
  });

  it('rejects an unknown field, a choice from another question and long text', () => {
    const unknownFieldId = randomUUID();
    const foreignOptionId = randomUUID();
    const otherChoiceField = {
      ...choiceField,
      id: randomUUID(),
      required: false,
      options: [{ id: foreignOptionId, label: 'Something else' }],
    };
    expect(
      validationResponse(() =>
        normalizeAnswers([...fields, otherChoiceField], {
          answers: {
            [unknownFieldId]: 'Unknown',
            [textField.id]: '🌿'.repeat(2001),
            [choiceField.id]: foreignOptionId,
          },
        }),
      ),
    ).toMatchObject({
      issues: [
        { path: `answers.${unknownFieldId}`, code: 'unknown_field' },
        { path: `answers.${textField.id}`, code: 'too_big' },
        { path: `answers.${choiceField.id}`, code: 'invalid_option' },
      ],
    });
  });

  it('rejects invalid values and characters PostgreSQL cannot store', () => {
    expect(
      validationResponse(() =>
        normalizeAnswers(fields, {
          answers: {
            [textField.id]: 'Comment\u0000',
            [choiceField.id]: [optionId],
            [optionalTextField.id]: null,
          },
        }),
      ),
    ).toMatchObject({
      issues: [
        { path: `answers.${textField.id}`, code: 'invalid_characters' },
        { path: `answers.${choiceField.id}`, code: 'invalid_type' },
        { path: `answers.${optionalTextField.id}`, code: 'invalid_type' },
      ],
    });
  });

  it('requires an answers object and rejects extra properties', () => {
    expect(
      validationResponse(() => normalizeAnswers(fields, {})),
    ).toMatchObject({ issues: [{ path: 'answers', code: 'invalid_type' }] });
    expect(
      validationResponse(() => normalizeAnswers(fields, { answers: [] })),
    ).toMatchObject({ issues: [{ path: 'answers', code: 'invalid_type' }] });
    expect(
      validationResponse(() =>
        normalizeAnswers(fields, { answers: {}, submitted_at: 'yesterday' }),
      ),
    ).toMatchObject({
      issues: [{ path: 'submitted_at', code: 'unrecognized_keys' }],
    });
    expect(
      validationResponse(() =>
        normalizeAnswers(
          [optionalTextField],
          JSON.parse('{"answers":{"__proto__":{}}}'),
        ),
      ),
    ).toMatchObject({
      issues: [{ path: 'answers.__proto__', code: 'unknown_field' }],
    });
  });
});
