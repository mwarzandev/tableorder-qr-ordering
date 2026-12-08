// JazzCash Hosted Checkout (page redirection, version 1.1)
// The browser POSTs a signed form to JazzCash; JazzCash POSTs the result back to our return URL.
import crypto from 'node:crypto';

const URLS = {
  sandbox: 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
  live: 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
};

export const jazzcashConfig = () => ({
  merchantId: process.env.JAZZCASH_MERCHANT_ID || '',
  password: process.env.JAZZCASH_PASSWORD || '',
  salt: process.env.JAZZCASH_INTEGRITY_SALT || '',
  env: process.env.JAZZCASH_ENV === 'live' ? 'live' : 'sandbox',
});

export const jazzcashEnabled = () => {
  const c = jazzcashConfig();
  return Boolean(c.merchantId && c.password && c.salt);
};

// pp_SecureHash: HMAC-SHA256 (key = integrity salt) of
// salt & value1 & value2 ... where values are all non-empty pp_* / ppmpf_* fields sorted by field name
export function jazzcashHash(fields, salt) {
  const values = Object.keys(fields)
    .filter((k) => (k.startsWith('pp_') || k.startsWith('ppmpf_')) && k !== 'pp_SecureHash')
    .filter((k) => fields[k] !== undefined && fields[k] !== null && String(fields[k]) !== '')
    .sort()
    .map((k) => String(fields[k]));
  const message = [salt, ...values].join('&');
  return crypto.createHmac('sha256', salt).update(message, 'utf8').digest('hex').toUpperCase();
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

// method: '' (customer chooses on JazzCash page) | 'WALLET' | 'CARD'
export function jazzcashCheckout({ ref, amount, description, returnUrl, method = '' }) {
  const c = jazzcashConfig();
  const now = new Date();
  const fields = {
    pp_Version: '1.1',
    pp_TxnType: method === 'CARD' ? 'MPAY' : method === 'WALLET' ? 'MWALLET' : '',
    pp_Language: 'EN',
    pp_MerchantID: c.merchantId,
    pp_SubMerchantID: '',
    pp_Password: c.password,
    pp_BankID: '',
    pp_ProductID: '',
    pp_TxnRefNo: ref,
    pp_Amount: String(Math.round(amount * 100)), // in paisa
    pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: stamp(now),
    pp_BillReference: ref,
    pp_Description: description.slice(0, 100),
    pp_TxnExpiryDateTime: stamp(new Date(now.getTime() + 25 * 60 * 1000)),
    pp_ReturnURL: returnUrl,
    ppmpf_1: '', ppmpf_2: '', ppmpf_3: '', ppmpf_4: '', ppmpf_5: '',
  };
  fields.pp_SecureHash = jazzcashHash(fields, c.salt);
  return { url: URLS[c.env], fields };
}

// Verifies what JazzCash posted back. Returns { valid, paid, pending, ref, amount, txnId, message }
export function jazzcashVerify(body) {
  const c = jazzcashConfig();
  const expected = jazzcashHash(body, c.salt);
  const got = String(body.pp_SecureHash || '').toUpperCase();
  const valid = got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  const code = String(body.pp_ResponseCode || '');
  return {
    valid,
    paid: valid && (code === '000' || code === '121'),
    pending: valid && code === '124', // e.g. voucher created, customer will pay at a shop
    ref: body.pp_TxnRefNo || body.pp_BillReference,
    amount: Number(body.pp_Amount || 0) / 100,
    txnId: body.pp_RetreivalReferenceNo || body.pp_TxnRefNo,
    message: body.pp_ResponseMessage || `Response code ${code}`,
  };
}
