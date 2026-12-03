import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { FormsController, PublicFormsController } from './forms.controller';
import { FormsService } from './forms.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [FormsController, PublicFormsController],
  providers: [FormsService],
})
export class FormsModule {}
