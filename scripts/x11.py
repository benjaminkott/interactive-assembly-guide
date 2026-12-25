#!/usr/bin/env python3
"""Mouse, keys and windows of an X display, without packages: x11.py <display> click x y | dbl x y | right x y | move x y | wheel x y n | key Name+Name | wins | focus id | size id x y w h | sleep s, one after the other"""
import ctypes as C, sys, time
X, T = C.CDLL("libX11.so.6"), C.CDLL("libXtst.so.6")
X.XOpenDisplay.restype = C.c_void_p; X.XDefaultRootWindow.restype = C.c_ulong; X.XDefaultRootWindow.argtypes = [C.c_void_p]
X.XFlush.argtypes = [C.c_void_p]; X.XSync.argtypes = [C.c_void_p, C.c_int]
for f, a in (("XTestFakeMotionEvent", [C.c_void_p, C.c_int, C.c_int, C.c_int, C.c_ulong]), ("XTestFakeButtonEvent", [C.c_void_p, C.c_uint, C.c_int, C.c_ulong]), ("XTestFakeKeyEvent", [C.c_void_p, C.c_uint, C.c_int, C.c_ulong])): getattr(T, f).argtypes = a
X.XStringToKeysym.argtypes = [C.c_char_p]; X.XStringToKeysym.restype = C.c_ulong; X.XKeysymToKeycode.argtypes = [C.c_void_p, C.c_ulong]; X.XKeysymToKeycode.restype = C.c_ubyte
X.XQueryTree.argtypes = [C.c_void_p, C.c_ulong, C.POINTER(C.c_ulong), C.POINTER(C.c_ulong), C.POINTER(C.POINTER(C.c_ulong)), C.POINTER(C.c_uint)]
X.XGetGeometry.argtypes = [C.c_void_p, C.c_ulong, C.POINTER(C.c_ulong)] + [C.POINTER(C.c_int)] * 2 + [C.POINTER(C.c_uint)] * 4
X.XFetchName.argtypes = [C.c_void_p, C.c_ulong, C.POINTER(C.c_char_p)]; X.XMoveResizeWindow.argtypes = [C.c_void_p, C.c_ulong, C.c_int, C.c_int, C.c_uint, C.c_uint]
X.XSetInputFocus.argtypes = [C.c_void_p, C.c_ulong, C.c_int, C.c_ulong]; X.XRaiseWindow.argtypes = [C.c_void_p, C.c_ulong]
X.XGetWindowAttributes.argtypes = [C.c_void_p, C.c_ulong, C.c_void_p]
d = X.XOpenDisplay(sys.argv[1].encode()); a = sys.argv[2:]
def flush(s=0.12): X.XSync(d, 0); time.sleep(s)
def move(x, y): T.XTestFakeMotionEvent(d, -1, int(x), int(y), 0); flush()
def press(b): T.XTestFakeButtonEvent(d, b, 1, 0); flush(0.05); T.XTestFakeButtonEvent(d, b, 0, 0); flush(0.05)
def wins():
    r, p, k, n = C.c_ulong(), C.c_ulong(), C.POINTER(C.c_ulong)(), C.c_uint(); X.XQueryTree(d, X.XDefaultRootWindow(d), r, p, k, n)
    for i in range(n.value):
        g = C.c_ulong(); x, y = C.c_int(), C.c_int(); w, h, b, q = (C.c_uint() for _ in range(4)); X.XGetGeometry(d, k[i], g, x, y, w, h, b, q)
        name = C.c_char_p(); X.XFetchName(d, k[i], name); at = (C.c_int * 60)(); X.XGetWindowAttributes(d, k[i], at)
        shown = at[23] == 2      # map_state on 64 bit
        if w.value > 40 and h.value > 20: yield k[i], x.value, y.value, w.value, h.value, shown, (name.value or b"").decode("utf8", "replace")
while a:
    c = a.pop(0)
    if c in ("click", "dbl", "move", "right"):
        move(a.pop(0), a.pop(0))
        for _ in range({"click": 1, "right": 1, "dbl": 2, "move": 0}[c]): press(3 if c == "right" else 1)
    elif c == "wheel":
        move(a.pop(0), a.pop(0)); n = int(a.pop(0))
        for _ in range(abs(n)): press(5 if n > 0 else 4)
    elif c == "key":
        ks = [X.XKeysymToKeycode(d, X.XStringToKeysym(k.encode())) for k in a.pop(0).split("+")]
        for k in ks: T.XTestFakeKeyEvent(d, k, 1, 0)
        for k in ks[::-1]: T.XTestFakeKeyEvent(d, k, 0, 0)
        flush()
    elif c == "wins":
        for w in wins(): print(*w)
    elif c == "size":
        w = int(a.pop(0)); X.XMoveResizeWindow(d, w, *(int(a.pop(0)) for _ in range(4))); X.XRaiseWindow(d, w); X.XSetInputFocus(d, w, 1, 0); flush()
    elif c == "focus": w = int(a.pop(0)); X.XRaiseWindow(d, w); X.XSetInputFocus(d, w, 1, 0); flush()
    elif c == "sleep": time.sleep(float(a.pop(0)))
