"use client";
import { useState } from "react";

export function KopieerKnop({ tekst, label = "Kopiëren" }: { tekst: string; label?: string }) {
  const [klaar, setKlaar] = useState(false);
  return (
    <button
      type="button"
      className="knop-klein"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(tekst);
        } catch {
          window.prompt("Kopieer deze link:", tekst);
        }
        setKlaar(true);
        setTimeout(() => setKlaar(false), 2000);
      }}
    >
      {klaar ? "Gekopieerd ✓" : label}
    </button>
  );
}
