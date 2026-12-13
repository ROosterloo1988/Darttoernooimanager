/** Toont ?fout= en ?ok= uit de URL (server actions sturen meldingen via een redirect). */
export function Meldingen({ fout, ok }: { fout?: string | string[]; ok?: string | string[] }) {
  const f = Array.isArray(fout) ? fout[0] : fout;
  const o = Array.isArray(ok) ? ok[0] : ok;
  if (!f && !o) return null;
  return (
    <div className="mb-4 space-y-2" role="status">
      {f && <p className="melding-fout">{f}</p>}
      {o && <p className="melding-ok">{o}</p>}
    </div>
  );
}
