'use client';

import { CopyBook } from '@x-nurse/i18n';
import { useEffect, useRef } from 'react';
import { useUiLocale } from '../../ui-locale';
import Appearance from './appearance';

export default function AppearanceControl({ inline = false }: { inline?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const locale = useUiLocale();
  useEffect(() => {
    if (host.current) {
      new Appearance(document, undefined, (source) => CopyBook.say(locale, source)).mount(host.current);
    }
  }, [locale]);
  return <div ref={host} className={inline ? 'appearance-inline' : 'appearance-host'} />;
}
