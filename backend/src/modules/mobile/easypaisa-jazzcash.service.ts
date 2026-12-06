import crypto from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

export type GatewayProvider = 'EASYPAISA' | 'JAZZCASH';

export function isGatewayConfigured(provider: GatewayProvider): boolean {
  if (provider === 'EASYPAISA') {
    return Boolean(env.EASYPAISA_STORE_ID && env.EASYPAISA_HASH_KEY);
  }
  return Boolean(env.JAZZCASH_MERCHANT_ID && env.JAZZCASH_PASSWORD && env.JAZZCASH_INTEGRITY_SALT);
}

export function computeGatewaySignature(provider: GatewayProvider, payload: Record<string, string>): string {
  const secret = provider === 'EASYPAISA' ? env.EASYPAISA_HASH_KEY : env.JAZZCASH_INTEGRITY_SALT;
  if (!secret) {
    throw new AppError(
      503,
      'PROVIDER_NOT_CONFIGURED',
      `${provider} merchant credentials are not configured on the backend.`
    );
  }
  const sortedKeys = Object.keys(payload)
    .filter((k) => payload[k] !== undefined && payload[k] !== '' && k !== 'pp_SecureHash' && k !== 'signature')
    .sort();
  const canonical = sortedKeys.map((k) => `${k}=${payload[k]}`).join('&');
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

export function initiateGatewayCheckout(params: {
  provider: GatewayProvider;
  orderRef: string;
  amountPkr: number;
  customerPhone?: string | null;
}) {
  if (!isGatewayConfigured(params.provider)) {
    throw new AppError(
      503,
      'PROVIDER_NOT_CONFIGURED',
      `${params.provider} merchant credentials are not configured on the backend. Configure credentials in .env to enable checkout.`
    );
  }

  const txnRefNo = `PL-${params.provider}-${Date.now()}`;
  const amountPaisas = String(Math.round(params.amountPkr * 100));

  if (params.provider === 'EASYPAISA') {
    const fields: Record<string, string> = {
      storeId: env.EASYPAISA_STORE_ID,
      amount: params.amountPkr.toFixed(2),
      orderRefNum: txnRefNo,
      merchantHashedReq: ''
    };
    const signature = computeGatewaySignature('EASYPAISA', {
      amount: fields.amount,
      orderRefNum: fields.orderRefNum,
      storeId: fields.storeId
    });
    fields.merchantHashedReq = signature;

    return {
      provider: 'EASYPAISA' as const,
      txnRefNo,
      checkoutUrl: env.EASYPAISA_SANDBOX
        ? 'https://easypaystg.easypaisa.com.pk/easypay/Index.jsf'
        : 'https://easypay.easypaisa.com.pk/easypay/Index.jsf',
      formFields: fields
    };
  }

  const fields: Record<string, string> = {
    pp_Version: '1.1',
    pp_TxnType: 'MWALLET',
    pp_Language: 'EN',
    pp_MerchantID: env.JAZZCASH_MERCHANT_ID,
    pp_Password: env.JAZZCASH_PASSWORD,
    pp_TxnRefNo: txnRefNo,
    pp_Amount: amountPaisas,
    pp_TxnCurrency: 'PKR',
    pp_BillReference: params.orderRef
  };
  fields.pp_SecureHash = computeGatewaySignature('JAZZCASH', fields);

  return {
    provider: 'JAZZCASH' as const,
    txnRefNo,
    checkoutUrl: env.JAZZCASH_SANDBOX
      ? 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/'
      : 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
    formFields: fields
  };
}

export function verifyGatewayWebhookSignature(
  provider: GatewayProvider,
  payload: Record<string, string>,
  incomingSignature: string
): boolean {
  if (!isGatewayConfigured(provider) || !incomingSignature) {
    return false;
  }
  const expected = computeGatewaySignature(provider, payload);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const incomingBuf = Buffer.from(incomingSignature, 'utf8');
  if (expectedBuf.length !== incomingBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, incomingBuf);
}
