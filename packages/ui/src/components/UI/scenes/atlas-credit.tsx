'use client';

import { useUiSay } from '../../../ui-locale';

import { cn } from '../../../cn';

/** The credit the license of the atlas asks for, beside every body it draws (decision 0051). */
export function AtlasCredit({ className }: { className?: string }) {
  const say = useUiSay();
  return (
    <p className={cn('text-xs text-muted', className)}>
      {say('Anatomia adaptada de')}{' '}
      <a className="underline underline-offset-2" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html" rel="noreferrer" target="_blank">{say('BodyParts3D')}</a>
      {say(', © The Database Center for Life Science,')}{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer license" target="_blank">{say('CC BY 4.0')}</a>
      {say(', de')}{' '}
      <a className="underline underline-offset-2" href="https://humanatlas.io/" rel="noreferrer" target="_blank">{say('Human Reference Atlas')}</a>
      {say(', NIH HuBMAP, CC BY 4.0, e de')}{' '}
      <a className="underline underline-offset-2" href="https://www.z-anatomy.com/" rel="noreferrer" target="_blank">{say('Z-Anatomy')}</a>
      {say(', The open source atlas of anatomy,')}{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer license" target="_blank">{say('CC BY-SA 4.0')}</a>
      {say('. Pele e rosto:')}{' '}
      <a className="underline underline-offset-2" href="https://static.makehumancommunity.org/" rel="noreferrer" target="_blank">{say('MakeHuman')}</a>
      {say(', pack')}{' '}
      <a className="underline underline-offset-2" href="https://static.makehumancommunity.org/assets/assetpacks/skins02.html" rel="noreferrer" target="_blank">{say('Skins 02')}</a>
      {say(', Mindfront,')}{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noreferrer license" target="_blank">{say('CC0 1.0')}</a>
      .
    </p>
  );
}
