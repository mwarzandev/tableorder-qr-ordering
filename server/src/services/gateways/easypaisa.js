// Easypaisa (Easypay) Hosted Checkout
// 1. Browser POSTs a signed form to Easypay Index.jsf
// 2. Easypay sends the browser back to our postBackURL with an auth_token
// 3. We send the browser to Confirm.jsf with that token, customer pays
// 4. Easypay sends the browser back with the status, and calls our IPN URL.
//    The order is only marked paid after the IPN is verified with Easypay's server.
// Test with your Easypay sandbox store before going live: field names can differ between merchant setups.
import crypto from 'node:crypto';

const BASE = {
  sandbox: 'https://easypaystg.easypaisa.com.pk/easypay',
  live: 'https://easypay.easypaisa.com.pk/easypay',
};

export const easypaisaConfig = () => ({
  storeId: process.env.EASYPAISA_STORE_ID || '',
  hashKey: process.env.EASYPAISA_HASH_KEY || '',
  env: process.env.EASYPAISA_ENV === 'live' ? 'live' : 'sandbox',
});

export const easypaisaEnabled = () => {
  const c = easypaisaConfig();
  return Boolean(c.storeId && c.hashKey);
};

const pad = (n) => String(n).padStart(2, '0');

// merchantHashedReq = base64( AES-ECB( "key=value&key=value..." sorted by key, hashKey ) )
export function easypaisaHash(params, hashKey) {
  const str = Object.keys(params).sort()
    .filter((k) => params[k] !== '' && params[k] != null)
    .map((k) => `${k}=${params[k]}`).join('&');
  const key = Buffer.from(hashKey, 'utf8');
  const algo = key.length === 32 ? 'aes-256-ecb' : key.length === 24 ? 'aes-192-ecb' : 'aes-128-ecb';
  const cipher = crypto.createCipheriv(algo, key, null);
  return Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]).toString('base64');
}

// method: '' | 'WALLET' | 'CARD'
export function easypaisaCheckout({ ref, amount, postBackUrl, phone = '', email = '', method = '' }) {
  const c = easypaisaConfig();
  const exp = new Date(Date.now() + 25 * 60 * 1000);
  const params = {
    amount: Number(amount).toFixed(1),
    autoRedirect: '1',
    emailAddr: email,
    expiryDate: `${exp.getFullYear()}${pad(exp.getMonth() + 1)}${pad(exp.getDate())} ${pad(exp.getHours())}${pad(exp.getMinutes())}${pad(exp.getSeconds())}`,
    mobileNum: phone.replace(/[^0-9]/g, ''),
    orderRefNum: ref,
    paymentMethod: method === 'CARD' ? 'CC_PAYMENT_METHOD' : method === 'WALLET' ? 'MA_PAYMENT_METHOD' : '',
    postBackURL: postBackUrl,
    storeId: c.storeId,
  };
  return { url: `${BASE[c.env]}/Index.jsf`, fields: { ...params, merchantHashedReq: easypaisaHash(params, c.hashKey) } };
}

export const easypaisaConfirmUrl = () => `${BASE[easypaisaConfig().env]}/Confirm.jsf`;

// IPN: Easypay calls us with ?url=<easypay status url>. We fetch it ourselves (only from Easypay's domain)
// so a fake request can't mark an order as paid.
export async function easypaisaFetchIpn(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !/(^|\.)easypaisa\.com\.pk$/.test(u.hostname)) throw new Error('IPN url is not an Easypaisa address');
  const res = await fetch(u, { signal: AbortSignal.timeout(10000) });
  const data = await res.json();
  const status = String(data.transaction_status || data.transactionStatus || data.status || '').toUpperCase();
  return {
    ref: data.order_id || data.orderId || data.orderRefNumber,
    paid: status === 'PAID' || status === 'SUCCESS' || status === '0000',
    failed: ['FAILED', 'REVERSED', 'EXPIRED', 'DROPPED'].includes(status),
    amount: Number(data.transaction_amount || data.transactionAmount || data.amount || 0),
    txnId: data.transaction_id || data.transactionId || '',
    message: data.description || status,
    raw: data,
  };
}
