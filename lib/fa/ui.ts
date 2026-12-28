// Shared class strings for the Future Accelerator and the Business Idea Validator.
// Every value here is copied from the existing HumanFirst components
// (app/experience/page.tsx, components/header.tsx, components/hero-section.tsx)
// so the new screens look native. See docs/FUTURE_ACCELERATOR.md §1.

export const GOLD = '#D4A017'

export const ui = {
  page: 'fa-theme bg-fa-page text-fa-ink min-h-screen',
  container: 'max-w-6xl mx-auto px-4 md:px-6',
  eyebrow: 'text-sm font-medium tracking-[0.2em] text-fa-primary',
  eyebrowSm: 'text-xs tracking-[0.18em] text-fa-primary',
  h1: 'text-5xl sm:text-6xl md:text-7xl font-black leading-[0.95]',
  h2: 'text-3xl md:text-4xl font-black',
  h3: 'text-xl md:text-2xl font-black',
  body: 'text-fa-body leading-relaxed',
  muted: 'text-fa-muted',
  card: 'rounded-lg border border-fa-tint2 bg-fa-surface',
  btn: 'inline-flex items-center justify-center rounded bg-linear-to-r from-fa-ink to-fa-primary px-6 py-3 text-sm font-medium text-white transition-all duration-300 hover:scale-105 hover:opacity-90 disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed',
  btnSm: 'inline-flex items-center justify-center rounded bg-linear-to-r from-fa-ink to-fa-primary px-4 py-2 text-xs md:text-sm font-medium text-white transition-all duration-300 hover:scale-105 hover:opacity-90 disabled:opacity-50 disabled:hover:scale-100',
  btnOutline: 'inline-flex items-center justify-center rounded border-2 border-fa-primary px-6 py-3 text-sm font-bold text-fa-primary transition-all duration-300 hover:bg-fa-primary hover:text-white hover:scale-105 disabled:opacity-50 disabled:hover:scale-100',
  btnOutlineSm: 'inline-flex items-center justify-center rounded border-2 border-fa-primary px-4 py-2 text-xs md:text-sm font-bold text-fa-primary transition-all duration-300 hover:bg-fa-primary hover:text-white disabled:opacity-50',
  btnGhost: 'inline-flex items-center justify-center rounded border border-fa-line px-4 py-2 text-xs md:text-sm font-medium text-fa-body transition-all duration-300 hover:border-fa-primary hover:text-fa-primary disabled:opacity-50',
  input: 'w-full rounded border border-fa-line bg-fa-surface px-4 py-3 text-sm text-fa-ink placeholder:text-fa-faint focus:border-fa-primary focus:outline-none',
  label: 'block text-xs tracking-[0.18em] text-fa-muted mb-2',
  link: 'text-fa-primary hover:opacity-80',
}

export function riskClass(risk: string) {
  if (risk === 'Low') return 'bg-fa-primary text-white'
  if (risk === 'High') return 'border border-fa-danger text-fa-danger'
  return 'bg-fa-tint2 text-fa-ink'
}

export function recClass(rec: string) {
  if (rec === 'GO') return 'bg-fa-primary text-white'
  if (rec === 'NO-GO') return 'border-2 border-fa-danger text-fa-danger'
  return 'border-2 border-fa-primary text-fa-primary'
}
