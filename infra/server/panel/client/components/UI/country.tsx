import { useEffect, useState } from 'react';
import CountryPresentation from '../../../country-presentation.ts';

/** A local decorative flag is always accompanied by its accessible country name. */
export default function Country({ code }: { code: string | null }) {
  const [missing, setMissing] = useState(false);
  const country = CountryPresentation.of(code);
  useEffect(() => setMissing(false), [country.code]);
  return (
    <span className="country">
      {country.flag !== null && !missing ? (
        <img
          src={country.flag}
          alt=""
          aria-hidden="true"
          width="24"
          height="18"
          loading="lazy"
          onError={() => setMissing(true)}
        />
      ) : <span className="country-unknown" aria-hidden="true">◌</span>}
      <span>{country.name}</span>
    </span>
  );
}
