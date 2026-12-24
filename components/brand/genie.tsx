import css from "./genie.module.css";

/**
 * Genie: the steam that rises from a glass of cutting chai. `busy` makes the steam sway.
 * The steam takes the text colour, and its face is cut out, so the mark works on any background.
 */
export function GenieMark({ size = 40, busy = false }: { size?: number; busy?: boolean }) {
  const steam = `${css.steam} ${busy ? css.busy : ""}`;
  // Below 32px a face turns into dirt, so the small mark keeps only the head, the curl and the glass.
  if (size < 32) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <g className={steam}>
          <circle cx="13" cy="4.2" r="4" fill="currentColor" />
          <path d="M11 15.5C3 12.5 18 12.5 13 8.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
        </g>
        <path d="M4.5 14h15l-1.8 9H6.3Z" fill="#c47a35" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <path d="M32 86h56l-5 29H37Z" fill="#c47a35" />
      <path d="M31.5 82h57l-1 7H32.5Z" fill="#e2a663" />
      <g className={steam}>
        {/* Shoulders, the folded arms cut out of them, and the tail that comes out of the tea. */}
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M54 89C34 85 29 75 44 69 53 65 29 62 28 50 27 40 44 37 60 37s33 3 32 13C91 64 80 67 71 71 60 76 62 82 68 89Z
             M38 57C48 47 72 47 82 57l-2.5 3.5C70 52 50 52 40.5 60.5Z"
        />
        {/* Head, with the eyes and the smile cut out. */}
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M60 9a13 13 0 1 1 0 26 13 13 0 0 1 0-26Z
             M53 20a2 2.5 0 1 0 4 0 2 2.5 0 1 0-4 0Z
             M63 20a2 2.5 0 1 0 4 0 2 2.5 0 1 0-4 0Z
             M53 26c3 5.5 11 5.5 14 0-4 2-10 2-14 0Z"
        />
        <path d="M58 10C54 3 62 0 67 3c3 2 6 1 7-1" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      </g>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M28 75h64l-7 42H35Z" strokeWidth="4" />
        <path d="M44 93l2 16M60 93v16M76 93l-2 16" strokeWidth="3" />
      </g>
    </svg>
  );
}

/** The name as a sign painter would letter it: a hard shade to the lower right and one brush stroke below. */
export function Wordmark() {
  return (
    <span className={css.wordmark}>
      Twiggy Genie
      <svg viewBox="0 0 160 8" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 5C40 1 110 1 158 3 112 4 60 5 30 7.5 60 4 20 5 2 5Z" fill="currentColor" />
      </svg>
    </span>
  );
}
