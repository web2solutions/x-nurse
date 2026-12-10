import { useId, type ReactNode } from 'react';
import { AnatomyModel, type BodyView, type Build } from '../../../anatomy-model';
import { GuideMedia, type MediaKey } from '../../../guide-media';

const gid = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/gu, '');

/** A registered photo when one exists, else the drawn fallback. */
export function GuidePhoto({ mediaKey, className, children }: { mediaKey: MediaKey; className?: string; children: ReactNode }) {
  const media = GuideMedia.get(mediaKey);
  if (!media.photo) return <>{children}</>;
  return <figure className={className}>
    <img src={media.src} alt={media.alt} loading="lazy" decoding="async" className="h-auto w-full rounded-xl object-cover" />
    <figcaption className="mt-1 text-[10px] text-subtle">{media.credit} · {media.license}</figcaption>
  </figure>;
}

export type FigureSite = { label: string; cx: number; cy: number; rx: number; ry: number; order?: number; on?: boolean };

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
        <stop offset="0" stopColor="#5d6a80" /><stop offset=".32" stopColor="#aeb8c8" /><stop offset=".5" stopColor="#c9d1dd" />
        <stop offset=".68" stopColor="#aeb8c8" /><stop offset="1" stopColor="#5d6a80" />
      </linearGradient>
      <linearGradient id={`${id}-arm`} x1="0" x2="1">
        <stop offset="0" stopColor="#56627a" /><stop offset=".5" stopColor="#b8c1cf" /><stop offset="1" stopColor="#56627a" />
      </linearGradient>
      <radialGradient id={`${id}-light`} cx=".42" cy=".28" r=".55"><stop offset="0" stopColor="#ffffff" stopOpacity=".35" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}-head`} cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#d3dae4" /><stop offset="1" stopColor="#5d6a80" /></radialGradient>
      <radialGradient id={`${id}-floor`} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#000" stopOpacity=".45" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
    </defs>
    <ellipse cx="100" cy="236" rx="46" ry="5" fill={`url(#${id}-floor)`} />
    {arms.map((d) => <path key={d.slice(0, 12)} d={d} fill={`url(#${id}-arm)`} stroke="#3e4a5f" strokeWidth=".6" />)}
    <path d={torso} fill={`url(#${id}-skin)`} stroke="#3e4a5f" strokeWidth=".6" />
    <path d={torso} fill={`url(#${id}-light)`} />
    <path d="M93 36q7 4 14 0v8q-7 4-14 0Z" fill="#7e8aa0" />
    <ellipse cx="100" cy="22" rx="12.5" ry="15.5" fill={`url(#${id}-head)`} stroke="#3e4a5f" strokeWidth=".6" />
    <g fill="none" stroke="#3a4558" strokeWidth=".7" strokeLinecap="round" opacity=".55">
      {AnatomyModel.contours(view, shape).map((d) => <path key={d} d={d} />)}
    </g>
    {abs > 0 ? <g fill="none" stroke="#3a4558" strokeWidth=".6" opacity={abs}>
      <path d="M90 95q10 2 20 0M91 105q9 2 18 0" />
    </g> : null}
    {view === 'frente' ? <ellipse cx="100" cy="112" rx="1.4" ry="2" fill="#3a4558" opacity=".7" /> : null}
    {sites.map((site) => <g key={site.label}>
      <ellipse cx={site.cx} cy={site.cy} rx={site.rx} ry={site.ry} fill="#4265f9" fillOpacity={site.on ? 0.75 : 0.28} stroke="#38bdf8" strokeWidth={site.on ? 2.5 : 1} strokeDasharray={site.on ? undefined : '3 2'} />
      {site.order ? <text x={site.cx} y={site.cy + 4} fill="#f8fafc" fontSize="11" fontWeight="700" textAnchor="middle" stroke="#0b1424" strokeWidth=".6" paintOrder="stroke">{site.order}</text> : null}
    </g>)}
  </svg>;
}

const LAYERS = [
  { name: 'Epiderme', y: 34, h: 5, fill: '#e3bfa2' },
  { name: 'Derme', y: 39, h: 15, fill: '#d6917f' },
  { name: 'Tecido subcutâneo', y: 54, h: 44, fill: '#efd38c' },
  { name: 'Músculo', y: 98, h: 42, fill: '#a9454a' },
] as const;

/** Skin cross-section with the needle at each stated angle; deeper angles reach further. */
export function SkinSection({ angles }: { angles: number[] }) {
  const id = gid(useId());
  const colors = ['#4265f9', '#38bdf8'];
  return <figure className="rounded-xl border border-border bg-background/40 p-3">
    <svg viewBox="0 0 260 140" className="h-auto w-full" role="img" aria-label={`Corte da pele com a agulha a ${angles.map((angle) => `${angle}°`).join(' e ')}: epiderme, derme, tecido subcutâneo e músculo`}>
      <defs>
        <pattern id={`${id}-fat`} width="14" height="12" patternUnits="userSpaceOnUse"><circle cx="7" cy="6" r="5.4" fill="#f6e2a8" stroke="#d9b866" strokeWidth=".6" /></pattern>
        <pattern id={`${id}-muscle`} width="6" height="8" patternUnits="userSpaceOnUse"><path d="M0 4h6" stroke="#8a3439" strokeWidth="1" /></pattern>
      </defs>
      {LAYERS.map((layer) => <rect key={layer.name} x="0" y={layer.y} width="260" height={layer.h} fill={layer.fill} />)}
      <rect x="0" y="54" width="260" height="44" fill={`url(#${id}-fat)`} opacity=".9" />
      <rect x="0" y="98" width="260" height="42" fill={`url(#${id}-muscle)`} opacity=".7" />
      <path d="M0 34q20-2 40 0t40 0 40 0 40 0 40 0 40 0 20 0" fill="none" stroke="#b68c6e" strokeWidth="1" />
      {LAYERS.map((layer) => <text key={layer.name} x="6" y={layer.y + Math.min(layer.h, 14) - 3} fontSize="8" fill="#1f2937" opacity=".85">{layer.h > 6 ? layer.name : ''}</text>)}
      <text x="6" y="31" fontSize="8" fill="#94a3b8">Epiderme</text>
      {angles.map((angle, index) => {
        const entry: [number, number] = [150 + index * 40, 34];
        const { tip, tail } = AnatomyModel.needle(angle, entry, angle >= 75 ? 46 : 30, 34);
        const color = colors[index % colors.length];
        return <g key={angle}>
          <path d={`M${tail[0]} ${tail[1]}L${tip[0]} ${tip[1]}`} stroke="#d5dde8" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx={tail[0]} cy={tail[1]} r="3.5" fill={color} />
          <circle cx={tip[0]} cy={tip[1]} r="3" fill="none" stroke={color} strokeWidth="1.2" />
          <text x={tail[0] + 6} y={Math.max(10, tail[1] + 3)} fontSize="10" fontWeight="700" fill={color}>{angle}°</text>
        </g>;
      })}
    </svg>
    <figcaption className="mt-1 text-center text-[11px] text-muted">Ângulo citado no texto · ilustração da profundidade</figcaption>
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
