"""Desktop smoke test for the Krvavec map. Start the server on port 3000 first."""
from playwright.sync_api import expect, sync_playwright

URL = "http://localhost:3000/"
expect.set_options(timeout=15_000)


def smoke(page):
    response = page.goto(URL, wait_until="domcontentloaded")
    assert response and response.ok, f"Could not load {URL}"
    page.locator("body[data-ready]").wait_for(state="attached", timeout=60_000)
    expect(page.locator("canvas").first).to_be_visible()
    print("Map ready", flush=True)

    def visit(name):
        tab = page.locator("#sections").get_by_role("button", name=name, exact=True)
        tab.click()
        expect(tab).to_have_attribute("aria-current", "true")
        if name != "Overview":
            expect(page.locator(".panel-head #panel-title")).to_have_text(name)
            rows = page.locator(".panel-list [data-row]")
            expect(rows.first).to_be_visible()
            print(f"{name} · {rows.count()} rows", flush=True)
            return rows

    slopes = visit("Slopes")
    name = slopes.first.locator(".row-title").evaluate("el => el.firstChild.textContent.trim()")
    slopes.first.click()
    expect(page.locator(".detail #panel-title")).to_have_text(name)
    expect(page.locator(".detail .profile svg")).to_be_visible()
    expect(page.locator(".detail dd")).to_have_count(2)
    assert "NaN" not in page.locator(".detail").inner_text()
    page.locator(".panel-close").click()
    expect(page.locator(".detail")).to_have_count(0)
    expect(page.locator(".panel-head #panel-title")).to_have_text("Slopes")
    expect(slopes.first).to_be_visible()
    print(f"Opened and closed {name}", flush=True)

    visit("Ski lifts")
    visit("Lodges")
    visit("Overview")
    expect(page.locator("#panels")).to_be_empty()
    page.locator("#layers").click()
    menu = page.locator("#layer-list")
    expect(menu).to_be_visible()
    for layer in ("runs", "lifts", "peaks", "lodges", "numbers"):
        button = menu.locator(f'[data-layer="{layer}"]')
        initial = button.get_attribute("aria-pressed")
        assert initial in ("true", "false"), f"Missing toggle state for {layer}"
        button.click()
        expect(button).to_have_attribute("aria-pressed", "false" if initial == "true" else "true")
        button.click()
        expect(button).to_have_attribute("aria-pressed", initial)
    menu.locator(".close").click()
    expect(menu).to_be_hidden()
    print("Layer controls checked", flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path="/usr/bin/chromium",
        headless=True,
        args=["--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(f"Page error: {e}"))
    page.on("console", lambda m: errors.append(f"Console: {m.text}") if m.type == "error" else None)
    page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    try:
        smoke(page)
    finally:
        if errors:
            print("\n".join(errors), flush=True)
        browser.close()
    assert not errors, "Browser errors detected"
    print("PASS")
