import sanitizeHtml from "sanitize-html";

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  // Для чата/донатов — только текст, без HTML-тегов и атрибутов.
  allowedTags: [],
  allowedAttributes: {},
  disallowedTagsMode: "discard",
  // Не пропускаем «уязвимые» теги (<style>, <title> и т.п.)
  allowVulnerableTags: false,
};

/**
 * XSS-санитизация пользовательского ввода (сообщения чата, донаты, никнеймы).
 * Убирает любые теги/атрибуты/события, оставляет чистый текст и обрезает длину.
 */
export function sanitizeText(input: string, maxLength = 500): string {
  const cleaned = sanitizeHtml(input, SANITIZE_OPTIONS);
  return cleaned.trim().slice(0, maxLength);
}
