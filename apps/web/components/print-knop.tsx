"use client";
export function PrintKnop({ label = "Afdrukken" }: { label?: string }) {
  return <button type="button" className="knop-primair" onClick={() => window.print()}>{label}</button>;
}
