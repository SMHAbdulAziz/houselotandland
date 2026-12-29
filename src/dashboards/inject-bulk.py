#!/usr/bin/env python3
"""Put the current bulk.js (between '/* HLL bulk select */' and '/* /HLL bulk select */') into the four dashboard sources.
Run by rebuild.py; safe to run again."""
import os, re
d = os.path.dirname(os.path.abspath(__file__))
code = open(os.path.join(d, "bulk.js")).read().strip()
A, Z = "/* HLL bulk select */", "/* /HLL bulk select */"
for f in ["live/sub-to-pipeline.html", "live/creative-finance-tracker.html", "otc/_pager.txt", "wraps/_pager.txt"]:
    p = os.path.join(d, f); s = open(p).read()
    i, j = s.find(A), s.find(Z)
    assert i >= 0 and j > i, f + ": no bulk markers"
    s = s[:i] + code + s[j + len(Z):]
    open(p, "w").write(s); print("bulk ->", f)
