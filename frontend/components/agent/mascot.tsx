"use client";

import { useLayoutEffect, useRef } from "react";
import { createMascot, type MascotState } from "./mascot-motion";
import "./mascot.css";

export type { MascotState } from "./mascot-motion";

export function Mascot({
  state = "idle",
  size = 240,
  interactive = true,
  label,
}: {
  state?: MascotState;
  size?: number | string;
  interactive?: boolean;
  label?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<ReturnType<typeof createMascot> | null>(null);

  useLayoutEffect(() => {
    if (!root.current) return;
    const animation = createMascot(root.current, { interactive });
    motion.current = animation;
    return () => {
      animation.destroy();
      motion.current = null;
    };
  }, [interactive]);

  useLayoutEffect(() => {
    motion.current?.play(state);
  }, [state, interactive]);

  return (
    <div ref={root} className="mascot" data-state={state} style={{ width: size }}>
      {label && <span className="sr-only">{label}</span>}
      <svg className="mascot__svg" viewBox="0 0 300 220" aria-hidden="true">
        <ellipse
          data-part="shadow"
          className="m-ground"
          cx="150"
          cy="176"
          rx="58"
          ry="6"
        />
        <g data-part="confetti"></g>
        <g data-part="rig">
          <g data-part="lean">
            <g data-part="squash">
              <rect
                data-part="slab"
                className="m-depth"
                x="98"
                y="63"
                width="120"
                height="100"
                rx="18"
              />
              <rect
                data-part="footL"
                className="m-shade"
                x="120"
                y="150"
                width="14"
                height="22"
                rx="5"
              />
              <rect
                data-part="footR"
                className="m-shade"
                x="166"
                y="150"
                width="14"
                height="22"
                rx="5"
              />
              <rect
                data-part="handL"
                className="m-shade"
                x="79"
                y="108"
                width="14"
                height="22"
                rx="7"
              />
              <rect
                data-part="handR"
                className="m-shade"
                x="207"
                y="108"
                width="14"
                height="22"
                rx="7"
              />
              <g data-part="body">
                <rect
                  className="m-body"
                  x="90"
                  y="56"
                  width="120"
                  height="100"
                  rx="18"
                />
                <path
                  className="m-shade"
                  d="M108 56H192A18 18 0 0 1 210 74V80H90V74A18 18 0 0 1 108 56Z"
                />
                <rect
                  className="m-highlight"
                  x="106"
                  y="58.5"
                  width="70"
                  height="2.5"
                  rx="1.25"
                  opacity=".7"
                />
                <circle className="m-highlight m-dot" cx="106" cy="68" r="3.5" />
                <circle className="m-highlight m-dot" cx="117" cy="68" r="3.5" />
                <circle className="m-highlight m-dot" cx="128" cy="68" r="3.5" />
                <rect
                  className="m-highlight"
                  x="176"
                  y="66"
                  width="20"
                  height="4"
                  rx="2"
                  opacity=".6"
                />
                <path
                  className="m-shade"
                  d="M90 142H210V138A18 18 0 0 1 192 156H108A18 18 0 0 1 90 138Z"
                />
                <rect
                  className="m-shade"
                  x="100"
                  y="84"
                  width="100"
                  height="56"
                  rx="10"
                />
                <rect
                  className="m-body"
                  x="100"
                  y="87.5"
                  width="100"
                  height="52.5"
                  rx="10"
                />
                <g data-part="face">
                  <ellipse
                    className="m-blush"
                    cx="113"
                    cy="123"
                    rx="6"
                    ry="3.5"
                    opacity=".55"
                  />
                  <ellipse
                    className="m-blush"
                    cx="187"
                    cy="123"
                    rx="6"
                    ry="3.5"
                    opacity=".55"
                  />

                  <g className="m-face m-face--idle">
                    <rect
                      className="m-ink m-eye"
                      x="126"
                      y="93"
                      width="10"
                      height="18"
                      rx="5"
                    />
                    <rect
                      className="m-ink m-eye"
                      x="164"
                      y="93"
                      width="10"
                      height="18"
                      rx="5"
                    />
                    <circle className="m-shine" cx="133" cy="97" r="1.8" />
                    <circle className="m-shine" cx="171" cy="97" r="1.8" />
                    <polyline
                      className="m-stroke"
                      points="138,119 145,124 138,129"
                      strokeWidth="3.5"
                    />
                    <rect
                      className="m-ink m-cursor"
                      x="149"
                      y="127"
                      width="14"
                      height="3.5"
                      rx="1.5"
                    />
                  </g>

                  <g className="m-face m-face--think">
                    <rect
                      className="m-ink m-eye"
                      x="131"
                      y="90"
                      width="10"
                      height="16"
                      rx="5"
                    />
                    <rect
                      className="m-ink m-eye"
                      x="169"
                      y="90"
                      width="10"
                      height="16"
                      rx="5"
                    />
                    <circle className="m-shine" cx="138" cy="93" r="1.8" />
                    <circle className="m-shine" cx="176" cy="93" r="1.8" />
                    <polyline
                      className="m-stroke"
                      points="136,119 143,124 136,129"
                      strokeWidth="3.5"
                    />
                    <circle className="m-ink m-typing" cx="151" cy="128" r="2.6" />
                    <circle className="m-ink m-typing" cx="159" cy="128" r="2.6" />
                    <circle className="m-ink m-typing" cx="167" cy="128" r="2.6" />
                  </g>

                  <g className="m-face m-face--party">
                    <path
                      className="m-stroke"
                      d="M124 107Q131 95 138 107M162 107Q169 95 176 107"
                      strokeWidth="4"
                    />
                    <path
                      className="m-stroke"
                      d="M138 120Q150 133 162 120"
                      strokeWidth="3.5"
                    />
                  </g>

                  <g className="m-face m-face--error">
                    <path
                      className="m-stroke"
                      d="M126 96L138 108M138 96L126 108M162 96L174 108M174 96L162 108"
                      strokeWidth="3.5"
                    />
                    <path
                      className="m-stroke"
                      d="M136 127Q140 122 144 127Q148 132 152 127Q156 122 160 127Q164 132 166 127"
                      strokeWidth="3"
                    />
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
