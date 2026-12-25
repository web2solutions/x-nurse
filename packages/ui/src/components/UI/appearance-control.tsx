'use client';

import { useEffect, useRef } from 'react';
import Appearance from './appearance';

export default function AppearanceControl({ inline = false }: { inline?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (host.current) new Appearance(document).mount(host.current);
  }, []);
  return <div ref={host} className={inline ? 'appearance-inline' : 'appearance-host'} />;
}
