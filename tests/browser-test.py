"""End-to-end browser test (Playwright). Needs the API (freshly seeded, DISABLE_RATE_LIMIT=1, no payment keys)
on :4000 and the web app on :3000.  pip install playwright && playwright install chromium"""
import asyncio, os, sys
from playwright.async_api import async_playwright

BASE = "http://localhost:3000"
OUT = os.environ.get("SHOTS", "screenshots")
CHROME = os.environ.get("CHROME")  # optional path to a Chrome binary
results = []

def check(cond, msg):
    results.append((bool(cond), msg))
    print(("PASS " if cond else "FAIL ") + msg, flush=True)

async def login(page, email):
    await page.goto(f"{BASE}/login")
    await page.fill("#email", email)
    await page.fill("#password", "demo1234")
    await page.click("button:has-text('Sign in')")

async def main():
    errors = []
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}), args=["--no-sandbox"])
        def watch(page, name):
            page.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
            page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        mob = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)

        kitchen = await (await b.new_context(viewport={"width": 1400, "height": 900})).new_page(); watch(kitchen, "kitchen")
        await login(kitchen, "kitchen@demo.com")
        await kitchen.wait_for_url("**/kitchen"); await kitchen.wait_for_selector("text=Live")
        owner = await (await b.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True)).new_page(); watch(owner, "owner")
        await login(owner, "owner@demo.com")
        await owner.wait_for_selector("text=Total sale")
        await owner.wait_for_selector("text=Smart insights")
        check(await owner.locator("text=Rush hour").count() >= 1, "dashboard shows smart insights")
        await owner.screenshot(path=f"{OUT}/01-dashboard.png", full_page=True)

        # ---------- Guest: Urdu, sizes, phone, order ----------
        g = await (await b.new_context(**mob)).new_page(); watch(g, "guest")
        await g.goto(f"{BASE}/t/demo-table-1")
        await g.wait_for_selector("text=Karachi Grill House")
        await g.click("button[aria-label='Change language']")
        await g.wait_for_selector("text=چکن کڑاہی")
        check(True, "Urdu menu shows Urdu dish names")
        await g.screenshot(path=f"{OUT}/02-guest-urdu.png")
        await g.click("button[aria-label='Change language']")
        await g.click("article:has-text('Chicken Karahi') >> button:has-text('Add')")
        await g.wait_for_selector("text=Spice level")
        await g.click("label:has-text('Full')")
        await g.click("label:has-text('Spicy')")
        await g.screenshot(path=f"{OUT}/03-option-sheet.png")
        await g.click("button:has-text('Add to cart')")
        await g.click("article:has-text('Garlic Naan') >> button:has-text('Add')")
        await g.click("button:has-text('View cart')")
        check(await g.locator("text=Full, Spicy").count() == 1, "cart shows chosen size and spice")
        await g.fill("#ph", "03001239999")
        await g.screenshot(path=f"{OUT}/04-guest-cart.png", full_page=True)
        await g.click("button:has-text('Place order')")
        await g.wait_for_selector("text=Order received")
        await kitchen.wait_for_selector("article:has-text('Table 1') >> text=Full · Spicy", timeout=6000)
        check(True, "kitchen card shows size and spice")
        await kitchen.screenshot(path=f"{OUT}/05-kitchen.png")

        # KOT ticket page
        oid = (await g.locator("text=/#\\d+/").first.inner_text()).split()[0].strip("#")
        tk = await kitchen.context.new_page(); watch(tk, "ticket")
        await tk.goto(f"{BASE}/kitchen/ticket/{oid}")
        await tk.wait_for_selector("text=KITCHEN ORDER")
        check(await tk.locator("text=+ Full").count() == 1, "kitchen ticket prints options")
        await tk.screenshot(path=f"{OUT}/06-kot.png", full_page=True)
        await tk.close()

        # Serve and rate low -> owner alert
        for label in ["Start cooking", "Mark ready", "Mark served"]:
            await kitchen.click(f"article:has-text('Table 1') >> button:has-text('{label}')")
        await g.wait_for_selector("text=How was your food?", timeout=6000)
        await g.click("button[aria-label='2 stars']")
        await g.fill("textarea", "Naan was cold")
        await g.click("button:has-text('Send')")
        await g.wait_for_selector("text=Thank you for your feedback")
        await owner.wait_for_selector("text=Naan was cold", timeout=6000)
        check(True, "owner gets instant alert for low rating")
        await owner.screenshot(path=f"{OUT}/07-low-rating-alert.png")

        # ---------- Orders page: points, WhatsApp, refund ----------
        await owner.goto(f"{BASE}/admin/orders?x=1")
        await owner.click("button:has-text('Today')")
        card = owner.locator(f"article:has-text('#{oid}')")
        await card.wait_for()
        check(await card.locator("text=Full, Spicy").count() == 1 and await card.locator("text=Naan was cold").count() == 1, "order card shows options and rating")
        wa = await card.locator("a:has-text('WhatsApp')").get_attribute("href")
        check(wa.startswith("https://wa.me/923001239999"), "WhatsApp bill link uses customer number")
        await card.locator("button:has-text('Take payment')").click()
        await card.locator("button:text-is('Cash')").click()
        await card.locator("text=Paid · Cash").wait_for()
        await card.locator("button:has-text('Refund')").click()
        await owner.fill("#ra", "150"); await owner.fill("#rr", "Cold naan")
        await owner.click("form button:has-text('Refund')")
        await card.locator("text=Refunded").wait_for()
        check(True, "owner refunds part of a paid order")
        await owner.screenshot(path=f"{OUT}/08-orders.png")

        # ---------- POS with add-on ----------
        await owner.goto(f"{BASE}/admin/pos")
        await owner.click("button:has-text('Takeaway')")
        await owner.fill("#pn", "Walk-in Bilal"); await owner.fill("#pp", "03211234567")
        await owner.click("button:has-text('Zinger Burger')")
        await owner.click("label:has-text('Extra cheese')")
        await owner.click("button:has-text('Add to cart')")
        await owner.click("button:has-text('Soft Drink')")
        await owner.click("label:has-text('Sprite')")
        await owner.click("button:has-text('Add to cart')")
        await owner.screenshot(path=f"{OUT}/09-pos.png")
        await owner.click("button:has-text('Send to kitchen')")
        await owner.wait_for_selector("text=sent to the kitchen")
        await kitchen.wait_for_selector("article:has-text('Walk-in Bilal') >> text=Extra cheese", timeout=6000)
        check(True, "POS order with add-on reaches kitchen")

        # ---------- Online delivery with area + JazzCash demo ----------
        d = await (await b.new_context(**mob)).new_page(); watch(d, "delivery")
        await d.goto(f"{BASE}/order")
        await d.click("button:has-text('Delivery')")
        await d.click("article:has-text('Chicken Biryani') >> button:has-text('Add')")
        await d.click("label:has-text('Double')"); await d.click("button:has-text('Add to cart')")
        await d.click("button:has-text('Checkout')")
        await d.wait_for_timeout(500)
        check(d.url.endswith("/order"), "checkout button does not place the order")
        await d.fill("#cn", "Ali Khan"); await d.fill("#cp", "03001234567"); await d.fill("#ca", "House 5, Street 2, Phase 6")
        await d.select_option("#da", label="DHA · fee Rs 200 · min Rs 1,000")
        await d.click("label:has-text('JazzCash')")
        await d.screenshot(path=f"{OUT}/10-delivery-checkout.png", full_page=True)
        await d.click("button:has-text('Pay Rs')")
        await d.wait_for_url("**/pay/demo/**")
        await d.click("button:has-text('Approve payment')")
        await d.wait_for_selector("text=Payment successful")
        await d.click("a:has-text('Track my order')")
        await d.wait_for_selector("text=Paid · JazzCash")
        check(await d.locator("text=DHA:").count() == 1, "delivery order shows area, paid by JazzCash")

        # ---------- Pause online orders ----------
        await owner.goto(f"{BASE}/admin/settings")
        await owner.wait_for_selector("text=Opening hours")
        await owner.screenshot(path=f"{OUT}/11-settings.png", full_page=True)
        await owner.check("text=Pause online orders now")
        await owner.click("button:has-text('Save all')")
        await owner.wait_for_selector("text=Saved")
        await d.goto(f"{BASE}/order")
        await d.wait_for_selector("text=not taking online orders")
        check(True, "online ordering shows paused banner")
        await owner.uncheck("text=Pause online orders now")
        await owner.click("button:has-text('Save all')")

        # ---------- Control pages ----------
        await owner.goto(f"{BASE}/admin/reports")
        await owner.wait_for_selector("text=Best selling items")
        async with owner.expect_download() as dl:
            await owner.click("button:has-text('Orders (Excel)')")
        check((await dl.value).suggested_filename.endswith(".csv"), "orders report downloads as CSV")
        await owner.screenshot(path=f"{OUT}/12-reports.png", full_page=True)

        await owner.goto(f"{BASE}/admin/closing")
        await owner.wait_for_selector("text=Should be in the drawer")
        await owner.fill("input[aria-label='Amount']", "500"); await owner.fill("input[aria-label='Reason']", "Ice for drinks")
        await owner.click("form:has-text('Cash in / out') >> button:has-text('Save')")
        await owner.wait_for_selector("text=Ice for drinks")
        await owner.fill("#cc", "1000")
        await owner.screenshot(path=f"{OUT}/13-closing.png", full_page=True)
        await owner.click("button:has-text('Close day')")
        await owner.wait_for_selector("text=Day closed")
        await owner.click("a:has-text('Print Z report')")
        await owner.wait_for_selector("text=Z REPORT")
        check(True, "day closing and Z report")
        await owner.screenshot(path=f"{OUT}/14-z-report.png")

        await owner.goto(f"{BASE}/admin/customers")
        await owner.wait_for_selector("text=Came back")
        await owner.click("tr:has-text('03001239999') >> button:has-text('Details')")
        await owner.wait_for_selector("text=Order history")
        check(await owner.locator("aside a:has-text('WhatsApp offer')").count() == 1, "customer profile with WhatsApp offer")
        await owner.screenshot(path=f"{OUT}/15-customers.png")

        for path, text, name in [("/admin/feedback", "Guest feedback", "16-feedback"), ("/admin/audit", "Audit log", "17-audit")]:
            await owner.goto(BASE + path)
            await owner.wait_for_selector(f"h1:has-text('{text}')")
            await owner.wait_for_timeout(500)
            await owner.screenshot(path=f"{OUT}/{name}.png", full_page=True)
        check(await owner.locator("td:has-text('Refund')").count() >= 1 and await owner.locator("td:has-text('Closed the day')").count() >= 1, "audit log lists refund and day close")

        await owner.goto(f"{BASE}/admin/menu")
        await owner.click("li:has-text('Chicken Karahi') >> button:has-text('Edit')")
        await owner.wait_for_selector("text=Sizes & add-ons")
        check(await owner.locator("input[aria-label='Choice name']").count() == 4, "menu editor shows sizes and spice choices")
        await owner.screenshot(path=f"{OUT}/18-menu-options.png")

        await owner.goto(f"{BASE}/admin/orders/{oid}/bill")
        await owner.wait_for_selector("text=INV-")
        await owner.screenshot(path=f"{OUT}/19-bill.png")

        landing = await b.new_page(viewport={"width": 1300, "height": 900})
        await landing.goto(BASE)
        await landing.wait_for_selector("text=Problems every restaurant has")
        await landing.screenshot(path=f"{OUT}/00-landing.png", full_page=True)

        check(not errors, "no page errors " + (str(errors) if errors else ""))
        await b.close()
    passed = sum(1 for r in results if r[0])
    print(f"\n{passed}/{len(results)} passed")
    sys.exit(0 if passed == len(results) else 1)

os.makedirs(OUT, exist_ok=True)
asyncio.run(main())
