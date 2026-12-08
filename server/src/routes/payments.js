// Callbacks from the payment gateways + payment list for the owner
import { Router } from 'express';
import { desc } from 'drizzle-orm';
import { db, schema, ah, auth } from '../lib.js';
import { jazzcashVerify } from '../services/gateways/jazzcash.js';
import { easypaisaConfirmUrl, easypaisaFetchIpn } from '../services/gateways/easypaisa.js';
import { markPaid, markFailed, setPaymentMessage, getPayment, WEB_PUBLIC_URL, API_PUBLIC_URL } from '../services/payments.js';

const r = Router();
const resultUrl = (ref) => `${WEB_PUBLIC_URL()}/pay/result?ref=${encodeURIComponent(ref || '')}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// JazzCash posts the result here (form encoded)
r.post('/jazzcash/return', ah(async (req, res) => {
  const v = jazzcashVerify(req.body || {});
  if (!v.valid) {
    console.warn('JazzCash return with invalid hash', req.body?.pp_TxnRefNo);
    return res.redirect(303, resultUrl(v.ref));
  }
  if (v.paid) await markPaid(v.ref, { amount: v.amount, txnId: v.txnId, raw: req.body, message: v.message });
  else if (v.pending) await setPaymentMessage(v.ref, `Waiting for payment: ${v.message}`);
  else await markFailed(v.ref, { message: v.message, raw: req.body });
  res.redirect(303, resultUrl(v.ref));
}));

// Easypaisa sends the browser back here twice: first with auth_token, then with the final status
r.all('/easypaisa/postback', ah(async (req, res) => {
  const q = { ...req.query, ...(req.body || {}) };
  if (q.auth_token) {
    // Step 2: forward the browser to Easypay to confirm the payment
    const postBack = `${API_PUBLIC_URL()}/api/payments/easypaisa/postback`;
    res.type('html').send(`<!doctype html><html><body onload="document.forms[0].submit()">
<form method="post" action="${esc(easypaisaConfirmUrl())}">
<input type="hidden" name="auth_token" value="${esc(q.auth_token)}">
<input type="hidden" name="postBackURL" value="${esc(postBack)}">
<noscript><button>Continue to Easypaisa</button></noscript></form></body></html>`);
    return;
  }
  const ref = q.orderRefNumber || q.orderRefNum;
  // The browser result is only a hint; the order is marked paid when the IPN is verified
  if (String(q.status) === '0000') await setPaymentMessage(ref, 'Confirming with Easypaisa…');
  else if (q.status) await markFailed(ref, { message: q.desc || `Easypaisa status ${q.status}` });
  res.redirect(303, resultUrl(ref));
}));

// Easypaisa server-to-server notification
r.all('/easypaisa/ipn', ah(async (req, res) => {
  const url = req.query.url || req.body?.url;
  if (!url) return res.status(400).json({ error: 'missing url' });
  let ipn;
  try {
    ipn = await easypaisaFetchIpn(String(url));
  } catch (e) {
    console.warn('Easypaisa IPN rejected:', e.message);
    return res.status(400).json({ error: 'invalid IPN' });
  }
  const p = ipn.ref && (await getPayment(ipn.ref));
  if (!p) return res.status(404).json({ error: 'unknown order' });
  if (ipn.paid) await markPaid(p.ref, { amount: ipn.amount || undefined, txnId: ipn.txnId, raw: ipn.raw, message: ipn.message });
  else if (ipn.failed) await markFailed(p.ref, { message: ipn.message, raw: ipn.raw });
  res.json({ ok: true });
}));

// Owner: recent online payments
r.get('/', auth('ADMIN'), ah(async (_req, res) => {
  res.json(await db.select().from(schema.payments).orderBy(desc(schema.payments.createdAt)).limit(100));
}));

export default r;
