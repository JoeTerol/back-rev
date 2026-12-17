import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { UPLOADS_DIR } from './uploads.constants';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  controllers: [UploadsController],
  providers: [
    UploadsService,
    {
      provide: UPLOADS_DIR,
      useFactory: () =>
        process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads'),
    },
  ],
})
export class UploadsModule {}