import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg=b.new_page(viewport={"width":1800,"height":1200})
    pg.on("console", lambda m: print("console:",m.text) if m.type in("error","warning") else None)
    pg.on("pageerror", lambda e: print("err:",e))
    for s in sys.argv[1:]:
        q=s.replace(":","&cam="); pg.goto(f"http://localhost:8899/scene.html?s={q}"); pg.wait_for_function("window.__done===true", timeout=120000)
        pg.locator("canvas").screenshot(path=f"/tmp/render/{s.replace(':','-')}.png"); print("ok",s)
    b.close()
