'use client';
import { api } from './api';

// Starts an online payment and sends the browser to the gateway (or the demo checkout).
// target: { trackToken } for one order, or { tableToken } for the table's whole bill
export async function payOnline({ provider, method = '', ...target }) {
  const res = await api('/public/payments/start', { method: 'POST', auth: false, body: { provider, method, ...target } });
  if (res.action === 'redirect') {
    window.location.href = res.url;
    return;
  }
  // JazzCash / Easypaisa expect a normal HTML form POST
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = res.url;
  for (const [name, value] of Object.entries(res.fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value ?? '';
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
