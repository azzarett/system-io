import { z } from 'zod';

export function isStorableText(value: string) {
  return !value.includes('\0') && !/\p{Cs}/u.test(value);
}

function draftText(maxLength: number) {
  return z
    .string()
    .trim()
    .refine((value) => Array.from(value).length <= maxLength, {
      message: 'Text is too long',
    })
    .refine(isStorableText, {
      message: 'Text contains unsupported characters',
    });
}

function withUniqueIds<T extends z.ZodType<{ id: string }>>(
  schema: T,
  maxLength: number,
) {
  return z
    .array(schema)
    .max(maxLength)
    .superRefine((items, context) => {
      const ids = new Set<string>();
      items.forEach(({ id }, index) => {
        const normalizedId = id.toLowerCase();
        if (ids.has(normalizedId)) {
          context.addIssue({
            code: 'custom',
            path: [index, 'id'],
            message: 'Identifier must be unique',
          });
        }
        ids.add(normalizedId);
      });
    });
}

const option = z.strictObject({
  id: z.uuid(),
  label: draftText(100),
});

const commonField = {
  id: z.uuid(),
  label: draftText(200),
  required: z.boolean(),
};

const field = z.discriminatedUnion('type', [
  z.strictObject({ ...commonField, type: z.literal('text') }),
  z.strictObject({
    ...commonField,
    type: z.literal('single_choice'),
    options: withUniqueIds(option, 20),
  }),
]);

export const emptyFormCommandSchema = z.strictObject({});
export const saveDraftSchema = z.strictObject({
  title: draftText(120),
  fields: withUniqueIds(field, 30),
});

export type DraftContents = z.infer<typeof saveDraftSchema>;
