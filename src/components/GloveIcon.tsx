// The app's red boxing glove icon (used in place of the 🥊 emoji).
export function GloveIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      <path d="M8 15c-1.6-.9-2.6-2.6-2.6-4.6V8a5 5 0 0 1 5-5h3.2a4.8 4.8 0 0 1 4.8 4.8v3.4A4.8 4.8 0 0 1 16 15z" fill="#ef3b4f" />
      <path d="M5.4 9.3c2-.4 4.2.3 4.8 2 .5 1.3-.3 2.6-1.8 3" fill="none" stroke="#b8213a" strokeWidth="1.5" />
      <path d="M11 5.2c1.2-.5 2.8-.5 4 .3" fill="none" stroke="#ff8a97" strokeWidth="1.2" opacity=".9" />
      <rect x="7.6" y="15" width="8.8" height="6" rx="1.8" fill="#f4f0fa" />
      <path d="M7.6 17.8h8.8" stroke="#ef3b4f" strokeWidth="1.4" />
    </svg>
  );
}
