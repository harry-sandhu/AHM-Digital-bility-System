import React from "react";

type BrandLogoProps = {
  size?: number;
  className?: string;
};

/** Truck-on-the-road mark - the same silhouette style used for the moving
 * traffic on the public landing page, scaled up into a badge. */
const BrandLogo: React.FC<BrandLogoProps> = ({ size = 44, className = "" }) => (
  <svg
    viewBox="0 0 64 64"
    width={size}
    height={size}
    className={className}
    role="img"
    aria-label="Apnibilty"
  >
    <rect width="64" height="64" rx="16" fill="#101f2e" />
    <rect x="10" y="44" width="44" height="3" rx="1.5" fill="#f5720f" />
    <g fill="#fdfbf5">
      <rect x="10" y="26" width="29" height="15" rx="2" />
      <rect x="39" y="30" width="15" height="11" rx="2" />
      <rect x="45" y="22" width="8" height="9" rx="1.5" />
    </g>
    <rect x="47" y="24" width="4" height="5" rx="1" fill="#101f2e" />
    <circle cx="19" cy="42" r="4.2" fill="#101f2e" />
    <circle cx="19" cy="42" r="1.6" fill="#fdfbf5" />
    <circle cx="34" cy="42" r="4.2" fill="#101f2e" />
    <circle cx="34" cy="42" r="1.6" fill="#fdfbf5" />
    <circle cx="48" cy="42" r="4.2" fill="#101f2e" />
    <circle cx="48" cy="42" r="1.6" fill="#fdfbf5" />
    <rect x="53" y="33" width="3" height="3" rx="1" fill="#f5720f" />
  </svg>
);

export default BrandLogo;
