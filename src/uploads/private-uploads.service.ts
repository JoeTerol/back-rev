import { Inject, Injectable } from '@nestjs/common';
import { PRIVATE_UPLOADS_DIR } from './uploads.constants';
import { UploadsService } from './uploads.service';

// Hace lo mismo que UploadsService (guardar y leer imágenes verificadas), pero
// en la carpeta privada.
@Injectable()
export class PrivateUploadsService extends UploadsService {
  constructor(@Inject(PRIVATE_UPLOADS_DIR) dir: string) {
    super(dir);
  }
}