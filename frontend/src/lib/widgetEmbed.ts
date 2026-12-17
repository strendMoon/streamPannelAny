import type { CSSProperties } from "react";
import type { WidgetEmbedSettings } from "../types";

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

export function stripEmojis(text: string): string {
  return text.replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim();
}

export function embedContainerStyle(s: WidgetEmbedSettings): CSSProperties {
  const justify =
    s.verticalAlign === "top" ? "flex-start" : s.verticalAlign === "middle" ? "center" : "flex-end";
  return {
    width: s.width,
    height: s.height,
    fontSize: s.fontSize,
    color: s.textColor,
    textAlign: s.textAlign,
    backgroundColor: `rgba(0, 0, 0, ${Math.min(100, Math.max(0, s.bgOpacity)) / 100})`,
    display: "flex",
    flexDirection: "column",
    justifyContent: justify,
    overflow: "hidden",
    padding: 8,
    boxSizing: "border-box",
  };
}

export function maybeStrip(text: string, showEmojis: boolean): string {
  return showEmojis ? text : stripEmojis(text);
}
