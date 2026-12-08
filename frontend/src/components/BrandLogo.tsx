import React from "react";

type BrandLogoProps = {
  size?: number;
  className?: string;
};

/** A chevron mark - two converging routes meeting at a point, like a
 * road sign arrow, crossed by a dashed lane line. Doubles as the "A"
 * in Apnibilty. */
const BrandLogo: React.FC<BrandLogoProps> = ({ size = 44, className = "" }) => (
  <svg
    viewBox="0 0 64 64"
    width={size}
    height={size}
    className={className}
    role="img"
    aria-label="Apnibilty"
  >
    <rect width="64" height="64" rx="14" fill="#101f2e" />
    <line x1="32" y1="13" x2="16" y2="51" stroke="#fdfbf5" strokeWidth="7" strokeLinecap="round" />
    <line x1="32" y1="13" x2="48" y2="51" stroke="#fdfbf5" strokeWidth="7" strokeLinecap="round" />
    <line x1="22.5" y1="36" x2="41.5" y2="36" stroke="#f5720f" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 7" />
  </svg>
);

export default BrandLogo;
