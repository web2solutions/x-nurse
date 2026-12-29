/**
 * A name in a drawing, as long as the space allows. The rest stays in the text without a size, so the name that a
 * screen reader says is whole (040/NFR-002). `more` is what only it says.
 */
export default function Cut({ name, most, more = '' }: { name: string; most: number; more?: string }) {
  const short = name.length > most;
  const at = Math.max(1, Math.floor(most) - 1);
  return (
    <>
      {short ? name.slice(0, at) : name}
      {short ? <tspan aria-hidden="true">…</tspan> : null}
      {short || more ? <tspan fontSize={0}>{short ? name.slice(at) : ''}{more}</tspan> : null}
    </>
  );
}
