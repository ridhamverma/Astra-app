"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

const minimumWidth = 204;
const defaultWidth = 248;
const widestSidebar = 440;

export function readSidebarWidth(key: string, { min = minimumWidth, max = widestSidebar, preferred = defaultWidth } = {}) {
  try {
    const width = Number(localStorage.getItem(key));
    if (width >= min && width <= max) return width;
  } catch { /* The sidebar is usable without browser storage. */ }
  return preferred;
}

export function SidebarResize({
  width, onResize, onCommit, edge = "end", boundary, minimum = minimumWidth, maximum = widestSidebar,
  reserved = 690, label = "Resize sidebar", controls = "agent-sidebar",
}: {
  width: number;
  onResize: (width: number) => void;
  onCommit: (width: number) => void;
  edge?: "start" | "end";
  boundary?: RefObject<HTMLDivElement | null>;
  minimum?: number;
  maximum?: number;
  reserved?: number;
  label?: string;
  controls?: string;
}) {
  const drag = useRef<{ pointer: number; offset: number; width: number } | null>(null);
  const [maxWidth, setMaxWidth] = useState(maximum);
  const direction = edge === "start" ? -1 : 1;

  useLayoutEffect(() => {
    const container = boundary?.current;
    function measure() {
      setMaxWidth(Math.max(minimum, Math.min(maximum, (container?.clientWidth ?? window.innerWidth) - reserved)));
    }
    measure();
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    if (container) observer.observe(container);
    return () => { window.removeEventListener("resize", measure); observer.disconnect(); };
  }, [boundary, maximum, minimum, reserved]);

  function limit(value: number) {
    return Math.round(Math.min(maxWidth, Math.max(minimum, value)));
  }

  function resizeWithKey(event: KeyboardEvent<HTMLDivElement>) {
    const current = limit(width);
    const sizes: Record<string, number> = {
      ArrowLeft: current - 16 * direction, ArrowRight: current + 16 * direction, Home: minimum, End: maxWidth,
    };
    if (!Object.hasOwn(sizes, event.key)) return;
    event.preventDefault();
    const next = limit(sizes[event.key]);
    onResize(next);
    onCommit(next);
  }

  function finish(pointer: number) {
    if (drag.current?.pointer !== pointer) return;
    onCommit(drag.current.width);
    drag.current = null;
  }

  return <div
    className="agent-sidebar-resize"
    data-edge={edge}
    role="separator"
    tabIndex={0}
    aria-label={label}
    aria-controls={controls}
    aria-orientation="vertical"
    aria-valuemin={minimum}
    aria-valuemax={maxWidth}
    aria-valuenow={limit(width)}
    onKeyDown={resizeWithKey}
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const sidebar = event.currentTarget.parentElement;
      if (!sidebar) return;
      const visibleWidth = sidebar.getBoundingClientRect().width;
      drag.current = { pointer: event.pointerId, offset: event.clientX * direction - visibleWidth, width: visibleWidth };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (drag.current?.pointer !== event.pointerId) return;
      const next = limit(event.clientX * direction - drag.current.offset);
      drag.current.width = next;
      onResize(next);
    }}
    onPointerUp={(event) => finish(event.pointerId)}
    onPointerCancel={(event) => finish(event.pointerId)}
    onLostPointerCapture={(event) => finish(event.pointerId)}
  />;
}
