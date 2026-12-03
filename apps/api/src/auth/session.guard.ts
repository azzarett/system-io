import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, type User } from './auth.service';
import { readSessionToken } from './session-cookie';

export type AuthenticatedRequest = Request & { sessionUser: User };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<Request & { sessionUser?: User }>();
    const token = readSessionToken(request);
    const user = token && (await this.authService.getUser(token));
    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Authentication required',
      });
    }
    request.sessionUser = user;
    return true;
  }
}
