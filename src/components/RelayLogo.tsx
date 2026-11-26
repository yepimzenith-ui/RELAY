import React from 'react';

export function RelayLogo({
  size = 32,
  showWordmark = false,
  className = '',
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="relayGradBg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="10" fill="url(#relayGradBg)" fillOpacity="0.16" />
        <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="9.25" stroke="#3B82F6" strokeOpacity="0.45" strokeWidth="1.5" />
        <path
          d="M11 23.5C8.9 20.3 8.9 15.7 11 12.5"
          stroke="#60A5FA"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M25 12.5C27.1 15.7 27.1 20.3 25 23.5"
          stroke="#38BDF8"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M14.2 20.8C13 19.1 13 16.9 14.2 15.2"
          stroke="#93C5FD"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M21.8 15.2C23 16.9 23 19.1 21.8 20.8"
          stroke="#7DD3FC"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="18" cy="18" r="2.75" fill="#F8FAFC" />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
          RELAY
        </span>
      )}
    </span>
  );
}
