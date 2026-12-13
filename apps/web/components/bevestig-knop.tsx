"use client";

/** Submitknop die eerst om bevestiging vraagt (voor verwijderen e.d.). */
export function BevestigKnop({ vraag, children, className = "knop-gevaar" }: { vraag: string; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(vraag)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
