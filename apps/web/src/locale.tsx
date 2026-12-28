import {
  createContext, Fragment, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef,
  useState,
} from 'react';
import { CopyBook, LocaleChoice, type Locale } from '@x-nurse/i18n';
import { UiLocaleProvider } from '@x-nurse/ui';
import { api } from './api';
import { FormatLocale } from './format';
import { useSession } from './session';
import { say } from './say';

type LocaleApi = {
  locale: Locale;
  say(source: string): string;
  choose(next: Locale): Promise<void>;
};

const LocaleContext = createContext<LocaleApi | null>(null);

function deviceLocale(): Locale {
  return LocaleChoice.parse(localStorage.getItem(LocaleChoice.storageKey));
}

function remember(locale: Locale): void {
  localStorage.setItem(LocaleChoice.storageKey, locale);
}

/**
 * Customer-area language (032/FR-001, FR-002). Signed-out screens keep the device choice.
 * A signed-in account restores the stored preference after reload and the next sign-in.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const { state } = useSession();
  const [locale, setLocale] = useState<Locale>(() => {
    const next = typeof localStorage === 'undefined' ? 'pt' : deviceLocale();
    FormatLocale.set(next);
    return next;
  });
  // Pages call `say()` during render and read FormatLocale, not this state (032/FR-003).
  FormatLocale.set(locale);

  const apply = useCallback((next: Locale) => {
    setLocale(next);
    FormatLocale.set(next);
    document.documentElement.lang = LocaleChoice.documentLang(next);
  }, []);

  useEffect(() => {
    apply(locale);
  }, [apply, locale]);

  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const chosen = useRef(false);
  useEffect(() => {
    chosen.current = false;
    if (token === '') {
      apply(deviceLocale());
      return undefined;
    }
    apply(deviceLocale());
    let cancelled = false;
    api.language(token).then((answer) => {
      if (!cancelled && !chosen.current) {
        remember(answer.language);
        apply(answer.language);
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apply, token]);

  const choose = useCallback(async (next: Locale) => {
    chosen.current = true;
    remember(next);
    apply(next);
    if (token !== '') {
      await api.saveLanguage(token, { language: next });
    }
  }, [apply, token]);

  const value = useMemo<LocaleApi>(() => ({
    locale,
    say: (source: string) => CopyBook.say(locale, source),
    choose,
  }), [choose, locale]);

  return (
    <LocaleContext.Provider value={value}>
      <UiLocaleProvider locale={locale}>{children}</UiLocaleProvider>
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleApi {
  const value = useContext(LocaleContext);
  if (!value) {
    throw new Error(say('useLocale needs LocaleProvider'));
  }
  return value;
}

/**
 * Pages call `say()` during render and do not subscribe to the locale. Remounting the tree
 * when the selector changes makes every screen read the new language (032/FR-001, FR-003).
 */
export function LocaleView({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  return <Fragment key={locale}>{children}</Fragment>;
}

/** Language selector of the customer shell and the sign-in screens (032/FR-001, NFR-002). */
export function LanguageSelector() {
  const { locale, choose, say: speak } = useLocale();
  return (
    <div
      role="group"
      aria-label={speak('Idioma')}
      data-testid="language-selector"
      className="inline-flex rounded-lg border border-border bg-card p-0.5"
    >
      <span className="sr-only">{speak('Language of this area')}</span>
      {(['pt', 'en'] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={locale === code}
          className={
            locale === code
              ? 'rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary'
              : 'rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-foreground'
          }
          onClick={() => {
            void choose(code);
          }}
        >
          {code === 'pt' ? speak('PT') : speak('EN')}
        </button>
      ))}
    </div>
  );
}
