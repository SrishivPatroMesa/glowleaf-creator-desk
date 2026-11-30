export function Leaf({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M6 26C6 14 13 6 27 5c0 14-8 21-19 21" fill="#E8A33D" />
      <path d="M6 26c5-6 9-10 15-14" stroke="#0F2A24" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}
