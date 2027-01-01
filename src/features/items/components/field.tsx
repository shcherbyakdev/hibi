/** A labelled row of the details sheet. */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-subtle w-16 shrink-0 pt-2 font-mono text-[11px] uppercase tracking-[0.06em]">{label}</span>
      {children}
    </div>
  );
}
