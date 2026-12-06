import { gsap } from "gsap";

export type MascotState = "idle" | "look" | "jump" | "think" | "party" | "error";

const PIVOT = { svgOrigin: "150 172" }; // lean rotates around the feet
const BEAT = 0.125; // party stomp beat (125ms)
const NS = "http://www.w3.org/2000/svg";

export function createMascot(
  root: HTMLDivElement,
  { state = "idle", interactive = true }: { state?: MascotState; interactive?: boolean } = {},
) {
  const q = (part: string) => {
    const element = root.querySelector<SVGElement>(`[data-part="${part}"]`);
    if (!element) throw new Error(`Missing mascot part: ${part}`);
    return element;
  };
  const P = {
    rig: q("rig"),
    lean: q("lean"),
    squash: q("squash"),
    slab: q("slab"),
    body: q("body"),
    face: q("face"),
    shadow: q("shadow"),
    confetti: q("confetti"),
    hL: q("handL"),
    hR: q("handR"),
    fL: q("footL"),
    fR: q("footR"),
  };
  const parts = Object.values(P).filter((el) => el !== P.confetti);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const css = getComputedStyle(root);
  const PALETTE = ["body", "highlight", "shade", "shine", "blush"].map((t) =>
    css.getPropertyValue(`--mascot-${t}`).trim(),
  );

  let tls: gsap.core.Animation[] = [];
  let current = state;
  let blinkCall: gsap.core.Tween;

  // Eye blink: 70ms close, 70ms open, random gap 2–5s. Runs in every state that has eyes.
  function blink() {
    const activeFace = ["idle", "look", "jump"].includes(current) ? "idle" : current;
    const eyes = root.querySelectorAll(`.m-face--${activeFace} .m-eye`);
    if (eyes.length) gsap.to(eyes, {
      scaleY: 0.1,
      transformOrigin: "50% 50%",
      duration: 0.07,
      yoyo: true,
      repeat: 1,
    });
    blinkCall = gsap.delayedCall(2 + Math.random() * 3, blink);
  }

  function reset() {
    tls.forEach((t) => t.kill());
    tls = [];
    P.confetti.replaceChildren();
    gsap.killTweensOf([
      ...parts,
      ...root.querySelectorAll(".m-typing, .m-dot, .m-eye"),
    ]);
    gsap.set([...parts, ...root.querySelectorAll(".m-eye")], { clearProps: "transform,opacity" });
    gsap.set(root.querySelectorAll(".m-typing, .m-dot"), {
      clearProps: "opacity",
    });
  }

  const STATES = {
    // Breathing: body stretches 2.5% up, 1% in, 1.6s sine yoyo. Hands bob 2px.
    idle() {
      tls.push(
        gsap.to(P.body, {
          scaleY: 1.025,
          scaleX: 0.99,
          transformOrigin: "50% 100%",
          duration: 1.6,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        }),
      );
      tls.push(
        gsap.to([P.hL, P.hR], {
          y: 2,
          duration: 1.6,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        }),
      );
    },

    // Look around: all parts move on one 0.4s power2.out beat ("<" syncs them).
    // Face shifts 9px toward look direction, back slab 5px opposite (parallax), lean 5deg,
    // near leg stretches 1.12, far leg compresses 0.9, near hand lifts 4px.
    look() {
      const e = { duration: 0.4, ease: "power2.out" };
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.5 });
      const pose = (d: number) =>
        tl
          .to(P.face, { x: -9 * d, ...e })
          .to(P.lean, { rotation: -5 * d, ...PIVOT, ...e }, "<")
          .to(P.slab, { x: 5 * d, ...e }, "<")
          .to(
            d > 0 ? P.fL : P.fR,
            { scaleY: 1.12, transformOrigin: "50% 0%", ...e },
            "<",
          )
          .to(
            d > 0 ? P.fR : P.fL,
            { scaleY: 0.9, transformOrigin: "50% 0%", ...e },
            "<",
          )
          .to(d > 0 ? P.hR : P.hL, { y: -4, ...e }, "<")
          .to(d > 0 ? P.hL : P.hR, { y: 2, ...e }, "<");
      pose(1);
      tl.to({}, { duration: 0.7 });
      pose(-1);
      tl.to({}, { duration: 0.7 });
      tl.to(P.face, { x: 0, ...e })
        .to(P.lean, { rotation: 0, ...PIVOT, ...e }, "<")
        .to(P.slab, { x: 0, ...e }, "<")
        .to([P.fL, P.fR, P.hL, P.hR], { scaleY: 1, y: 0, ...e }, "<");
      tls.push(tl);
    },

    // Jump: anticipation crouch → sine.out rise → power3.in fall (gravity) → squash + overshoot.
    jump() {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
      tl.to(P.squash, {
        scaleY: 0.84,
        scaleX: 1.08,
        transformOrigin: "50% 100%",
        duration: 0.12,
        ease: "power3.in",
      })
        .to([P.hL, P.hR], { y: 5, duration: 0.12, ease: "power3.in" }, "<")
        .to(P.face, { y: 3, duration: 0.12 }, "<")
        .addLabel("up")
        .to(
          P.squash,
          { scaleY: 1.08, scaleX: 0.94, duration: 0.14, ease: "power2.out" },
          "up",
        )
        .to(P.rig, { y: -72, duration: 0.42, ease: "sine.out" }, "up")
        .to(
          P.shadow,
          {
            scale: 0.55,
            opacity: 0.5,
            transformOrigin: "50% 50%",
            duration: 0.42,
            ease: "sine.out",
          },
          "up",
        )
        .to(
          [P.fL, P.fR],
          { scaleY: 0.7, transformOrigin: "50% 0%", duration: 0.2 },
          "up",
        )
        .to([P.hL, P.hR], { y: -8, duration: 0.2 }, "up")
        .to(P.face, { y: 6, duration: 0.25, ease: "power2.out" }, "up") // face lags (follow-through)
        .to(P.slab, { y: 4, duration: 0.3 }, "up")
        .to(P.squash, { scaleY: 1, scaleX: 1, duration: 0.2 }, "up+=0.2")
        .addLabel("down", "up+=0.48")
        .to(P.rig, { y: 0, duration: 0.22, ease: "power3.in" }, "down")
        .to(
          P.shadow,
          { scale: 1, opacity: 1, duration: 0.22, ease: "power3.in" },
          "down",
        )
        .to(P.face, { y: -4, duration: 0.22, ease: "power3.in" }, "down")
        .to(P.slab, { y: -3, duration: 0.22 }, "down")
        .to([P.fL, P.fR], { scaleY: 1, duration: 0.15 }, "down")
        .addLabel("land")
        .to(
          P.squash,
          { scaleY: 0.86, scaleX: 1.1, duration: 0.07, ease: "power2.out" },
          "land",
        )
        .to([P.hL, P.hR], { y: 6, duration: 0.05 }, "land") // hands overshoot
        .to(
          P.squash,
          { scaleY: 1, scaleX: 1, duration: 0.5, ease: "elastic.out(1,0.4)" },
          "land+=0.07",
        )
        .to(
          [P.hL, P.hR],
          { y: 0, duration: 0.3, ease: "back.out(3)" },
          "land+=0.05",
        )
        .to(
          [P.face, P.slab],
          { y: 0, duration: 0.4, ease: "elastic.out(1,0.5)" },
          "land+=0.05",
        );
      tls.push(tl);
    },

    // Thinking: hands type alternately (7px, 0.12s), slow 3deg sway with parallax,
    // typing dots and window dots pulse in staggered sequence.
    think() {
      tls.push(
        gsap.to(P.hL, {
          y: -7,
          duration: 0.12,
          ease: "power1.inOut",
          yoyo: true,
          repeat: -1,
        }),
      );
      tls.push(
        gsap.to(P.hR, {
          y: -7,
          duration: 0.12,
          ease: "power1.inOut",
          yoyo: true,
          repeat: -1,
          delay: 0.12,
        }),
      );
      tls.push(
        gsap
          .timeline({ repeat: -1, yoyo: true })
          .to(P.lean, {
            rotation: -3,
            ...PIVOT,
            duration: 1.2,
            ease: "sine.inOut",
          })
          .to(P.slab, { x: 3, duration: 1.2, ease: "sine.inOut" }, "<")
          .to(P.face, { x: -3, duration: 1.2, ease: "sine.inOut" }, "<"),
      );
      tls.push(
        gsap.fromTo(
          root.querySelectorAll(".m-typing"),
          { opacity: 0.2 },
          {
            opacity: 1,
            duration: 0.35,
            stagger: { each: 0.18, repeat: -1, yoyo: true },
          },
        ),
      );
      tls.push(
        gsap.fromTo(
          root.querySelectorAll(".m-dot"),
          { opacity: 0.35 },
          {
            opacity: 1,
            duration: 0.3,
            stagger: { each: 0.15, repeat: -1, yoyo: true },
          },
        ),
      );
    },

    // Celebrate: 8-beat stomp loop at 125ms/beat, plus two independent confetti timelines.
    // Burst 1 fires 1 beat in from the right hand; burst 2 fires 6 beats in from the left hand (mirrored).
    party() {
      const tl = gsap.timeline({ repeat: -1 });
      [1, 1, 0, -1, -1, -1, 0, 1].forEach((d, i) => {
        const t = i * BEAT,
          dur = BEAT * 0.8;
        tl.to(
          P.lean,
          { rotation: d * 6, ...PIVOT, duration: dur, ease: "power1.out" },
          t,
        )
          .to(P.fL, { y: d > 0 ? -7 : 0, duration: dur }, t)
          .to(P.fR, { y: d < 0 ? -7 : 0, duration: dur }, t)
          .to(
            P.hL,
            { y: d < 0 ? -26 : -6, duration: dur, ease: "back.out(2)" },
            t,
          )
          .to(
            P.hR,
            { y: d > 0 ? -26 : -6, duration: dur, ease: "back.out(2)" },
            t,
          )
          .to(P.slab, { x: -d * 4, duration: dur }, t)
          .to(P.face, { x: d * 3, duration: dur }, t);
      });
      tls.push(tl);

      const burst = (x: number, dir: number) => {
        const g = gsap.timeline();
        for (let i = 0; i < 16; i++) {
          const r = document.createElementNS(NS, "rect");
          const s = 3 + Math.random() * 3;
          r.setAttribute("width", String(s));
          r.setAttribute("height", String(s));
          r.setAttribute("opacity", "0");
          r.setAttribute("fill", PALETTE[i % PALETTE.length]);
          P.confetti.appendChild(r);
          const vx = dir * (20 + Math.random() * 90);
          const up = 50 + Math.random() * 60;
          g.set(r, { x, y: 98, opacity: 1, rotation: 0, svgOrigin: "0 0" }, 0)
            .to(
              r,
              {
                x: x + vx * 0.6,
                y: 98 - up,
                rotation: Math.random() * 360,
                duration: 0.45,
                ease: "sine.out",
              },
              0,
            ) // launch
            .to(
              r,
              {
                x: x + vx,
                y: 98 - up + 110 + Math.random() * 40,
                rotation: "+=200",
                duration: 0.7,
                ease: "power2.in",
              },
              0.45,
            ) // fall
            .to(r, { opacity: 0, duration: 0.3 }, 0.85);
        }
        g.eventCallback("onComplete", () => {
          g.getChildren(false, true, false).forEach((child) => {
            const target = child instanceof gsap.core.Tween && child.targets()[0];
            if (target instanceof SVGElement) target.remove();
          });
        });
        return g;
      };
      const loopBurst = (x: number, dir: number, delay: number) => {
        const t = gsap.timeline({
          repeat: -1,
          delay,
          onRepeat: () => {
            t.clear();
            t.add(burst(x, dir)).to({}, { duration: 0.3 });
          },
        });
        t.add(burst(x, dir)).to({}, { duration: 0.3 });
        return t;
      };
      tls.push(loopBurst(214, 1, BEAT));
      tls.push(loopBurst(86, -1, 6 * BEAT));
    },

    // Error: crouch, 6px shake x6 (50ms), back slab shakes opposite, face glitches in hard steps,
    // elastic recovery, hands slump 4px, slight 2deg droop. Window dots turn blush via CSS.
    error() {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.9 });
      tl.to(P.squash, {
        scaleY: 0.92,
        scaleX: 1.04,
        transformOrigin: "50% 100%",
        duration: 0.08,
        ease: "power3.in",
      })
        .to(P.rig, {
          x: -6,
          duration: 0.05,
          yoyo: true,
          repeat: 5,
          ease: "none",
        })
        .to(
          P.slab,
          { x: 4, duration: 0.05, yoyo: true, repeat: 5, ease: "none" },
          "<",
        )
        .to(
          P.face,
          {
            x: 3,
            y: -1,
            duration: 0.04,
            yoyo: true,
            repeat: 7,
            ease: "steps(1)",
          },
          "<",
        )
        .to([P.rig, P.slab, P.face], { x: 0, y: 0, duration: 0.1 })
        .to(
          P.squash,
          { scaleY: 1, scaleX: 1, duration: 0.4, ease: "elastic.out(1,0.4)" },
          "<",
        )
        .to([P.hL, P.hR], { y: 4, duration: 0.3, ease: "power2.out" }, "<")
        .to(
          P.lean,
          { rotation: 2, ...PIVOT, duration: 0.6, ease: "sine.inOut" },
          "<",
        );
      tls.push(tl);
    },
  };

  // Pointer parallax (idle only): face moves +9px/+5px, slab moves -6px/-3px, lean ±3deg.
  // Different depths moving different amounts = 3D feel. Spring back with elastic on leave.
  const svg = root.querySelector("svg")!;
  function onMove(e: PointerEvent) {
    if (current !== "idle" || reducedMotion.matches) return;
    const r = svg.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
    gsap.to(P.face, {
      x: nx * 9,
      y: ny * 5,
      duration: 0.6,
      ease: "power3.out",
      overwrite: "auto",
    });
    gsap.to(P.slab, {
      x: -nx * 6,
      y: -ny * 3,
      duration: 0.6,
      ease: "power3.out",
      overwrite: "auto",
    });
    gsap.to(P.lean, {
      rotation: nx * 3,
      ...PIVOT,
      duration: 0.8,
      ease: "power3.out",
      overwrite: "auto",
    });
  }
  function onLeave() {
    if (current !== "idle" || reducedMotion.matches) return;
    gsap.to([P.face, P.slab], {
      x: 0,
      y: 0,
      duration: 0.8,
      ease: "elastic.out(1,0.5)",
    });
    gsap.to(P.lean, {
      rotation: 0,
      ...PIVOT,
      duration: 0.8,
      ease: "elastic.out(1,0.5)",
    });
  }
  if (interactive) {
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
  }

  function play(next: MascotState) {
    current = next;
    reset();
    root.dataset.state = next;
    if (!reducedMotion.matches) STATES[next]();
  }

  const onMotionChange = () => play(current);
  reducedMotion.addEventListener("change", onMotionChange);
  blinkCall = gsap.delayedCall(1.5, blink);
  play(state);

  return {
    play,
    get state() {
      return current;
    },
    destroy() {
      reset();
      blinkCall.kill();
      reducedMotion.removeEventListener("change", onMotionChange);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    },
  };
}
