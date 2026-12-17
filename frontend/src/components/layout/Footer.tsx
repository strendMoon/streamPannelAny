import { Link } from "react-router-dom";

export function Footer() {
  return (
    <footer className="flex shrink-0 items-center justify-between border-t border-border px-6 py-3 text-xs text-text-secondary">
      <span>© {new Date().getFullYear()} StreamPanel</span>
      <div className="flex gap-4">
        <Link to="/privacy" className="hover:text-text-primary">
          Политика конфиденциальности
        </Link>
        <Link to="/terms" className="hover:text-text-primary">
          Пользовательское соглашение
        </Link>
      </div>
    </footer>
  );
}
