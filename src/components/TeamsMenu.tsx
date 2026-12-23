"use client";

import { usePathname } from "next/navigation";
import { useRef } from "react";

/** Au-delà de quelques équipes, le menu n'en garde que les premières : les autres s'ouvrent d'ici. */
export function TeamsMenu({ count, shown, children }: { count: number; /** Celles déjà dans le menu. */ shown: string[]; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const id = usePathname().match(/^\/equipe\/([^/]+)/)?.[1];
  return (
    <>
      <button type="button" className="teams-more" popoverTarget="mes-equipes" data-active={id && !shown.includes(id) ? "" : undefined} aria-label={`Mes ${count} équipes`} title="Toutes mes équipes">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M4.5 5.5h6v6h-6zM13.5 5.5h6v6h-6zM4.5 14.5h6v4h-6zM13.5 14.5h6v4h-6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        <span className="teams-more-rest">+{count - shown.length}</span>
      </button>
      <div
        ref={panel}
        id="mes-equipes"
        popover="auto"
        className="teams-panel"
        onClick={(e) => (e.target as HTMLElement).closest("a") && panel.current?.hidePopover()}
      >
        {children}
      </div>
    </>
  );
}
