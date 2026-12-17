/**
 * Единый тип ошибки приложения с HTTP-статусом и машинным кодом.
 * Ошибки валидации/авторизации обрабатываются в маршрутах явно,
 * а неизвестные — глобальным error-handler'ом (см. server.ts).
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly payload?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}
