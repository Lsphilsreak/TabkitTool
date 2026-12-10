export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="dt-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#dt-logo)" />
      <path d="M12 8c-2.5 0-2.5 2-2.5 4v1.5c0 1.4-.9 2.3-2.2 2.5 1.3.2 2.2 1.1 2.2 2.5V20c0 2 0 4 2.5 4M20 8c2.5 0 2.5 2 2.5 4v1.5c0 1.4.9 2.3 2.2 2.5-1.3.2-2.2 1.1-2.2 2.5V20c0 2 0 4-2.5 4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="1.8" fill="#fde047" />
    </svg>
  );
}
