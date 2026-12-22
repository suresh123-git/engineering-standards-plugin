---
disable-model-invocation: true
name: "stack-web-motion"
description: "Use for web animation, transitions, scroll effects, smooth scrolling or animated backgrounds, and in projects depending on gsap, lenis or vanta. Covers library choice, cleanup, reduced motion and performance."
---
# Web motion (GSAP, Lenis, Vanta)

## Detect

`gsap`, `@gsap/react`, `lenis`, `vanta`, `three`, `p5`, or CDN script tags for them. Also other motion libraries (Motion/Framer Motion, `@angular/animations`, AOS): keep what the project already uses.

## Choosing

Use the lightest option that works, and add a library only when the user asks for an effect that needs it.

| Need | Option |
|---|---|
| Hover, fade, simple state transition | CSS transitions/animations |
| Sequenced timelines, scroll-driven or SVG animation | [GSAP](https://github.com/greensock/GSAP) |
| Smooth scrolling | [Lenis](https://github.com/darkroomengineering/lenis) |
| Decorative WebGL background | [Vanta](https://github.com/tengbao/vanta) |

- **GSAP licence**: free, including commercial use and plugins, but under GreenSock's own licence, not open source. It restricts no-code animation builders that compete with Webflow; [read it](https://gsap.com/community/standard-license/) before building such a tool.
- **Vanta**: the upstream repository has had no commits since January 2023. Say so before adding it, pin the `three`/`p5` version and test it.
- Official AI guidance exists for [GSAP](https://github.com/greensock/gsap-skills) and [Lenis](https://github.com/darkroomengineering/lenis/tree/main/skills/lenis); use it when installed, and check current docs for APIs.

## Review focus

- **Reduced motion**: honour `prefers-reduced-motion` ([accessibility](${CLAUDE_PLUGIN_ROOT}/standards/frontend/accessibility.md)). With GSAP, wrap motion in `gsap.matchMedia()` on `(prefers-reduced-motion: no-preference)`. Keep Lenis `respectReducedMotion` on (the default). Do not start Vanta when reduced motion is requested. Content must stay visible and usable without the animation.
- **Cleanup**: every animation, trigger, ticker callback and instance is released on unmount or route change (GSAP `context.revert()`, `lenis.destroy()`, `effect.destroy()`).
- **SSR**: run only on the client (effects/lifecycle hooks), never during server render.
- **Performance**: animate `transform` and `opacity`, not layout properties; load Vanta and `three` lazily; one Vanta effect per page; provide a static fallback for low-end or mobile devices ([frontend performance](${CLAUDE_PLUGIN_ROOT}/standards/frontend/frontend-performance.md)).

## Implementation conventions

**GSAP in React**: use `useGSAP` from `@gsap/react` with a `scope` ref, after `gsap.registerPlugin(useGSAP, ScrollTrigger)`. Wrap handlers created later in `contextSafe`. Without it, use `gsap.context()` and return `ctx.revert()`.

**ScrollTrigger**: call `ScrollTrigger.refresh()` after images, fonts or content change the layout; animate children of a pinned element, not the element itself; do not combine `scrub` with `toggleActions`; remove `markers` in production.

**Lenis with ScrollTrigger**: drive Lenis from the GSAP ticker so there is one animation loop (do not also set `autoRaf`).

```js
import 'lenis/dist/lenis.css';

const lenis = new Lenis();
lenis.on('scroll', ScrollTrigger.update);
const raf = (time) => lenis.raf(time * 1000); // ticker time is in seconds
gsap.ticker.add(raf);
gsap.ticker.lagSmoothing(0);

// teardown
gsap.ticker.remove(raf);
lenis.destroy();
```

Without GSAP, `new Lenis({ autoRaf: true })`. In React, `lenis/react` provides `<ReactLenis root>`.

**Vanta**: pass the library in and destroy the effect.

```js
import * as THREE from 'three';
import WAVES from 'vanta/dist/vanta.waves.min';

const effect = WAVES({ el, THREE });
// teardown
effect.destroy();
```

## Testing conventions

Test with reduced motion emulated (content visible, no motion). Navigate away and back to catch duplicated triggers or leaked canvases. Check scrolling by keyboard, touch and anchor links.

## Pitfalls

Missing cleanup (doubled animations under React Strict Mode); content left at `opacity: 0` when script fails; two animation loops driving Lenis; CSS `scroll-snap` with Lenis (use `lenis/snap`); nested scroll areas without `data-lenis-prevent`; heavy backgrounds hurting LCP and battery.
