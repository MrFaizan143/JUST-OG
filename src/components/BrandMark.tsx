import React from 'react';

interface BrandMarkProps {
  logoUrl?: string | null;
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ logoUrl, size = 24 }) => {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  if (logoUrl && failedUrl !== logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="Lounge mark"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(logoUrl)}
        className="rounded-md object-cover shrink-0 border border-hairline"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-ink"
    >
      <rect x="1.5" y="1.5" width="25" height="25" rx="6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9.5 9.5L18.5 18.5M18.5 9.5L9.5 18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="14" cy="14" r="2.1" fill="currentColor" />
    </svg>
  );
};
