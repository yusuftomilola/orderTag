export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <path d="M3 6a3 3 0 0 1 3-3h7.2a3 3 0 0 1 2.1.9l5 5.1a4.2 4.2 0 0 1 0 6l-5 5.1a3 3 0 0 1-2.1.9H6a3 3 0 0 1-3-3Z" fill="currentColor" />
        <path d="M7 9.5h6M7 14.5h3.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="16" cy="12" r="1.6" fill="#fff" />
      </svg>
      OrderTag
    </span>
  );
}
