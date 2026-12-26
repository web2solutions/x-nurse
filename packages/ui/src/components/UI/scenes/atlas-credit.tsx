import { cn } from '../../../cn';

/** The credit the license of the atlas asks for, beside every body it draws (decision 0051). */
export function AtlasCredit({ className }: { className?: string }) {
  return (
    <p className={cn('text-xs text-muted', className)}>
      Anatomia adaptada de{' '}
      <a className="underline underline-offset-2" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html" rel="noreferrer" target="_blank">BodyParts3D</a>
      , © The Database Center for Life Science,{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer license" target="_blank">CC BY 4.0</a>
      , de{' '}
      <a className="underline underline-offset-2" href="https://humanatlas.io/" rel="noreferrer" target="_blank">Human Reference Atlas</a>
      , NIH HuBMAP, CC BY 4.0, e de{' '}
      <a className="underline underline-offset-2" href="https://www.z-anatomy.com/" rel="noreferrer" target="_blank">Z-Anatomy</a>
      , The open source atlas of anatomy,{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer license" target="_blank">CC BY-SA 4.0</a>
      . Pele e rosto:{' '}
      <a className="underline underline-offset-2" href="https://static.makehumancommunity.org/" rel="noreferrer" target="_blank">MakeHuman</a>
      ,{' '}
      <a className="underline underline-offset-2" href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noreferrer license" target="_blank">CC0 1.0</a>
      .
    </p>
  );
}
