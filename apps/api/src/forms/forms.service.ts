import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { Database } from '../database/database.service';
import type { DraftContents } from './draft';
import { validatePublication } from './publication';
import { normalizeAnswers, type Answers } from './submission';

type FormStatus = 'draft' | 'published' | 'closed';

type FormSummaryRow = {
  id: string;
  title: string;
  status: FormStatus;
  updatedAt: Date;
};

type FormRow = FormSummaryRow &
  Pick<DraftContents, 'fields'> & {
    publicId: string | null;
    publishedAt: Date | null;
    closedAt: Date | null;
  };

type SubmissionRow =
  | { id: string; submittedAt: Date; answers: Answers }
  | { id: null; submittedAt: null; answers: null };

const summaryColumns = 'id, title, status, updated_at AS "updatedAt"';
const formColumns = `${summaryColumns}, fields, public_id AS "publicId",
  published_at AS "publishedAt", closed_at AS "closedAt"`;

function toFormSummary({ id, title, status, updatedAt }: FormSummaryRow) {
  return { id, title, status, updated_at: updatedAt };
}

function toForm(form: FormRow) {
  return {
    ...toFormSummary(form),
    fields: form.fields,
    public_id: form.publicId,
    published_at: form.publishedAt,
    closed_at: form.closedAt,
  };
}

function formNotFound() {
  return new NotFoundException({
    code: 'form_not_found',
    message: 'Form not found',
  });
}

function invalidFormStatus() {
  return new ConflictException({
    code: 'invalid_form_status',
    message: 'Operation is not available in the current form status',
  });
}

function requireForm<Row>(form: Row | undefined): Row {
  if (!form) {
    throw formNotFound();
  }
  return form;
}

function requireOpenForm<Row extends { status: FormStatus }>(
  row: Row | undefined,
): Row {
  const form = requireForm(row);
  if (form.status === 'draft') throw formNotFound();
  if (form.status === 'closed') {
    throw new GoneException({
      code: 'form_closed',
      message: 'Form is closed',
    });
  }
  return form;
}

@Injectable()
export class FormsService {
  constructor(private readonly database: Database) {}

  async list(ownerId: string) {
    const { rows } = await this.database.query<FormSummaryRow>(
      `SELECT ${summaryColumns}
       FROM forms WHERE owner_id = $1
       ORDER BY created_at DESC, id DESC`,
      [ownerId],
    );
    return { items: rows.map(toFormSummary) };
  }

  async create(ownerId: string) {
    const {
      rows: [form],
    } = await this.database.query<FormRow>(
      `INSERT INTO forms (id, owner_id) VALUES ($1, $2)
       RETURNING ${formColumns}`,
      [randomUUID(), ownerId],
    );
    return toForm(form);
  }

  async read(ownerId: string, formId: string) {
    const {
      rows: [form],
    } = await this.database.query<FormRow>(
      `SELECT ${formColumns}
       FROM forms WHERE owner_id = $1 AND id = $2`,
      [ownerId, formId],
    );
    return toForm(requireForm(form));
  }

  async save(ownerId: string, formId: string, contents: DraftContents) {
    const {
      rows: [form],
    } = await this.database.query<FormRow>(
      `UPDATE forms SET title = $3, fields = $4::jsonb, updated_at = clock_timestamp()
       WHERE owner_id = $1 AND id = $2 AND status = 'draft'
       RETURNING ${formColumns}`,
      [ownerId, formId, contents.title, JSON.stringify(contents.fields)],
    );
    if (!form) {
      const { rowCount } = await this.database.query(
        'SELECT 1 FROM forms WHERE owner_id = $1 AND id = $2',
        [ownerId, formId],
      );
      if (!rowCount) throw formNotFound();
      throw invalidFormStatus();
    }
    return toForm(form);
  }

  async publish(ownerId: string, formId: string) {
    return this.database.transaction(async (client) => {
      const { title, fields } = await this.lockOwnedForm(
        client,
        ownerId,
        formId,
        'draft',
      );
      validatePublication({ title, fields });

      const {
        rows: [form],
      } = await client.query<FormRow>(
        `UPDATE forms
         SET status = 'published', public_id = $3,
             published_at = statement_timestamp(), updated_at = statement_timestamp()
         WHERE owner_id = $1 AND id = $2
         RETURNING ${formColumns}`,
        [ownerId, formId, randomUUID()],
      );
      return toForm(form);
    });
  }

  async close(ownerId: string, formId: string) {
    return this.database.transaction(async (client) => {
      await this.lockOwnedForm(client, ownerId, formId, 'published');
      const {
        rows: [form],
      } = await client.query<FormRow>(
        `UPDATE forms
         SET status = 'closed', closed_at = statement_timestamp(),
             updated_at = statement_timestamp()
         WHERE owner_id = $1 AND id = $2
         RETURNING ${formColumns}`,
        [ownerId, formId],
      );
      return toForm(form);
    });
  }

  async listSubmissions(ownerId: string, formId: string) {
    const { rows } = await this.database.query<SubmissionRow>(
      `SELECT s.id, s.submitted_at AS "submittedAt", s.answers
       FROM forms f LEFT JOIN submissions s ON s.form_id = f.id
       WHERE f.owner_id = $1 AND f.id = $2
       ORDER BY s.submitted_at DESC, s.id DESC`,
      [ownerId, formId],
    );
    if (!rows.length) throw formNotFound();
    return {
      items: rows.flatMap(({ id, submittedAt, answers }) =>
        id === null ? [] : [{ id, submitted_at: submittedAt, answers }],
      ),
    };
  }

  async readPublic(publicId: string) {
    const {
      rows: [form],
    } = await this.database.query<Pick<FormRow, 'title' | 'fields' | 'status'>>(
      'SELECT title, fields, status FROM forms WHERE public_id = $1',
      [publicId],
    );
    const { title, fields } = requireOpenForm(form);
    return { title, fields };
  }

  async submit(publicId: string, body: unknown) {
    return this.database.transaction(async (client) => {
      // Shared row locks allow simultaneous submissions and serialize them with close.
      const {
        rows: [form],
      } = await client.query<Pick<FormRow, 'id' | 'fields' | 'status'>>(
        'SELECT id, fields, status FROM forms WHERE public_id = $1 FOR SHARE',
        [publicId],
      );
      const { id, fields } = requireOpenForm(form);
      const answers = normalizeAnswers(fields, body);
      await client.query(
        'INSERT INTO submissions (id, form_id, answers) VALUES ($1, $2, $3::jsonb)',
        [randomUUID(), id, JSON.stringify(answers)],
      );
      return { received: true as const };
    });
  }

  private async lockOwnedForm(
    client: PoolClient,
    ownerId: string,
    formId: string,
    expectedStatus: FormStatus,
  ) {
    const {
      rows: [row],
    } = await client.query<Pick<FormRow, 'title' | 'fields' | 'status'>>(
      `SELECT title, fields, status
       FROM forms WHERE owner_id = $1 AND id = $2 FOR UPDATE`,
      [ownerId, formId],
    );
    const form = requireForm(row);
    if (form.status !== expectedStatus) throw invalidFormStatus();
    return form;
  }
}
