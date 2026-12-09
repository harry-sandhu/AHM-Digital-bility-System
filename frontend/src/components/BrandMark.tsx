import React from "react";

type BrandMarkProps = {
  compact?: boolean;
  dark?: boolean;
};

const BrandMark: React.FC<BrandMarkProps> = ({ compact = false, dark = false }) => {
  return (
    <div className={`flex items-center ${compact ? "gap-3" : "gap-4"}`}>
      <img
        src="/logo.png"
        alt="Apnibilty"
        className={`flex-none rounded-xl object-contain shadow-sm ${compact ? "h-11 w-11" : "h-16 w-16"}`}
      />
      <div>
        <p className={`font-display font-semibold tracking-wide ${compact ? "text-base" : "text-2xl"} ${dark ? "text-brand-900" : "text-white"}`}>
          Apnibilty
        </p>
        <p className={`${compact ? "text-xs" : "text-sm"} ${dark ? "text-slate-500" : "text-white/80"}`}>
          AHM Transport Service
        </p>
      </div>
    </div>
  );
};

export default BrandMark;
