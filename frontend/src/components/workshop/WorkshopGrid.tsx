import { useMemo, useRef, useState } from "react";
import GridLayout, { WidthProvider } from "react-grid-layout";
import type { Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { useWorkshopStore } from "../../store/workshop";
import { MODULE_META } from "../../lib/providers";
import type { LayoutConfig } from "../../types";
import { DockPanel } from "./DockPanel";
import { UnifiedChat } from "./UnifiedChat";
import { PlatformChat, PlatformChatIcon } from "./PlatformChat";
import { DonationFeed } from "./DonationFeed";
import { ControlPanel } from "./ControlPanel";
import { WidgetEmbedModal } from "./WidgetEmbedModal";
import { ObsPreview } from "./ObsPreview";
import { PlatformPreview } from "./PlatformPreview";

const Grid = WidthProvider(GridLayout);

function toLayoutArray(layout: LayoutConfig): Layout[] {
  return Object.entries(layout)
    .filter(([, m]) => m.visible)
    .map(([id, m]) => {
      const minW = MODULE_META[id]?.minW ?? 3;
      const minH = MODULE_META[id]?.minH ?? 3;
      return {
        i: id,
        x: m.x,
        y: m.y,
        // Зажимаем размер до минимума модуля, чтобы не было
        // предупреждения «minHeight/minWidth larger than item».
        w: Math.max(m.w, minW),
        h: Math.max(m.h, minH),
        minW,
        minH,
      };
    });
}

function renderModule(id: string) {
  switch (id) {
    case "unified_chat":
      return <UnifiedChat />;
    case "chat_vk_live":
      return <PlatformChat provider="vk_live" />;
    case "chat_youtube":
      return <PlatformChat provider="youtube" />;
    case "chat_twitch":
      return <PlatformChat provider="twitch" />;
    case "chat_kick":
      return <PlatformChat provider="kick" />;
    case "donation_feed":
      return <DonationFeed />;
    case "control_panel":
      return <ControlPanel />;
    case "preview_obs":
      return <ObsPreview />;
    case "preview_twitch":
      return <PlatformPreview provider="twitch" />;
    case "preview_youtube":
      return <PlatformPreview provider="youtube" />;
    case "preview_kick":
      return <PlatformPreview provider="kick" />;
    case "preview_vk_live":
      return <PlatformPreview provider="vk_live" />;
    default:
      return null;
  }
}

function moduleIcon(id: string) {
  if (id === "chat_vk_live") return <PlatformChatIcon provider="vk_live" />;
  if (id === "chat_youtube") return <PlatformChatIcon provider="youtube" />;
  if (id === "chat_twitch") return <PlatformChatIcon provider="twitch" />;
  if (id === "chat_kick") return <PlatformChatIcon provider="kick" />;
  if (id === "donation_feed") return <span>💜</span>;
  if (id === "control_panel") return <span>📊</span>;
  if (id === "preview_obs") return <span>🎥</span>;
  if (id === "preview_twitch") return <PlatformChatIcon provider="twitch" />;
  if (id === "preview_youtube") return <PlatformChatIcon provider="youtube" />;
  if (id === "preview_kick") return <PlatformChatIcon provider="kick" />;
  if (id === "preview_vk_live") return <PlatformChatIcon provider="vk_live" />;
  if (id === "unified_chat") return <span>💬</span>;
  return null;
}

export function WorkshopGrid() {
  const layout = useWorkshopStore((s) => s.layout);
  const saveLayout = useWorkshopStore((s) => s.saveLayout);
  const setVisible = useWorkshopStore((s) => s.setVisible);
  const [embedId, setEmbedId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = useMemo(() => (layout ? toLayoutArray(layout) : []), [layout]);

  const onLayoutChange = (l: Layout[]) => {
    if (!layout) return;
    const next: LayoutConfig = { ...layout };
    for (const it of l) {
      next[it.i] = { x: it.x, y: it.y, w: it.w, h: it.h, visible: true };
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveLayout(next), 600);
  };

  return (
    <>
      <Grid
        className="layout"
        layout={items}
        cols={12}
        rowHeight={60}
        margin={[12, 12]}
        containerPadding={[0, 0]}
        isDraggable
        isResizable
        draggableHandle=".dock-handle"
        draggableCancel=".no-drag"
        onLayoutChange={onLayoutChange}
      >
        {items.map((it) => (
          <div key={it.i}>
            <DockPanel
              title={MODULE_META[it.i]?.title ?? it.i}
              icon={moduleIcon(it.i)}
              onHide={() => void setVisible(it.i, false)}
              onEmbed={() => setEmbedId(it.i)}
            >
              {renderModule(it.i)}
            </DockPanel>
          </div>
        ))}
      </Grid>
      <WidgetEmbedModal
        widgetId={embedId}
        title={embedId ? MODULE_META[embedId]?.title ?? embedId : ""}
        onClose={() => setEmbedId(null)}
      />
    </>
  );
}
