/** Genie: the steam that rises from a glass of cutting chai. `busy` makes it swirl. */
export function GenieMark({ size = 40, busy = false }: { size?: number; busy?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" data-busy={busy}>
      <path d="M12 20h16l-2 17H14Z" fill="#c98a4b" stroke="#fff" strokeWidth="1.5" />
      <path d="M20 18c-6-5 5-7 0-15" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return <span style={{ font: "400 28px/1 var(--sign)" }}>Twiggy Genie</span>;
}
