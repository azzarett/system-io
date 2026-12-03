import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { validateBody } from '../http/validation';
import { AuthService } from './auth.service';
import { credentialsSchema } from './credentials';
import {
  readSessionToken,
  sessionCookieName,
  sessionCookieOptions,
} from './session-cookie';
import { SessionGuard, type AuthenticatedRequest } from './session.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { email, password } = validateBody(credentialsSchema, body);
    const { user, token, sessionTtlSeconds } = await this.authService.login(
      email,
      password,
    );
    response.cookie(sessionCookieName, token, {
      ...sessionCookieOptions(),
      maxAge: sessionTtlSeconds * 1000,
    });
    return user;
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@Req() request: AuthenticatedRequest) {
    return request.sessionUser;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = readSessionToken(request);
    if (token) {
      await this.authService.logout(token);
    }
    response.clearCookie(sessionCookieName, sessionCookieOptions());
  }
}
