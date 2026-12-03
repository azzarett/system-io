import {
  rejectInvalidBody,
  validateBody,
  type ValidationIssue,
} from '../http/validation';
import { saveDraftSchema } from './draft';

export function validatePublication(definition: unknown) {
  const { title, fields } = validateBody(saveDraftSchema, definition);
  const issues: ValidationIssue[] = [];
  if (!title) issues.push({ path: 'title', code: 'required' });
  if (!fields.length) issues.push({ path: 'fields', code: 'too_small' });

  fields.forEach((field, index) => {
    const path = `fields.${index}`;
    if (!field.label) issues.push({ path: `${path}.label`, code: 'required' });
    if (field.type !== 'single_choice') return;

    if (field.options.length < 2) {
      issues.push({ path: `${path}.options`, code: 'too_small' });
    }

    const labels = new Set<string>();
    field.options.forEach(({ label }, optionIndex) => {
      const optionPath = `${path}.options.${optionIndex}.label`;
      const lowerLabel = label.toLowerCase();
      if (!lowerLabel) {
        issues.push({ path: optionPath, code: 'required' });
      } else if (labels.has(lowerLabel)) {
        issues.push({ path: optionPath, code: 'duplicate_label' });
      }
      labels.add(lowerLabel);
    });
  });

  if (issues.length) rejectInvalidBody(issues);
}
