/** The things on the cloth, seen from above and lit from the top left. They are decoration, so screen readers skip them. */

/** A steel plate with a rolled rim: circles laid over each other, each nudged towards or away from the light. */
export function SteelPlate() {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="100" fill="var(--steel-dark)" />
      <circle cx="99" cy="98.7" r="98.4" fill="#fff" />
      <circle cx="100.8" cy="101" r="97" fill="var(--steel)" />
      <circle cx="100" cy="100" r="91.5" fill="var(--steel-dark)" />
      <circle cx="100.7" cy="101" r="90.4" fill="#e6ebed" />
      <circle cx="100" cy="100" r="77" fill="#a9b4b9" />
      <circle cx="100.8" cy="101.2" r="75.8" fill="var(--steel-light)" />
      <circle cx="100" cy="100" r="74" fill="#dbe1e4" />
      <path d="M100 100 38 60A74 74 0 0 1 66 34Z" fill="#fff" opacity=".6" />
      <path d="M100 100 162 140A74 74 0 0 1 134 166Z" fill="#fff" opacity=".6" />
      <path d="M22 72A83.5 83.5 0 0 1 72 21.5" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M179 126A83.5 83.5 0 0 1 128 179" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** The deep dish in the middle that everyone eats from. */
export function ServingDish() {
  return (
    <svg viewBox="0 0 240 150" preserveAspectRatio="none" aria-hidden="true">
      <rect width="240" height="150" rx="75" fill="var(--steel-dark)" />
      <rect x="1" y=".6" width="236.6" height="147" rx="73.5" fill="#fff" />
      <rect x="3.4" y="3.6" width="234.6" height="144.6" rx="72.3" fill="var(--steel)" />
      <rect x="9" y="9" width="222" height="132" rx="66" fill="var(--steel-dark)" />
      <rect x="11.6" y="12" width="219" height="128.6" rx="64.3" fill="#c3ccd0" />
      <rect x="17" y="18" width="211" height="120" rx="60" fill="#dbe1e4" />
      <path d="M40 116A56 56 0 0 1 34 48" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Half a glass of strong tea, the way Irani cafes pour it. The glass has flutes down its side. */
export function CuttingChai() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill="#93a5a8" />
      <circle cx="49.4" cy="49.2" r="48.6" fill="#f3f8f8" />
      <circle cx="50" cy="50" r="42" fill="none" stroke="#a9babc" strokeWidth="6" strokeDasharray="3 8" />
      <circle cx="50" cy="50" r="38" fill="#7b3d17" />
      <circle cx="51" cy="51.4" r="36" fill="#b5682f" />
      <path d="M20 58A31 31 0 0 0 74 71A34 34 0 0 1 20 58Z" fill="#d79a5c" />
      <circle cx="37" cy="38" r="3.4" fill="#d79a5c" />
      <circle cx="44" cy="32" r="2.2" fill="#d79a5c" />
      <path d="M9 40A43 43 0 0 1 38 9" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** A bentwood chair with a cane seat, pushed in so the cloth hides its front half. */
export function Chair() {
  return (
    <svg viewBox="0 0 104 64" aria-hidden="true">
      <circle cx="52" cy="54" r="36" fill="#4a2412" />
      <circle cx="51.4" cy="53" r="34" fill="#7d4322" />
      <circle cx="52" cy="54" r="27" fill="#c79452" />
      <path
        d="M25 47H79M25 55H79M27 63H77M36 32V64M44 28V64M52 27V64M60 28V64M68 32V64"
        stroke="#8d5a2a"
        strokeWidth="1.6"
      />
      <path d="M10 42C14 0 90 0 94 42" stroke="#4a2412" strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M10 41C14 -1 90 -1 94 41" stroke="#8f5028" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
