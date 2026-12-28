# 0042. Keep wheel scrolling native

Accepted.

The shell's `main` scroller ran a `wheel` listener that called `scrollBy({ behavior: "smooth" })` for every mouse-wheel notch. Chromium starts a new smooth-scroll animation on each call and drops the previous one, so rapid notches advanced only a fraction of the requested distance: 12 notches moved 238 px instead of 1200 px, and a non-passive wheel listener kept scrolling off the compositor. The catalog only became noticeable after the API started answering, when the home screen grew long enough to scroll.

Remove the custom wheel handler and let the WebView's native scroller own wheel, trackpad, keyboard and scrollbar input. Smoothness stays the platform's, and the compositor can scroll without waiting on the main thread.
