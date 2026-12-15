#!/usr/bin/env python3
"""Make publishable copies of the dashboards with Harvey's signature filled in.

The repo is public, so advisor.js and the pages in live/ and otc/ hold the placeholder
__HLL_SIGNATURE__. The real image (base64 JPEG) lives in private/signature.b64, which is
gitignored. Run this, then publish the files it writes to .publish/ (also gitignored)."""
import os
here = os.path.dirname(os.path.abspath(__file__))
sig = "data:image/jpeg;base64," + open(os.path.join(here, "private", "signature.b64")).read().strip()
out = os.path.join(here, ".publish"); os.makedirs(out, exist_ok=True)
for src, name in [("live/deal-desk.html", "deal-desk.html"), ("live/sub-to-pipeline.html", "sub-to-pipeline.html"),
                  ("live/creative-finance-tracker.html", "creative-finance-tracker.html"), ("otc/published.html", "otc.html"), ("wraps/published.html", "wraps.html")]:
    s = open(os.path.join(here, src)).read()
    assert "__HLL_SIGNATURE__" in s, src + " has no signature placeholder"
    open(os.path.join(out, name), "w").write(s.replace("__HLL_SIGNATURE__", sig))
    print("wrote .publish/" + name)
