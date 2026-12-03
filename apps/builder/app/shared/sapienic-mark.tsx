/**
 * Sapienic Studio's mark (this fork's own; the Webstudio logo stays Webstudio's).
 * A rounded square with an "S", drawn in currentColor so it follows the theme.
 */
export const SapienicStudioMark = ({
  size = 48,
}: {
  size?: number | string;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 48 48"
    role="img"
    aria-label="Sapienic Studio"
  >
    <rect x="2" y="2" width="44" height="44" rx="12" fill="currentColor" />
    <text
      x="24"
      y="33"
      textAnchor="middle"
      fontFamily="system-ui, -apple-system, Segoe UI, sans-serif"
      fontSize="26"
      fontWeight="700"
      fill="var(--background-primary, #fff)"
    >
      S
    </text>
  </svg>
);
