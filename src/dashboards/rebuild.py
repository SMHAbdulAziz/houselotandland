#!/usr/bin/env python3
"""Rebuild every dashboard page from its sources with the current advisor.js (Deal Advisor + BatchData store).
live/*.html: the block from '<script>\\n/* Deal Advisor: a chat' to its '</script>' is replaced in place.
otc/ and wraps/: built from parts (_top.html with /*CSS*/, _css.txt, _hub.txt, _pager.txt, _app.js), then the Advisor.
Then run fill-signature.py and publish from .publish/."""
import os
d = os.path.dirname(os.path.abspath(__file__))
adv = open(os.path.join(d, "advisor.js")).read().rstrip()
import subprocess, sys
subprocess.run([sys.executable, os.path.join(d, "inject-bulk.py")], check=True)  # bulk select/delete helper into the four card/table dashboards
M = '<script>\n/* Deal Advisor: a chat'
def inject(html):
    i = html.find(M); assert i >= 0, "no Advisor block"
    j = html.find('\n</script>', i); return html[:i] + '<script>\n' + adv + html[j:]
for f in ["deal-desk.html", "sub-to-pipeline.html", "creative-finance-tracker.html"]:
    p = os.path.join(d, "live", f); html = inject(open(p).read()); open(p, "w").write(html); print("live/" + f)
for app in ["otc", "wraps"]:
    r = lambda f: open(os.path.join(d, app, f)).read()
    top = r("_top.html"); assert "/*CSS*/" in top
    html = top.replace("/*CSS*/", r("_css.txt")) + "\n" + r("_hub.txt") + "\n" + r("_pager.txt") + "\n" + r("_app.js")
    open(os.path.join(d, app, "published.html"), "w").write(inject(html)); print(app + "/published.html")
