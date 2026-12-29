import React, { useRef } from 'react';
import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: (nextTheme: 'light' | 'dark') => void;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ theme, onToggle }) => {
  const btnRef = useRef<HTMLButtonElement>(null);

  const handleClick = () => {
    const next: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    const el = btnRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const x = ((rect.left + rect.width / 2) / window.innerWidth) * 100;
      const y = ((rect.top + rect.height / 2) / window.innerHeight) * 100;
      document.documentElement.style.setProperty('--reveal-x', `${x}%`);
      document.documentElement.style.setProperty('--reveal-y', `${y}%`);
    }

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };

    const applyTheme = () => {
      if (next === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        localStorage.setItem('justog-theme', next);
      } catch {
        // ignore storage restrictions
      }
      onToggle(next);
    };

    if (!prefersReduced && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(applyTheme);
    } else {
      document.documentElement.classList.add('theme-flow-fallback');
      applyTheme();
      window.setTimeout(() => {
        document.documentElement.classList.remove('theme-flow-fallback');
      }, 450);
    }
  };

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={handleClick}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className="press-tactile inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-full border border-hairline bg-surface-subtle text-ink-muted hover:text-ink hover:border-hairline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 cursor-pointer shrink-0"
    >
      {theme === 'dark' ? (
        <Sun className="w-4 h-4" strokeWidth={1.65} />
      ) : (
        <Moon className="w-4 h-4" strokeWidth={1.65} />
      )}
    </button>
  );
};
