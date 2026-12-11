import {
  createContext, useCallback, useContext, useMemo, useState, type ReactNode,
} from 'react';
import { Languages } from 'lucide-react';
import { Button } from '@x-nurse/ui';

export type OfficeLanguage = 'pt' | 'en';

const storageKey = 'x-nurse.backoffice.language';
const documentLang: Record<OfficeLanguage, string> = { pt: 'pt-BR', en: 'en' };

/** The stored choice; Portuguese unless English was chosen on this device. */
export function storedLanguage(storage: Pick<Storage, 'getItem'> | null): OfficeLanguage {
  try {
    return storage?.getItem(storageKey) === 'en' ? 'en' : 'pt';
  } catch {
    return 'pt';
  }
}

function applyLanguage(language: OfficeLanguage) {
  document.documentElement.lang = documentLang[language];
}

type LanguageState = {
  language: OfficeLanguage;
  setLanguage: (language: OfficeLanguage) => void;
  /** Picks the fixed text of the current language. Operator-entered text never goes through. */
  t: (pt: string, en: string) => string;
};

const LanguageContext = createContext<LanguageState>({
  language: 'pt', setLanguage: () => {}, t: (pt) => pt,
});

/**
 * The interface language of the backoffice (003/FR-023, AC-023.1): Portuguese by default,
 * English on request, kept on this device. The document language follows the choice, so the
 * shared kit labels and screen readers switch too.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setState] = useState<OfficeLanguage>(() => {
    const initial = storedLanguage(typeof localStorage === 'undefined' ? null : localStorage);
    applyLanguage(initial);
    return initial;
  });
  const setLanguage = useCallback((next: OfficeLanguage) => {
    applyLanguage(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // A blocked storage keeps the choice for this page load only.
    }
    setState(next);
  }, []);
  const value = useMemo<LanguageState>(() => ({
    language, setLanguage, t: (pt, en) => (language === 'en' ? en : pt),
  }), [language, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageState {
  return useContext(LanguageContext);
}

/** Switches between Portuguese and English; each label is written in its own language. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { language, setLanguage } = useLanguage();
  const next = language === 'en' ? 'pt' : 'en';
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      lang={documentLang[next]}
      data-testid="language-switch"
      onClick={() => setLanguage(next)}
    >
      <Languages aria-hidden />
      {next === 'en' ? 'English' : 'Português'}
    </Button>
  );
}
