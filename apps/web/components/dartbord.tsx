/** Dartbord als SVG (getekend, geen afbeelding): 20 vakken met dubbel- en trebleringen, bull en cijferring. */
const VOLGORDE = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

// verhoudingen van een echt bord (dubbelring buitenkant = 100)
const R = { dubbelBuiten: 100, dubbelBinnen: 95.3, trebleBuiten: 62.9, trebleBinnen: 58.2, bullBuiten: 9.4, bull: 3.7, cijfers: 112, rand: 124 };
const KLEUR = { zwart: "#151515", creme: "#efe3c2", rood: "#d12a2f", groen: "#138a4b", draad: "#b9b9b9", rand: "#0b0b0b" };

function punt(r: number, hoek: number): [number, number] {
  const a = (hoek * Math.PI) / 180;
  return [+(r * Math.cos(a)).toFixed(3), +(r * Math.sin(a)).toFixed(3)];
}

/** Ringsegment van binnenstraal r1 tot buitenstraal r2, tussen twee hoeken (graden, 0 = rechts, met de klok mee). */
function segment(r1: number, r2: number, van: number, tot: number): string {
  const [x1, y1] = punt(r2, van), [x2, y2] = punt(r2, tot), [x3, y3] = punt(r1, tot), [x4, y4] = punt(r1, van);
  return `M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z`;
}

export function Dartbord({ className, pijl = false }: { className?: string; pijl?: boolean }) {
  const vakken = VOLGORDE.map((n, i) => {
    const midden = -90 + i * 18, van = midden - 9, tot = midden + 9;
    const even = i % 2 === 0;
    const enkel = even ? KLEUR.zwart : KLEUR.creme, ring = even ? KLEUR.rood : KLEUR.groen;
    const [tx, ty] = punt(R.cijfers, midden);
    return (
      <g key={n}>
        <path d={segment(R.bullBuiten, R.trebleBinnen, van, tot)} fill={enkel} />
        <path d={segment(R.trebleBinnen, R.trebleBuiten, van, tot)} fill={ring} />
        <path d={segment(R.trebleBuiten, R.dubbelBinnen, van, tot)} fill={enkel} />
        <path d={segment(R.dubbelBinnen, R.dubbelBuiten, van, tot)} fill={ring} />
        <text x={tx} y={ty} fill="#fff" fontSize="14" fontWeight="700" textAnchor="middle" dominantBaseline="central"
          fontFamily="Arial, Helvetica, sans-serif">{n}</text>
      </g>
    );
  });
  // draad tussen de vakken
  const draden = VOLGORDE.map((_, i) => {
    const [x1, y1] = punt(R.bullBuiten, -99 + i * 18), [x2, y2] = punt(R.dubbelBuiten, -99 + i * 18);
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={KLEUR.draad} strokeWidth="0.5" />;
  });
  return (
    <svg viewBox="-130 -130 260 260" className={className} aria-hidden role="presentation">
      <circle r={R.rand} fill={KLEUR.rand} />
      <circle r={R.rand - 1.5} fill="none" stroke="#2a2a2a" strokeWidth="1.5" />
      {vakken}
      {draden}
      {[R.dubbelBuiten, R.dubbelBinnen, R.trebleBuiten, R.trebleBinnen].map((r) => (
        <circle key={r} r={r} fill="none" stroke={KLEUR.draad} strokeWidth="0.5" />
      ))}
      <circle r={R.bullBuiten} fill={KLEUR.groen} stroke={KLEUR.draad} strokeWidth="0.5" />
      <circle r={R.bull} fill={KLEUR.rood} stroke={KLEUR.draad} strokeWidth="0.5" />
      {pijl && (
        // pijl in de triple 20
        <g transform="translate(-2 -60) rotate(-62)">
          <path d="M0 0 L-2.2 -9 L2.2 -9 Z" fill="#cfd4da" />
          <rect x="-3.2" y="-38" width="6.4" height="29" rx="2.5" fill="#3a3f46" />
          <rect x="-3.2" y="-34" width="6.4" height="2.2" fill="#9aa3ad" />
          <rect x="-3.2" y="-29" width="6.4" height="2.2" fill="#9aa3ad" />
          <rect x="-3.2" y="-24" width="6.4" height="2.2" fill="#9aa3ad" />
          <rect x="-1.2" y="-58" width="2.4" height="21" fill="#e8e8e8" />
          <path d="M0 -58 L-11 -74 L-11 -64 L0 -50 Z" fill={KLEUR.rood} />
          <path d="M0 -58 L11 -74 L11 -64 L0 -50 Z" fill="#a51f24" />
        </g>
      )}
    </svg>
  );
}
