'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useState } from 'react'

const navigationItems = [
  { label: 'HOME', href: '/' },
  { label: 'EXPERIENCE', href: '/experience' },
  { label: 'START WITH YOU', href: '/start-with-you' },
  { label: 'THE GARAGE', href: '/the-garage' },
]

/** `light` is the Future Accelerator's version: white, rounded and floating. */
export function Header({ light = false }: { light?: boolean } = {}) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <header className={light ? 'sticky top-0 z-50 px-2 pt-2 print:hidden' : 'sticky top-0 z-50 bg-black border-b border-gray-800 transition-all duration-300'}>
      <div className={`${light ? 'rounded-2xl border border-white/80 bg-white/75 shadow-[0_6px_24px_-12px_rgba(59,98,196,0.35)] backdrop-blur-md' : ''} w-full pl-3 pr-4 md:pl-5 md:pr-6 ${light ? 'py-1.5 lg:py-3' : 'py-3 md:py-4'} transition-all duration-300`}>
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link href="/" className="relative h-6 md:h-5 lg:h-7 w-auto shrink-0" aria-label="HumanFirst Leadership Institute, America home">
            <Image
              src={light ? '/brand/humanfirst-logo-black.png' : '/brand/humanfirst-logo-white.png'}
              alt="HUMANFIRST Leadership Institute, America logo"
              height={light ? 227 : 299}
              width={light ? 1138 : 1663}
              className="object-contain h-6 md:h-5 lg:h-7 w-auto"
              priority
            />
          </Link>

          {/* Navigation */}
          <nav className="hidden md:flex items-center gap-4 lg:gap-7">
            {navigationItems.map((item) => (
              <Link key={item.href} href={item.href} className={`whitespace-nowrap text-[11px] lg:text-[13px] font-medium transition-colors duration-300 ${light ? 'text-fa-ink hover:text-fa-primary' : 'text-gray-300 hover:text-yellow-400'}`}>
                {item.label}
              </Link>
            ))}
          </nav>

          {/* CTA Buttons */}
          <div className="hidden md:flex shrink-0 items-center gap-2 lg:gap-3">
            <a href="https://enterthewarroom.humanfirstbykk.com/" className="whitespace-nowrap px-3 lg:px-5 py-2 text-black text-[11px] lg:text-[13px] font-medium rounded transition-all duration-300 hover:shadow-lg hover:scale-105 hover:opacity-90" style={{ backgroundColor: light ? '#F9CC3B' : '#D4A017' }}>
              ENTER WAR ROOM
            </a>
            <a href="https://calendly.com/kk-humanfirst/30min" target="_blank" rel="noopener noreferrer" className="whitespace-nowrap px-3 lg:px-5 py-2 text-black text-[11px] lg:text-[13px] font-medium rounded transition-all duration-300 hover:shadow-lg hover:scale-105 hover:opacity-90" style={{ backgroundColor: light ? '#F9CC3B' : '#D4A017' }}>
              BOOK A CALL
            </a>
          </div>

          {/* Mobile Menu Button */}
          <button 
            className={`md:hidden p-2 ${light ? 'text-fa-ink' : 'text-white'}`}
            aria-label={isOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setIsOpen(!isOpen)}
            suppressHydrationWarning={true}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        {/* Mobile Menu */}
        {isOpen && (
          <nav className="md:hidden mt-4 flex flex-col gap-4 pb-4 animate-fadeIn">
            {navigationItems.map((item) => (
              <Link key={item.href} href={item.href} className={`text-sm font-medium transition-colors duration-300 ${light ? 'text-fa-ink hover:text-fa-primary' : 'text-gray-300 hover:text-yellow-400'}`}>
                {item.label}
              </Link>
            ))}
            <a href="https://enterthewarroom.humanfirstbykk.com/" className="px-6 py-2 text-black text-sm font-medium rounded w-fit transition-all duration-300 hover:scale-105 hover:opacity-90" style={{ backgroundColor: light ? '#F9CC3B' : '#D4A017' }}>
              ENTER WAR ROOM
            </a>
            <a href="https://calendly.com/kk-humanfirst/30min" target="_blank" rel="noopener noreferrer" className="px-6 py-2 text-black text-sm font-medium rounded w-fit transition-all duration-300 hover:scale-105 hover:opacity-90" style={{ backgroundColor: light ? '#F9CC3B' : '#D4A017' }}>
              BOOK A CALL
            </a>
          </nav>
        )}
        <style jsx>{`
          @keyframes fadeIn {
            from {
              opacity: 0;
              transform: translateY(-10px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
          .animate-fadeIn {
            animation: fadeIn 0.3s ease-out;
          }
        `}</style>
      </div>
    </header>
  )
}
