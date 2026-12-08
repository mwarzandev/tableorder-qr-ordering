import Link from 'next/link';

// Sales page: each feature is shown as the problem it solves for a restaurant owner
const SALES_WA = process.env.NEXT_PUBLIC_SALES_WHATSAPP || '';

const problems = [
  { icon: '🧾', problem: 'Wrong orders, lost chits, shouting in the kitchen', solution: 'Guests order from the table QR. Every order lands on the kitchen screen (and prints a ticket) instantly, with sizes, add-ons and notes.', tag: 'QR menu · Kitchen screen · KOT printer' },
  { icon: '🕵️', problem: '“Where did the money go?” — discounts, cancellations, cash short', solution: 'Every discount, cancel, refund and price change is logged with the staff name. Day closing shows cash expected vs counted.', tag: 'Audit log · Day closing · Roles' },
  { icon: '📦', problem: 'Chicken runs out in the middle of Friday dinner', solution: 'Recipes deduct stock with every order. Dishes go “sold out” on their own, and the system warns “Chicken lasts about 1 more day”.', tag: 'Inventory · Recipes · Stock forecast' },
  { icon: '🔁', problem: 'Customers come once and never come back', solution: 'Phone-number loyalty points, customer history and one-tap WhatsApp offers to people you haven’t seen in 30 days.', tag: 'Customers · Points · WhatsApp' },
  { icon: '⭐', problem: 'One bad night turns into a 1-star Google review', solution: 'Guests rate after the meal. Unhappy ones reach you privately first; happy ones are invited to review you on Google.', tag: 'Feedback · Google reviews' },
  { icon: '🛵', problem: 'Delivery apps take a big cut of every order', solution: 'Your own takeaway and delivery ordering with areas, fees, live tracking and JazzCash / Easypaisa / card payment.', tag: 'Online ordering · Delivery areas · Payments' },
  { icon: '📈', problem: 'No real idea what sells, when, or who sold it', solution: 'Reports for any dates, best sellers, rush hours, staff sales, and Excel download. Smart insights tell you what to do next.', tag: 'Reports · Excel · Insights' },
  { icon: '🏛️', problem: 'Tax invoices and record keeping', solution: 'Bills with NTN / STRN and invoice numbers, daily Z reports and full order history, ready for FBR / PRA / SRB integration.', tag: 'Tax-ready bills · Z report' },
];

const roles = [
  { who: 'Guest', what: 'Scans QR or orders online, picks size and add-ons, pays by JazzCash / Easypaisa / card, tracks the order live, rates the meal. In English or Urdu.' },
  { who: 'Kitchen', what: 'Sees every new order with a sound, prints tickets, moves orders New → Preparing → Ready, marks dishes out of stock.' },
  { who: 'Waiter / cashier', what: 'Takes walk-in and phone orders, edits orders, adds the customer for points, takes payment, sends the bill on WhatsApp.' },
  { who: 'Owner', what: 'Watches today’s sale from home, gets alerts for low stock and unhappy guests, closes the day, sees who did what.' },
];

export default function Home() {
  return (
    <main>
      <section className="bg-ink-900 text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <p className="mb-4 inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-200">Restaurant system for Pakistan · QR menu · Kitchen · Delivery · Inventory · Loyalty</p>
          <h1 className="max-w-4xl text-4xl font-extrabold leading-tight md:text-6xl">
            Run the whole restaurant from <span className="text-brand-500">one screen.</span>
          </h1>
          <p className="mt-3 text-left text-2xl text-stone-300" dir="rtl" lang="ur" style={{ textAlign: 'left' }}>آرڈر سے لے کر حساب تک، سب ایک جگہ</p>
          <p className="mt-5 max-w-2xl text-lg text-stone-300">
            Orders reach the kitchen without mistakes, stock and cash add up at the end of the day, and customers come back, while the owner watches it all live from anywhere.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/t/demo-table-1" className="btn-primary px-6 py-3 text-base">Try the table QR menu →</Link>
            <Link href="/order" className="btn bg-white px-6 py-3 text-base text-ink-900 hover:bg-stone-100">Order takeaway / delivery</Link>
            <Link href="/login?demo=owner" className="btn bg-white/10 px-6 py-3 text-base text-white hover:bg-white/20">Owner dashboard</Link>
            <Link href="/login?demo=kitchen" className="btn bg-white/10 px-6 py-3 text-base text-white hover:bg-white/20">Kitchen screen</Link>
          </div>
          <p className="mt-4 text-sm text-stone-400">Best demo: open the QR menu on your phone and the kitchen screen on a laptop, then place an order.</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-3xl font-extrabold">Problems every restaurant has, and how this fixes them</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {problems.map((p) => (
            <div key={p.problem} className="card flex gap-4 p-6">
              <div className="text-4xl">{p.icon}</div>
              <div>
                <p className="font-bold text-red-700">{p.problem}</p>
                <p className="mt-2 text-stone-700">✅ {p.solution}</p>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-stone-400">{p.tag}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-extrabold">One system, four screens</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-4">
            {roles.map((r) => (
              <div key={r.who} className="rounded-2xl bg-stone-50 p-5">
                <p className="text-lg font-extrabold text-brand-700">{r.who}</p>
                <p className="mt-2 text-sm text-stone-700">{r.what}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[['1', 'Set up in an evening', 'Add your menu with sizes and Urdu names, recipes, tables and staff. Print the QR codes.'],
              ['2', 'Run service', 'Guests and waiters place orders, the kitchen works from the screen or printer, payments are recorded.'],
              ['3', 'Close the day', 'Count the cash, print the Z report, check stock and insights for tomorrow.']].map(([n, t, d]) => (
              <div key={n} className="flex gap-4">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-600 font-bold text-white">{n}</span>
                <div><p className="font-bold">{t}</p><p className="text-sm text-stone-600">{d}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="card grid gap-6 p-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-extrabold">Try it yourself</h2>
            <p className="mt-2 text-stone-600">Everything in this demo is live: place an order and watch it move through the kitchen and into the dashboard.</p>
            <p className="mt-4 text-sm text-stone-600">Password for all logins: <code className="rounded bg-stone-100 px-1.5 py-0.5">demo1234</code><br />Promo codes: <code className="rounded bg-stone-100 px-1.5 py-0.5">WELCOME10</code> <code className="rounded bg-stone-100 px-1.5 py-0.5">FLAT200</code><br />Payments run in demo mode, so no real money moves.</p>
            {SALES_WA && <a href={`https://wa.me/${SALES_WA}?text=${encodeURIComponent('Hi! I saw the restaurant system demo and want to know more.')}`} className="btn-primary mt-5 px-6 py-3" target="_blank" rel="noopener noreferrer">Book a demo on WhatsApp</a>}
          </div>
          <div className="grid gap-3 text-sm">
            {[['Owner', 'owner@demo.com', 'owner'], ['Kitchen', 'kitchen@demo.com', 'kitchen'], ['Waiter', 'waiter@demo.com', 'waiter']].map(([r, e, k]) => (
              <Link key={r} href={`/login?demo=${k}`} className="flex items-center justify-between rounded-xl bg-stone-50 p-4 hover:bg-stone-100"><span><b>{r}</b><br />{e}</span><span className="font-semibold text-brand-600">Open →</span></Link>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-stone-200 py-6 text-center text-sm text-stone-500">TableOrder · Next.js, Node.js, Socket.io, PostgreSQL</footer>
    </main>
  );
}
