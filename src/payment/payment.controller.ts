import { Controller, Get, Inject } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { PAYMENT_INFO } from './payment-info';
import type { PaymentInfo } from './payment-info';

@ApiTags('payment')
@ApiBearerAuth()
@Controller('payment-info')
export class PaymentController {
  constructor(@Inject(PAYMENT_INFO) private readonly info: PaymentInfo) {}

  @ApiOperation({
    summary: 'Datos para pagar la suscripción: link, alias, titular y monto',
  })
  @ApiOkResponse({
    description:
      'Cada dato es null si todavía no está configurado. El monto va en pesos.',
  })
  @Get()
  get(): PaymentInfo {
    return { ...this.info };
  }
}