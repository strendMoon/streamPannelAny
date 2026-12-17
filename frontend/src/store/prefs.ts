import { create } from "zustand";

interface PrefsState {
  fontSize: number; // 12..20
  compact: boolean;
  stopWords: string[];
  blockLinks: boolean;
  setFontSize: (n: number) => void;
  setCompact: (v: boolean) => void;
  setStopWords: (words: string[]) => void;
  setBlockLinks: (v: boolean) => void;
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const usePrefsStore = create<PrefsState>((set) => ({
  fontSize: load("chat_font_size", 14),
  compact: load("chat_compact", false),
  stopWords: load("chat_stop_words", []),
  blockLinks: load("chat_block_links", true),
  setFontSize: (fontSize) => {
    localStorage.setItem("chat_font_size", JSON.stringify(fontSize));
    set({ fontSize });
  },
  setCompact: (compact) => {
    localStorage.setItem("chat_compact", JSON.stringify(compact));
    set({ compact });
  },
  setStopWords: (stopWords) => {
    localStorage.setItem("chat_stop_words", JSON.stringify(stopWords));
    set({ stopWords });
  },
  setBlockLinks: (blockLinks) => {
    localStorage.setItem("chat_block_links", JSON.stringify(blockLinks));
    set({ blockLinks });
  },
}));
