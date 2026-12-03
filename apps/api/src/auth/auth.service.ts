import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { readConfig } from '../config';
import { Database } from '../database/database.service';
import { verifyPassword } from './password';

export type User = { id: string; email: string };

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(private readonly database: Database) {}

  async login(email: string, password: string) {
    const {
      rows: [account],
    } = await this.database.query<User & { password_hash: string }>(
      'SELECT id, email, password_hash FROM users WHERE email = $1',
      [email],
    );

    const verified = await verifyPassword(password, account?.password_hash);
    if (!verified || !account) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    const { sessionTtlSeconds } = readConfig();
    const token = randomBytes(32).toString('base64url');
    await this.database.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3))`,
      [hashToken(token), account.id, sessionTtlSeconds],
    );

    return {
      user: { id: account.id, email: account.email },
      token,
      sessionTtlSeconds,
    };
  }

  async getUser(token: string) {
    const {
      rows: [user],
    } = await this.database.query<User>(
      `SELECT users.id, users.email
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [hashToken(token)],
    );
    return user;
  }

  async logout(token: string) {
    await this.database.query('DELETE FROM sessions WHERE token_hash = $1', [
      hashToken(token),
    ]);
  }
}
