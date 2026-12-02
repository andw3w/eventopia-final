import { useUI } from '@/store/ui';
import { useMediaQuery } from '@/hooks/useMedia';

/** True while the dark theme is showing (explicit Dark, or System on a dark OS). */
export function useIsDark() {
  const theme = useUI((s) => s.theme);
  const sysDark = useMediaQuery('(prefers-color-scheme: dark)');
  return theme === 'dark' || (theme === 'system' && sysDark);
}
