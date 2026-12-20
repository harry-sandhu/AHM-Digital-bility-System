import React from "react";
import "./LoadingScreen.css";

type LoadingScreenProps = {
  label?: string;
};

const LoadingScreen: React.FC<LoadingScreenProps> = ({ label = "Loading Apnibilty..." }) => {
  return (
    <div className="loader-screen" role="status" aria-live="polite">
      <svg viewBox="0 0 160 190" className="loader-svg" aria-hidden="true">
        <g className="loader-page">
          <path
            d="M30 18H112L138 44V158C138 166.284 131.284 173 123 173H30C21.7157 173 15 166.284 15 158V33C15 24.7157 21.7157 18 30 18Z"
            fill="#fdfbf5"
            stroke="#204768"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <path d="M112 18V42C112 46.4183 115.582 50 120 50H138L112 18Z" fill="#f5720f" stroke="#204768" strokeWidth="6" strokeLinejoin="round" />
          <rect x="33" y="40" width="36" height="5.5" rx="2.75" fill="#204768" />
          <rect x="33" y="52" width="26" height="5.5" rx="2.75" fill="#204768" />
          <rect x="33" y="70" width="80" height="5.5" rx="2.75" fill="#204768" />
          <rect x="33" y="82" width="80" height="5.5" rx="2.75" fill="#204768" />
          <rect x="33" y="94" width="40" height="5.5" rx="2.75" fill="#204768" />
        </g>
        <g className="loader-road">
          <path d="M15 173C40 144 82 122 130 112V173H15Z" fill="#204768" />
          <path d="M44 173C58 154 80 139 118 126" stroke="#fdfbf5" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="9 9" />
        </g>
        <g className="loader-truck">
          <g transform="translate(62,96) rotate(-14) scale(1.25)">
            <rect x="0" y="0" width="34" height="21" rx="3" fill="#204768" />
            <path d="M34 4H46L53 13V21H34V4Z" fill="#204768" />
            <path d="M37 7H45L50 13H37V7Z" fill="#fdfbf5" />
            <rect x="0" y="22" width="53" height="4" rx="2" fill="#204768" />
            <circle cx="11" cy="27" r="5.5" fill="#204768" stroke="#fdfbf5" strokeWidth="2.5" />
            <circle cx="42" cy="27" r="5.5" fill="#204768" stroke="#fdfbf5" strokeWidth="2.5" />
          </g>
        </g>
      </svg>
      <p className="loader-label">{label}</p>
    </div>
  );
};

export default LoadingScreen;
