const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3_600,
  d: 86_400,
  w: 604_800,
};

/**
 * Преобразует человекочитаемую длительность ("15m", "7d", "1h", "300s")
 * в целое число секунд. Используется для `expiresIn` в JWT и TTL в Redis.
 */
export function parseDurationToSeconds(input: string): number {
  const match = /^(\d+)\s*(s|m|h|d|w)$/i.exec(input.trim());
  if (!match) {
    throw new Error(`Неподдерживаемый формат длительности: "${input}"`);
  }
  return Number(match[1]) * UNIT_SECONDS[match[2].toLowerCase()];
}
