/** Presentation constants only. No value here participates in engine timing. */
export const PLAYBACK_DESIGN = {
  motionDetailZoom: 0.35, distantFrameMs: 1000 / 30,
  mobileFitPadding: { top: "12px", bottom: "76px", left: "20px", right: "20px" },
  fitPadding: { top: "40px", bottom: "80px", left: "210px", right: "35px" }, resizeDebounceMs: 120, followIntervalMs: 160,
  uiIntervalMs: 100, liveIntervalMs: 1200, logRowHeight: 60, logWindowRows: 12, logOverscan: 4,
  waiting: "#ebbf66", service: "#83bfef", transfer: "#bfabe9", rejected: "#ffa8a0", completed: "#8fdbb0",
  text: "#ecebe6", secondary: "#a8a59c", border: "#77756e", surface: "#262624", track: "#77756e",
} as const;
