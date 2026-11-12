import { useEffect, useState } from 'react';

export type EffectiveTheme = 'light' | 'dark' | 'oled';

export function resolveEffectiveTheme(): EffectiveTheme {
  if (typeof document === 'undefined') return 'dark';
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'oled') return 'oled';
  if (attr === 'light') return 'light';
  if (attr === 'dark') return 'dark';
  // 'system' (aucun attribut data-theme)
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function useEffectiveTheme(): EffectiveTheme {
  const [theme, setTheme] = useState<EffectiveTheme>(() => resolveEffectiveTheme());

  useEffect(() => {
    const update = () => setTheme(resolveEffectiveTheme());
    update();

    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });

    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
    if (media) {
      if (media.addEventListener) {
        media.addEventListener('change', update);
      } else {
        // Safari < 14 fallback
        media.addListener(update);
      }
    }

    return () => {
      observer.disconnect();
      if (media) {
        if (media.removeEventListener) {
          media.removeEventListener('change', update);
        } else {
          media.removeListener(update);
        }
      }
    };
  }, []);

  return theme;
}
