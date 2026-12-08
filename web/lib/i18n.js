'use client';
// Guest pages in English or Urdu. Staff screens stay in English.
import { useCallback, useEffect, useState } from 'react';

const UR = {
  'Welcome to': 'خوش آمدید',
  Table: 'ٹیبل',
  Menu: 'مینو',
  'My orders': 'میرے آرڈر',
  'Call waiter': 'ویٹر بلائیں',
  'Search the menu…': 'مینو میں تلاش کریں…',
  Add: 'شامل کریں',
  'Sold out': 'ختم',
  'Only {n} left': 'صرف {n} باقی',
  'View cart': 'کارٹ دیکھیں',
  Checkout: 'چیک آؤٹ',
  'Your order': 'آپ کا آرڈر',
  'Back to menu': 'مینو پر واپس',
  'Place order': 'آرڈر دیں',
  'Sending to kitchen…': 'کچن بھیجا جا رہا ہے…',
  'Note for the whole order': 'پورے آرڈر کے لیے نوٹ',
  'Note for kitchen (e.g. no onion)': 'کچن کے لیے نوٹ (مثلاً پیاز نہیں)',
  'Promo code': 'پرومو کوڈ',
  Apply: 'لگائیں',
  Subtotal: 'سب ٹوٹل',
  Discount: 'رعایت',
  Tax: 'ٹیکس',
  'Delivery fee': 'ڈیلیوری فیس',
  Total: 'کل',
  'Choose': 'منتخب کریں',
  required: 'ضروری',
  optional: 'اختیاری',
  'Add to cart': 'کارٹ میں ڈالیں',
  'Phone number (optional)': 'فون نمبر (اختیاری)',
  'Earn points and get your bill on WhatsApp': 'پوائنٹس کمائیں اور بل واٹس ایپ پر پائیں',
  'Order online': 'آن لائن آرڈر',
  Takeaway: 'ٹیک اوے',
  Delivery: 'ڈیلیوری',
  'Order more': 'مزید آرڈر کریں',
  'Pay online': 'آن لائن ادائیگی',
  'Ask for bill': 'بل منگوائیں',
  'Table bill to pay': 'ٹیبل کا بل',
  'How was your food?': 'کھانا کیسا لگا؟',
  'Thank you for your feedback!': 'آپ کی رائے کا شکریہ!',
  'Review us on Google': 'گوگل پر ریویو دیں',
  'Send': 'بھیجیں',
  'Tell us what went wrong (optional)': 'بتائیں کیا مسئلہ ہوا (اختیاری)',
  'Edit order': 'آرڈر تبدیل کریں',
  Cancel: 'منسوخ کریں',
};

export function useLang() {
  const [lang, setLangState] = useState('en');
  useEffect(() => {
    try { setLangState(localStorage.getItem('lang') === 'ur' ? 'ur' : 'en'); } catch { /* ignore */ }
  }, []);
  const setLang = useCallback((l) => {
    setLangState(l);
    try { localStorage.setItem('lang', l); } catch { /* ignore */ }
  }, []);
  const t = useCallback((key, vars = {}) => {
    let s = (lang === 'ur' && UR[key]) || key;
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
    return s;
  }, [lang]);
  // Pick the Urdu name of a dish / option / category when available
  const name = useCallback((obj) => (lang === 'ur' && obj?.nameUr ? obj.nameUr : obj?.name), [lang]);
  const desc = useCallback((obj) => (lang === 'ur' && obj?.descriptionUr ? obj.descriptionUr : obj?.description), [lang]);
  return { lang, setLang, t, name, desc, ur: lang === 'ur' };
}

export function LangToggle({ lang, setLang, className = '' }) {
  return (
    <button type="button" onClick={() => setLang(lang === 'ur' ? 'en' : 'ur')}
      className={`rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold ${className}`} aria-label="Change language">
      {lang === 'ur' ? 'English' : 'اردو'}
    </button>
  );
}
