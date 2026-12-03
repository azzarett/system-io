import { randomUUID } from 'node:crypto';
import { emptyFormCommandSchema, saveDraftSchema } from './draft';

const firstId = 'f0fb7ecf-bc97-46ba-986f-2100abf707a4';
const textField = {
  id: firstId,
  type: 'text',
  label: '  Comment  ',
  required: false,
};
const choiceField = {
  id: randomUUID(),
  type: 'single_choice',
  label: ' ',
  required: true,
  options: [],
};

describe('draft validation', () => {
  it('lets only the server assign a draft ID, owner and status', () => {
    expect(emptyFormCommandSchema.safeParse({}).success).toBe(true);
    expect(emptyFormCommandSchema.safeParse({ id: firstId }).success).toBe(
      false,
    );
    expect(
      emptyFormCommandSchema.safeParse({ owner_id: firstId, status: 'draft' })
        .success,
    ).toBe(false);
  });

  it('normalizes text and allows partially completed drafts', () => {
    expect(
      saveDraftSchema.parse({
        title: '  Feedback  ',
        fields: [textField, choiceField],
      }),
    ).toEqual({
      title: 'Feedback',
      fields: [
        { ...textField, label: 'Comment' },
        { ...choiceField, label: '' },
      ],
    });
    expect(saveDraftSchema.parse({ title: ' ', fields: [] })).toEqual({
      title: '',
      fields: [],
    });
  });

  it('counts trimmed characters by Unicode code point', () => {
    const title = '🌿'.repeat(120);
    expect(
      saveDraftSchema.parse({ title: ` ${title}\n`, fields: [] }).title,
    ).toBe(title);
    expect(
      saveDraftSchema.safeParse({ title: `${title}🌿`, fields: [] }).success,
    ).toBe(false);
  });

  it('enforces field and option count and label length bounds', () => {
    const fields = Array.from({ length: 30 }, () => ({
      ...textField,
      id: randomUUID(),
      label: '🌿'.repeat(200),
    }));
    const options = Array.from({ length: 20 }, () => ({
      id: randomUUID(),
      label: '🌿'.repeat(100),
    }));

    expect(
      saveDraftSchema.safeParse({
        title: '',
        fields: [...fields.slice(0, 29), { ...choiceField, options }],
      }).success,
    ).toBe(true);
    expect(
      saveDraftSchema.safeParse({ title: '', fields: [...fields, choiceField] })
        .success,
    ).toBe(false);
    expect(
      saveDraftSchema.safeParse({
        title: '',
        fields: [
          {
            ...choiceField,
            options: [...options, { id: randomUUID(), label: '' }],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      saveDraftSchema.safeParse({
        title: '',
        fields: [{ ...textField, label: '🌿'.repeat(201) }],
      }).success,
    ).toBe(false);
    expect(
      saveDraftSchema.safeParse({
        title: '',
        fields: [
          {
            ...choiceField,
            options: [{ id: randomUUID(), label: '🌿'.repeat(101) }],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    [{ ...textField, id: 'not a UUID' }],
    [{ ...textField, options: [] }],
    [{ ...textField, required: 'false' }],
    [{ ...textField, type: 'number' }],
    [{ ...choiceField, options: undefined }],
    [{ ...choiceField, options: [{ id: firstId, label: '', extra: true }] }],
    [textField, { ...textField, id: firstId.toUpperCase() }],
    [
      {
        ...choiceField,
        options: [
          { id: firstId, label: '' },
          { id: firstId, label: 'different' },
        ],
      },
    ],
  ])('rejects invalid field definitions %#', (...fields) => {
    expect(saveDraftSchema.safeParse({ title: '', fields }).success).toBe(
      false,
    );
  });

  it('rejects characters PostgreSQL cannot store', () => {
    expect(
      saveDraftSchema.safeParse({
        title: 'Nul \u0000',
        fields: [],
      }).success,
    ).toBe(false);
    expect(
      saveDraftSchema.safeParse({
        title: '',
        fields: [{ ...textField, label: 'Unpaired surrogate \ud800' }],
      }).success,
    ).toBe(false);
  });
});
