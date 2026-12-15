#!/usr/bin/env python3
"""Build the Possible Wraps page: python3 build.py <out.html>. Parts: _top.html (with /*CSS*/), _css.txt, _hub.txt, _pager.txt, _app.js, then ../advisor.js."""
import sys, os
d = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(d, "published.html")
r = lambda f: open(os.path.join(d, f)).read()
top = r('_top.html'); assert '/*CSS*/' in top
html = top.replace('/*CSS*/', r('_css.txt')) + '\n' + r('_hub.txt') + '\n' + r('_pager.txt') + '\n' + r('_app.js')
adv = open(os.path.join(d, '..', 'advisor.js')).read()
m = '<script>\n/* Deal Advisor: a chat'; i = html.find(m); assert i >= 0
j = html.find('\n</script>', i); html = html[:i] + '<script>\n' + adv.rstrip() + html[j:]
open(out, 'w').write(html); print(out, len(html))
