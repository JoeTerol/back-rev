import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentController } from './payment.controller';
import { PAYMENT_INFO, parsePaymentInfo } from './payment-info';
import type { PaymentInfo } from './payment-info';

@Module({
  controllers: [PaymentController],
  providers: [
    {
      provide: PAYMENT_INFO,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PaymentInfo =>
        parsePaymentInfo({
          PAYMENT_LINK: config.get<string>('PAYMENT_LINK'),
          PAYMENT_ALIAS: config.get<string>('PAYMENT_ALIAS'),
          PAYMENT_HOLDER: config.get<string>('PAYMENT_HOLDER'),
          PAYMENT_AMOUNT: config.get<string>('PAYMENT_AMOUNT'),
        }),
    },
  ],
})
export class PaymentModule {}