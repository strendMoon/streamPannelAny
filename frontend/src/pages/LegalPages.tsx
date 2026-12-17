import { Link } from "react-router-dom";

function LegalShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-base p-4 sm:p-8">
      <div className="mx-auto max-w-3xl rounded-lg border border-border bg-surface p-8">
        <Link to="/" className="text-sm text-accent hover:underline">
          ← Назад
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-text-primary">{title}</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-text-secondary">{children}</div>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalShell title="Политика конфиденциальности">
      <p>
        Настоящая Политика определяет порядок обработки персональных данных пользователей сервиса StreamPanel
        в соответствии с Федеральным законом № 152-ФЗ «О персональных данных».
      </p>
      <h2 className="text-base font-semibold text-text-primary">1. Обрабатываемые данные</h2>
      <p>Мы обрабатываем: логин, никнейм, IP-адрес, данные User-Agent, сведения об OAuth-аккаунтах, а также журналы согласий.</p>
      <h2 className="text-base font-semibold text-text-primary">2. Цели обработки</h2>
      <p>Авторизация и работа сервиса, агрегация чатов и донатов, обеспечение безопасности и соблюдение законодательства.</p>
      <h2 className="text-base font-semibold text-text-primary">3. Файлы cookie</h2>
      <p>
        Мы используем только технически необходимые cookie для поддержания сессий (JWT-авторизация).
        Аналитические и рекламные cookie не используются.
      </p>
      <h2 className="text-base font-semibold text-text-primary">4. Права субъекта</h2>
      <p>
        Вы вправе запросить доступ, уточнение, блокирование или удаление своих данных, а также отозвать согласие
        на обработку в любой момент (раздел «Профиль» → «Отозвать согласие и удалить аккаунт»).
      </p>
      <h2 className="text-base font-semibold text-text-primary">5. Локализация</h2>
      <p>Персональные данные пользователей из РФ хранятся и обрабатываются на территории Российской Федерации.</p>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell title="Пользовательское соглашение">
      <p>
        Используя сервис StreamPanel, вы соглашаетесь с настоящим Пользовательским соглашением и Политикой
        конфиденциальности.
      </p>
      <h2 className="text-base font-semibold text-text-primary">1. Предмет соглашения</h2>
      <p>Сервис предоставляет инструменты агрегации чатов и донатов с платформ VK Live, YouTube, Twitch и DonationAlerts.</p>
      <h2 className="text-base font-semibold text-text-primary">2. Обязанности пользователя</h2>
      <p>Пользователь обязуется не использовать сервис для рассылки спама, оскорблений и иного противоправного контента.</p>
      <h2 className="text-base font-semibold text-text-primary">3. Ограничение ответственности</h2>
      <p>Сервис предоставляется «как есть». Мы не несём ответственности за сбои внешних платформ.</p>
    </LegalShell>
  );
}
