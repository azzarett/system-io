import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { FormsModule } from './forms/forms.module';

@Module({
  imports: [AuthModule, FormsModule],
})
export class AppModule {}
