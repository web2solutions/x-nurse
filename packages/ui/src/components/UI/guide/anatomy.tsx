'use client';

import { useUiSay } from '../../../ui-locale';

import { useId, type ReactNode } from 'react';
import { AnatomyModel, type BodyView, type Build } from '../../../anatomy-model';
import { GuideMedia, type MediaKey } from '../../../guide-media';

const gid = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/gu, '');

/** A registered photo when one exists, else the drawn fallback. */
export function GuidePhoto({ mediaKey, className, children }: { mediaKey: MediaKey; className?: string; children: ReactNode }) {
  const say = useUiSay();
  const media = GuideMedia.get(mediaKey);
  if (!media.photo) return <>{children}</>;
  return <figure className={className}>
    <img src={media.src} alt={say(media.alt)} loading="lazy" decoding="async" className="h-auto w-full rounded-xl object-cover" />
    <figcaption className="mt-1 text-[10px] text-subtle">{media.credit} · {media.license}</figcaption>
  </figure>;
}

export type FigureSite = {
  label: string; cx: number; cy: number; rx: number; ry: number;
  order?: number; on?: boolean; cited?: boolean; caption?: boolean;
};

/**
 * Anatomical figure in a neutral sculpted tone (no face, no identity), drawn in the 200 x 240 box
 * the site coordinates use. Build parameters let the same figure show a before/after change.
 */
export function AnatomyFigure({ view = 'frente', build = { fat: 0, muscle: 0 }, sites = [], label, className = 'h-60' }: {
  view?: BodyView; build?: Build; sites?: FigureSite[]; label: string; className?: string;
}) {
  const id = gid(useId());
  const shape = AnatomyModel.build(build.fat, build.muscle);
  const torso = AnatomyModel.torso(shape);
  const arms = [AnatomyModel.arm(shape, 1), AnatomyModel.arm(shape, -1)];
  const abs = view === 'frente' ? AnatomyModel.absOpacity(shape) : 0;
  return <svg viewBox="0 0 200 240" className={`mx-auto max-w-full ${className}`} role="img" aria-label={label}>
    <defs>
      <linearGradient id={`${id}-skin`} x1="0" x2="1">
        <stop offset="0" stopColor="#a67c5d" /><stop offset=".16" stopColor="#e4c4a8" /><stop offset=".4" stopColor="#f4dfcf" />
        <stop offset=".55" stopColor="#efd3bf" /><stop offset=".82" stopColor="#d2aa8c" /><stop offset="1" stopColor="#9a704f" />
      </linearGradient>
      <linearGradient id={`${id}-arm`} x1="0" x2="1">
        <stop offset="0" stopColor="#9a704f" /><stop offset=".45" stopColor="#f0d5c0" /><stop offset="1" stopColor="#b4896a" />
      </linearGradient>
      <radialGradient id={`${id}-form`} cx=".4" cy=".18" r=".75">
        <stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset=".5" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#6b3f28" stopOpacity=".22" />
      </radialGradient>
      <radialGradient id={`${id}-head`} cx=".38" cy=".32" r=".72">
        <stop offset="0" stopColor="#f7e6d8" /><stop offset=".7" stopColor="#e2bfa6" /><stop offset="1" stopColor="#a67c5d" />
      </radialGradient>
      <filter id={`${id}-ground`} x="-20%" y="-40%" width="140%" height="180%">
        <feGaussianBlur stdDeviation="1.4" />
      </filter>
    </defs>
    <ellipse cx="100" cy="234" rx="42" ry="4.5" fill="#000" opacity=".35" filter={`url(#${id}-ground)`} />
    {arms.map((d) => <path key={d.slice(0, 12)} d={d} fill={`url(#${id}-arm)`} stroke="#8d6248" strokeWidth=".45" />)}
    <path d={torso} fill={`url(#${id}-skin)`} stroke="#8d6248" strokeWidth=".45" />
    <path d={torso} fill={`url(#${id}-form)`} />
    <path d="M93 36q7 5 14 0v7q-7 5-14 0Z" fill="#c99578" />
    <ellipse cx="100" cy="39" rx="9" ry="2.4" fill="#6b3f28" opacity=".16" />
    <ellipse cx="100" cy="22" rx="12.5" ry="15.5" fill={`url(#${id}-head)`} stroke="#8d6248" strokeWidth=".45" />
    <ellipse cx="87.5" cy="24" rx="2.1" ry="3.6" fill="#d7b093" />
    <ellipse cx="112.5" cy="24" rx="2.1" ry="3.6" fill="#c49a7c" />
    <g fill="none" stroke="#8d5e45" strokeWidth=".55" strokeLinecap="round" opacity=".4">
      {AnatomyModel.contours(view, shape).map((d) => <path key={d} d={d} />)}
    </g>
    {abs > 0 ? <g fill="none" stroke="#8d5e45" strokeWidth=".45" opacity={abs}>
      <path d="M90 95q10 2.4 20 0M91 105q9 2.2 18 0M93 115q7 1.6 14 0" />
    </g> : null}
    {view === 'frente' ? <g fill="none" stroke="#8d5e45" strokeWidth=".5" strokeLinecap="round" opacity=".38">
      <path d="M76 56q24 7 48 0" />
      <path d="M100 60v24" />
      <path d="M84 80q16 7 32 0" />
      <ellipse cx="100" cy="112" rx="1.5" ry="2.2" fill="#7a5340" stroke="none" opacity=".75" />
      <ellipse cx="88" cy="186" rx="3.2" ry="2.2" fill="#fff" stroke="none" opacity=".22" />
      <ellipse cx="112" cy="186" rx="3.2" ry="2.2" fill="#fff" stroke="none" opacity=".22" />
    </g> : <g fill="none" stroke="#8d5e45" strokeWidth=".55" strokeLinecap="round" opacity=".42">
      <path d="M100 46v86" />
      <path d="M78 70q10 16 8 34M122 70q-10 16-8 34" />
      <path d="M82 132q18 12 36 0" />
      <ellipse cx="90" cy="118" rx="9" ry="7" fill="#6b3f28" stroke="none" opacity=".1" />
      <ellipse cx="110" cy="118" rx="9" ry="7" fill="#6b3f28" stroke="none" opacity=".1" />
    </g>}
    {sites.map((site) => {
      const sideLabel = site.cx > 108 || site.cx < 92;
      const anchor = site.cx > 108 ? 'start' : site.cx < 92 ? 'end' : 'middle';
      const labelX = site.cx > 108 ? site.cx + site.rx + 3 : site.cx < 92 ? site.cx - site.rx - 3 : site.cx;
      const labelY = sideLabel ? site.cy + 3 : site.cy + site.ry + 10;
      return <g key={`${site.label}-${site.cx}`}>
        <ellipse cx={site.cx} cy={site.cy} rx={site.rx} ry={site.ry} fill="#4265f9" fillOpacity={site.on ? 0.82 : site.cited === false ? 0.42 : 0.62} stroke="#7dd3fc" strokeWidth={site.on ? 2.4 : 1.8} strokeDasharray={site.cited === false && !site.on ? '4 2' : undefined} />
        {site.order ? <text x={site.cx} y={site.cy + 4} fill="#f8fafc" fontSize="11" fontWeight="700" textAnchor="middle" stroke="#0b1424" strokeWidth=".6" paintOrder="stroke">{site.order}</text> : null}
        {site.caption === false ? null : <text x={labelX} y={labelY} fill="#e8eef8" fontSize="8" fontWeight="600" textAnchor={anchor} stroke="#0b1424" strokeWidth="2" paintOrder="stroke">{site.label}</text>}
      </g>;
    })}
  </svg>;
}

const FAT_LOBULES: [number, number, number, number][] = [
  [28, 66, 12, 8], [52, 74, 14, 9], [78, 64, 11, 7], [100, 78, 15, 10],
  [126, 68, 13, 8], [150, 80, 16, 9], [176, 66, 12, 8], [200, 76, 14, 10],
  [224, 64, 11, 7], [40, 88, 13, 8], [70, 90, 12, 7], [108, 92, 14, 6],
  [142, 90, 13, 7], [178, 88, 15, 8], [214, 90, 12, 7], [246, 78, 10, 8],
];

/** Skin cross-section with the needle at each stated angle; deeper angles reach further. */
export function SkinSection({ angles }: { angles: number[] }) {
  const say = useUiSay();
  const id = gid(useId());
  const colors = ['#1d4ed8', '#0e7490'];
  return <figure className="rounded-xl border border-border bg-background/40 p-3">
    <svg viewBox="0 0 260 150" className="h-auto w-full" role="img" aria-label={`${say("Corte da pele com a agulha a")} ${angles.map((angle) => `${angle}°`).join(` ${say("e")} `)}: ${say("epiderme, derme, tecido subcutâneo e músculo")}`}>
      <defs>
        <linearGradient id={`${id}-dermis`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e7b5a4" /><stop offset="1" stopColor="#c48478" />
        </linearGradient>
        <linearGradient id={`${id}-fat`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f8e7b8" /><stop offset="1" stopColor="#e2c27a" />
        </linearGradient>
        <linearGradient id={`${id}-muscle`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#c45a58" /><stop offset="1" stopColor="#7a2e34" />
        </linearGradient>
        <linearGradient id={`${id}-steel`} x1="0" x2="1">
          <stop offset="0" stopColor="#94a3b8" /><stop offset=".45" stopColor="#f8fafc" /><stop offset="1" stopColor="#64748b" />
        </linearGradient>
        <clipPath id={`${id}-tissue`}><rect x="0" y="34" width="260" height="116" /></clipPath>
      </defs>
      <rect x="0" y="39" width="260" height="15" fill={`url(#${id}-dermis)`} />
      <rect x="0" y="54" width="260" height="44" fill="#f3ddb0" />
      <g clipPath={`url(#${id}-tissue)`}>
        {FAT_LOBULES.map(([cx, cy, rx, ry]) => <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}-fat)`} stroke="#c9a15a" strokeWidth=".4" />)}
      </g>
      <path d="M0 54h260M0 98h260" stroke="#b08968" strokeWidth=".6" opacity=".7" />
      <rect x="0" y="98" width="260" height="52" fill={`url(#${id}-muscle)`} />
      {[0, 1, 2, 3, 4, 5].map((band) => <g key={band} opacity=".45">
        <path d={`M${band * 44} 104q22 6 44 0v40q-22 5-44 0Z`} fill="#922f36" />
        <path d={`M${band * 44 + 8} 112h28M${band * 44 + 10} 122h24M${band * 44 + 8} 132h28`} stroke="#f3c1c1" strokeWidth=".6" />
      </g>)}
      <path d="M0 34q18-3 36 0t36 0 36 0 36 0 36 0 36 0 44 0v6H0Z" fill="#f0c7b4" />
      <path d="M0 34q18-3 36 0t36 0 36 0 36 0 36 0 36 0 44 0" fill="none" stroke="#a67862" strokeWidth=".8" />
      <path d="M210 34c2 6 1 12-1 16" fill="none" stroke="#6b3a32" strokeWidth=".7" />
      <path d="M214 48c6 2 10 1 14-2" fill="none" stroke="#9a4038" strokeWidth=".5" opacity=".7" />
      <g fontSize="8" fill="#1c1917">
        <text x="6" y="30">{say("Epiderme")}</text>
        <text x="6" y="49">{say("Derme")}</text>
        <text x="6" y="78">{say("Tecido subcutâneo")}</text>
        <text x="6" y="112" fill="#fff7f7">{say("Músculo")}</text>
      </g>
      {angles.map((angle, index) => {
        const entry: [number, number] = [132 + index * 46, 34];
        const depth = angle >= 75 ? 48 : 32;
        const { tip, tail } = AnatomyModel.needle(angle, entry, depth, 36);
        const color = colors[index % colors.length] ?? '#1d4ed8';
        return <g key={angle}>
          <path d={`M${tail[0]} ${tail[1]}L${tip[0]} ${tip[1]}`} stroke={`url(#${id}-steel)`} strokeWidth="2.4" strokeLinecap="round" />
          <path d={`M${tip[0]} ${tip[1]}l${angle >= 75 ? -1.2 : 2.4} ${angle >= 75 ? -5 : -3.2}`} stroke="#e2e8f0" strokeWidth="1.1" strokeLinecap="round" />
          <rect x={tail[0] - 3.2} y={tail[1] - 4} width="6.4" height="7" rx="1.4" fill={color} transform={`rotate(${90 - angle} ${tail[0]} ${tail[1]})`} />
          <text x={tail[0] + 8} y={Math.max(12, tail[1] - 2)} fontSize="11" fontWeight="700" fill={color}>{angle}°</text>
        </g>;
      })}
    </svg>
    <figcaption className="mt-1 text-center text-[11px] text-muted">{say("Ângulo citado no texto. A ponta fica no tecido subcutâneo; o ângulo maior desce mais fundo.")}</figcaption>
  </figure>;
}

/** Glass vial with a flip-off cap: lyophilised cake when sealed, clear solution once mixed. */
export function VialArt({ mixed, fill = 0.45, label, className = 'h-36', x, y, width, height }: {
  mixed: boolean; fill?: number; label?: string; className?: string; x?: number; y?: number; width?: number; height?: number;
}) {
  const id = gid(useId());
  const level = AnatomyModel.vialLevel(fill);
  const nested = x !== undefined;
  return <svg viewBox="0 0 80 140" x={x} y={y} width={width} height={height} className={nested ? undefined : `w-auto ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs>
      <linearGradient id={`${id}-glass`} x1="0" x2="1"><stop offset="0" stopColor="#8fb3d9" stopOpacity=".55" /><stop offset=".25" stopColor="#e2ecf7" stopOpacity=".25" /><stop offset=".7" stopColor="#8fb3d9" stopOpacity=".12" /><stop offset="1" stopColor="#5b7fa8" stopOpacity=".6" /></linearGradient>
      <linearGradient id={`${id}-metal`} x1="0" x2="1"><stop offset="0" stopColor="#6b7280" /><stop offset=".4" stopColor="#e5e7eb" /><stop offset="1" stopColor="#4b5563" /></linearGradient>
      <linearGradient id={`${id}-cap`} x1="0" x2="1"><stop offset="0" stopColor="#2b48c9" /><stop offset=".45" stopColor="#6d8bff" /><stop offset="1" stopColor="#1e3596" /></linearGradient>
      <linearGradient id={`${id}-liquid`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7dd3fc" stopOpacity=".55" /><stop offset="1" stopColor="#38bdf8" stopOpacity=".3" /></linearGradient>
      <clipPath id={`${id}-body`}><path d="M17 42q0-6 8-8h30q8 2 8 8v82q0 8-8 8H25q-8 0-8-8Z" /></clipPath>
    </defs>
    <ellipse cx="40" cy="134" rx="26" ry="3.5" fill="#000" opacity=".3" />
    <g clipPath={`url(#${id}-body)`}>
      {mixed ? <>
        <rect x="14" y={level} width="54" height={134 - level} fill={`url(#${id}-liquid)`} />
        <ellipse cx="40" cy={level} rx="23" ry="2.2" fill="#bae6fd" opacity=".7" />
      </> : <>
        <path d="M17 116q12-5 23-3t23-2v21H17Z" fill="#f1f5f9" />
        <path d="M17 116q12-5 23-3t23-2" fill="none" stroke="#cbd5e1" strokeWidth="1" />
        {[[26, 122], [36, 126], [48, 121], [55, 127], [31, 128]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r=".9" fill="#cbd5e1" />)}
      </>}
      <rect x="17" y="64" width="46" height="30" fill="#f8fafc" opacity=".92" />
      <rect x="17" y="64" width="46" height="5" fill="#4265f9" opacity=".85" />
      <path d="M23 76h26M23 82h18M23 88h22" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
    </g>
    <path d="M17 42q0-6 8-8h30q8 2 8 8v82q0 8-8 8H25q-8 0-8-8Z" fill={`url(#${id}-glass)`} stroke="#9fb7d4" strokeOpacity=".7" strokeWidth="1.2" />
    <path d="M22 44v76" stroke="#ffffff" strokeOpacity=".55" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="26" y="26" width="28" height="9" rx="1.5" fill={`url(#${id}-metal)`} />
    <rect x="23" y="18" width="34" height="10" rx="2" fill={`url(#${id}-metal)`} />
    <rect x="22" y="8" width="36" height="11" rx="3" fill={`url(#${id}-cap)`} />
    <ellipse cx="40" cy="9" rx="14" ry="2" fill="#a5b8ff" opacity=".5" />
  </svg>;
}
