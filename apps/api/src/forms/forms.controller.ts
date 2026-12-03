import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard';
import { validateBody } from '../http/validation';
import { emptyFormCommandSchema, saveDraftSchema } from './draft';
import { FormsService } from './forms.service';

const uuidSchema = z.uuid();

function validateFormId(id: string) {
  const result = uuidSchema.safeParse(id);
  if (!result.success) {
    throw new BadRequestException({
      code: 'invalid_request',
      message: 'Invalid form ID',
    });
  }
  return result.data;
}

@Controller('forms')
@UseGuards(SessionGuard)
export class FormsController {
  constructor(private readonly formsService: FormsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.formsService.list(request.sessionUser.id);
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    validateBody(emptyFormCommandSchema, body);
    return this.formsService.create(request.sessionUser.id);
  }

  @Get(':id')
  read(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.formsService.read(request.sessionUser.id, validateFormId(id));
  }

  @Put(':id')
  save(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const formId = validateFormId(id);
    const contents = validateBody(saveDraftSchema, body);
    return this.formsService.save(request.sessionUser.id, formId, contents);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const formId = validateFormId(id);
    validateBody(emptyFormCommandSchema, body);
    return this.formsService.publish(request.sessionUser.id, formId);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const formId = validateFormId(id);
    validateBody(emptyFormCommandSchema, body);
    return this.formsService.close(request.sessionUser.id, formId);
  }

  @Get(':id/submissions')
  listSubmissions(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.formsService.listSubmissions(
      request.sessionUser.id,
      validateFormId(id),
    );
  }
}

@Controller('public/forms')
export class PublicFormsController {
  constructor(private readonly formsService: FormsService) {}

  @Get(':id')
  read(@Param('id') id: string) {
    return this.formsService.readPublic(validateFormId(id));
  }

  @Post(':id/submissions')
  submit(@Param('id') id: string, @Body() body: unknown) {
    return this.formsService.submit(validateFormId(id), body);
  }
}
