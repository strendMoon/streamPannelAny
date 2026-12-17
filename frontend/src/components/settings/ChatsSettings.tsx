import { useState } from "react";
import { usePrefsStore } from "../../store/prefs";
import { Button, Card, Input, Label } from "../../components/ui";
import { notifySuccess } from "../../lib/notifications";
import { BANWORDS_PASTE } from "../../lib/banwords";

const BANWORD_COUNT = BANWORDS_PASTE.split(",").filter((w) => w.trim().length > 0).length;

/** Настройки чатов: модерация (стоп-слова, блокировка ссылок) + паста банвордов. */
export function ChatsSettings() {
  const stopWords = usePrefsStore((s) => s.stopWords);
  const blockLinks = usePrefsStore((s) => s.blockLinks);
  const setStopWords = usePrefsStore((s) => s.setStopWords);
  const setBlockLinks = usePrefsStore((s) => s.setBlockLinks);

  const [wordsText, setWordsText] = useState(stopWords.join(", "));
  const [copied, setCopied] = useState(false);
  const [banwordsVisible, setBanwordsVisible] = useState(false);

  const save = () => {
    const words = wordsText
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean);
    setStopWords(words);
    notifySuccess("Настройки чатов сохранены");
  };

  const copyBanwords = async () => {
    try {
      await navigator.clipboard.writeText(BANWORDS_PASTE);
      setCopied(true);
      notifySuccess("Банворды скопированы");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notifySuccess("Выделите текст в окне и скопируйте вручную");
    }
  };

  const applyBanwords = () => {
    const words = BANWORDS_PASTE.split(",")
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length > 0);
    const merged = Array.from(new Set([...stopWords.map((w) => w.toLowerCase()), ...words]));
    setStopWords(merged);
    setWordsText(merged.join(", "));
    notifySuccess("Банворды добавлены в стоп-слова", `Всего слов: ${merged.length}`);
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-panel text-lg">
            🛡️
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Модерация чата</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Сообщения, попавшие под правила, удерживаются в очереди «На модерации» (в Мастерской) — их можно
              одобрить или отклонить.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <Label htmlFor="stop-words">Стоп-слова (через запятую)</Label>
            <Input
              id="stop-words"
              value={wordsText}
              onChange={(e) => setWordsText(e.target.value)}
              placeholder="например: спам, реклама, казино"
            />
            <p className="mt-1 text-xs text-text-secondary">
              Слова ищутся как подстроки без учёта регистра. Сообщение с любым из них попадёт в очередь модерации.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={blockLinks}
            onClick={() => setBlockLinks(!blockLinks)}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-panel/40 p-3.5 text-left transition-colors hover:border-accent/40 hover:bg-panel"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-sm">🔗</span>
              <div>
                <p className="text-sm font-medium text-text-primary">Блокировать сообщения со ссылками</p>
                <p className="text-xs text-text-secondary">Ссылки и домены будут уходить на модерацию</p>
              </div>
            </div>
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                blockLinks ? "bg-accent" : "bg-border"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  blockLinks ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>

          <Button onClick={save}>Сохранить</Button>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-panel text-lg">
              📚
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-text-primary">Банворды со всех площадок</h2>
                <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[0.7rem] font-medium text-accent">
                  {BANWORD_COUNT} слов
                </span>
              </div>
              <p className="mt-1 text-sm text-text-secondary">
                Актуальный сводный список банвордов для Twitch, YouTube, Kick и VK Live. Скопируйте его целиком
                или добавьте сразу в стоп-слова чата.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setBanwordsVisible((v) => !v)}>
              {banwordsVisible ? "🙈 Скрыть" : "👁 Показать"}
            </Button>
            <Button variant="secondary" onClick={() => void copyBanwords()}>
              {copied ? "Скопировано ✓" : "Копировать всё"}
            </Button>
            <Button variant="secondary" onClick={applyBanwords}>
              Добавить в стоп-слова
            </Button>
          </div>
        </div>

        <div className="mt-4">
          <Label htmlFor="banwords-paste">Текстовое окно с банвордами</Label>
          <div className="relative">
            <textarea
              id="banwords-paste"
              readOnly
              value={BANWORDS_PASTE}
              onFocus={(e) => {
                if (banwordsVisible) e.currentTarget.select();
              }}
              aria-hidden={!banwordsVisible}
              className={`h-72 w-full resize-y rounded-xl border border-border bg-base/40 px-3 py-2 font-mono text-xs leading-relaxed text-text-primary focus:outline-none focus:ring-2 focus:ring-accent transition-[filter] ${
                banwordsVisible ? "" : "select-none blur-md"
              }`}
            />
            {!banwordsVisible && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-surface/50">
                <span className="text-2xl">🔒</span>
                <p className="text-sm text-text-secondary">Список скрыт от зрителей на стриме</p>
                <Button variant="secondary" onClick={() => setBanwordsVisible(true)}>
                  Показать список
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
