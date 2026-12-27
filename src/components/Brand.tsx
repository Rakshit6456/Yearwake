/** Yearwake wordmark: a point and the trail it leaves. */
export default function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium tracking-[-0.01em] ${className}`}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 32 32" fill="none">
        <path d="M5 25C5 14 23 20 25 8" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" opacity=".55" />
        <circle cx="25" cy="8" r="5" fill="#338ced" />
      </svg>
      Yearwake
    </span>
  );
}
