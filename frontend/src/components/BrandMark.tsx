import React from "react";

type BrandMarkProps = {
  compact?: boolean;
  dark?: boolean;
};

const BrandMarkIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 120 144" fill="none" className={className} aria-hidden="true">
    <path
      d="M22 10H78L104 36V122C104 128.627 98.6274 134 92 134H22C15.3726 134 10 128.627 10 122V22C10 15.3726 15.3726 10 22 10Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinejoin="round"
    />
    <path d="M78 10V30C78 33.3137 80.6863 36 84 36H104" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" />
    <path d="M78 10L104 36H84C80.6863 36 78 33.3137 78 30V10Z" fill="#f5720f" />

    <rect x="24" y="30" width="26" height="4" rx="2" fill="currentColor" />
    <rect x="24" y="40" width="18" height="4" rx="2" fill="currentColor" />

    <g transform="rotate(-10 62 88)">
      <rect x="38" y="76" width="26" height="16" rx="2.5" fill="currentColor" />
      <path d="M64 80H73.5L78 86.5V92H64V80Z" fill="currentColor" />
      <rect x="38" y="93" width="41" height="3" rx="1.5" fill="currentColor" />
      <circle cx="47" cy="96" r="4.5" fill="currentColor" />
      <circle cx="71" cy="96" r="4.5" fill="currentColor" />
    </g>

    <path d="M10 134V120C34 104 62 92 94 86V102C66 109 38 119 16 134H10Z" fill="currentColor" opacity="0.85" />
    <path d="M34 128C46 116 64 107 90 99" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" opacity="0.45" />
  </svg>
);

const BrandMark: React.FC<BrandMarkProps> = ({ compact = false, dark = false }) => {
  return (
    <div
      className={`flex items-center ${compact ? "gap-3" : "gap-4"} ${dark ? "text-brand-900" : "text-white"}`}
    >
      <BrandMarkIcon className={`flex-none ${compact ? "h-9 w-9" : "h-12 w-12"}`} />
      <div>
        <p className={`font-display font-semibold tracking-wide ${compact ? "text-base" : "text-2xl"}`}>
          Apnibilty
        </p>
      </div>
    </div>
  );
};

export default BrandMark;
