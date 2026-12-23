/** A drawing of a dish seen from above, on a transparent square. `name` is any dish name from the menu. */
export function FoodArt({ name, size = 96 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name}>
      <circle cx="60" cy="60" r="42" fill="#d99a3d" />
    </svg>
  );
}
