// Los tests no deben depender del .env de quien los corre: sin admin inicial
// y sin datos de pago.
process.env.SEED_ADMIN_EMAIL = '';
process.env.SEED_ADMIN_USERNAME = '';
process.env.SEED_ADMIN_PASSWORD = '';
process.env.PAYMENT_LINK = '';
process.env.PAYMENT_ALIAS = '';
process.env.PAYMENT_HOLDER = '';
process.env.PAYMENT_AMOUNT = '';

export {};