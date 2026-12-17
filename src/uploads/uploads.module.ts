import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { PrivateUploadsService } from './private-uploads.service';
import { PRIVATE_UPLOADS_DIR, UPLOADS_DIR } from './uploads.constants';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  controllers: [UploadsController],
  providers: [
    UploadsService,
    PrivateUploadsService,
    {
      provide: UPLOADS_DIR,
      useFactory: () =>
        process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads'),
    },
    {
      provide: PRIVATE_UPLOADS_DIR,
      // Con || y no con ??: una variable vacía en el .env cuenta como "sin poner".
      useFactory: () =>
        process.env.PRIVATE_UPLOADS_DIR ||
        join(process.cwd(), 'private-uploads'),
    },
  ],
  exports: [PrivateUploadsService],
})
export class UploadsModule {}