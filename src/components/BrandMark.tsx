export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="novaMarkGrad" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#DDD6FE" />
          <stop offset="0.48" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <path
        d="M32 4L39.8 24.2L60 32L39.8 39.8L32 60L24.2 39.8L4 32L24.2 24.2L32 4Z"
        fill="url(#novaMarkGrad)"
      />
      <path
        d="M32 4V32H60L39.8 24.2L32 4Z"
        fill="#FFFFFF"
        fillOpacity="0.18"
      />
    </svg>
  );
}
