import { icons } from 'lucide-react'
export function Icon({ name, size = 15 }: { name: string; size?: number }) {
  const pascal = name.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join('')
  const C = (icons as any)[pascal]
  return C ? <C size={size} strokeWidth={1.8} /> : <span style={{ width: size }} />
}
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="6" fill="#0b1630" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="#3fa9f5" strokeWidth="2.2" />
      <path d="M16 7v18M7 16h18" stroke="#3fa9f5" strokeWidth="1.2" opacity=".6" />
      <circle cx="16" cy="16" r="3" fill="#7fd1ff" />
    </svg>
  )
}
