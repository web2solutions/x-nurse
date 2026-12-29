import { useEffect, useState } from 'react';
import countryCodes from '../../../country-codes.ts';
import { countryOf } from '../../words.ts';

/** A local decorative flag is always accompanied by its accessible country name. */
export default function Country({ code }: { code: string | null }) {
  const [missing, setMissing] = useState(false);
  const lower = code?.toLowerCase() ?? '';
  const known = countryCodes.some((country) => country === lower);
  useEffect(() => setMissing(false), [lower]);
  return (
    <span className="country">
      {known && !missing ? (
        <img
          src={`/flags/${lower}.svg`}
          alt=""
          aria-hidden="true"
          width="24"
          height="18"
          loading="lazy"
          onError={() => setMissing(true)}
        />
      ) : <span className="country-unknown" aria-hidden="true">◌</span>}
      <span>{known ? countryOf(lower.toUpperCase()) : 'País desconhecido'}</span>
    </span>
  );
}
