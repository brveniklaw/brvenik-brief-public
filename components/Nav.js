'use client'
import { useState } from 'react'
import Link from 'next/link'

const NAV_ITEMS = [
  {
    label: "Isabel's Insight",
    slug: 'isabel-insights',
    subs: ['Media Commentary', 'Journalism Trends']
  },
  {
    label: 'Law & Politics',
    slug: 'law-politics',
    subs: ['Constitutional Principles', 'Policy Analysis']
  },
  {
    label: 'Technology',
    slug: 'technology',
    subs: ['Artificial Intelligence', 'Autonomous Infrastructure']
  },
  {
    label: 'Education',
    slug: 'education',
    subs: ['Higher Education', 'Institutional Innovation']
  },
  {
    label: 'Trending',
    slug: 'trending',
    subs: ['Breaking News', 'Viral Analysis']
  },
  {
    label: 'Economic Authorship',
    slug: 'economic-authorship',
    subs: ['Human Sovereignty', 'Post-Scarcity Models']
  },
]

export default function Nav() {
  const [open, setOpen] = useState(null)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
      {/* Top bar */}
      <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
        <Link href="/" className="flex flex-col">
          <span className="font-serif text-2xl font-black text-[#1B2A4A] tracking-tight leading-none">
            The Brvenik <span className="text-[#B91C1C]">Brief</span>
          </span>
          <span className="text-xs text-gray-400 italic mt-0.5">
            Weaving AI and Humanity Into the Future You Author.
          </span>
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="#subscribe"
            className="hidden sm:inline-flex bg-[#1B2A4A] text-white text-sm font-sans font-semibold px-5 py-2 rounded hover:bg-[#243660] transition-colors"
          >
            Subscribe Free
          </Link>
          <button
            className="sm:hidden text-[#1B2A4A]"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mobileOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
            </svg>
          </button>
        </div>
      </div>

      {/* Desktop nav */}
      <nav className="hidden sm:block border-t border-gray-100 bg-[#1B2A4A]">
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-0">
          {NAV_ITEMS.map((item) => (
            <div
              key={item.slug}
              className="relative"
              onMouseEnter={() => setOpen(item.slug)}
              onMouseLeave={() => setOpen(null)}
            >
              <Link
                href={`/?section=${item.slug}`}
                className="block px-4 py-3 text-sm font-sans font-medium text-gray-200 hover:text-white hover:bg-[#243660] transition-colors whitespace-nowrap"
              >
                {item.label}
              </Link>
              {open === item.slug && (
                <div className="absolute top-full left-0 bg-white border border-gray-200 shadow-lg rounded-b min-w-48 z-50">
                  {item.subs.map((sub) => (
                    <Link
                      key={sub}
                      href={`/?section=${item.slug}&sub=${sub.toLowerCase().replace(/\s+/g, '-')}`}
                      className="block px-4 py-2.5 text-sm font-sans text-gray-700 hover:bg-[#EEF1F7] hover:text-[#1B2A4A] transition-colors"
                    >
                      {sub}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
          <Link
            href="/cms"
            className="ml-auto px-4 py-3 text-sm font-sans font-medium text-gray-400 hover:text-white transition-colors"
          >
            CMS
          </Link>
        </div>
      </nav>

      {/* Mobile nav */}
      {mobileOpen && (
        <div className="sm:hidden bg-[#1B2A4A] border-t border-[#243660]">
          {NAV_ITEMS.map((item) => (
            <div key={item.slug}>
              <Link
                href={`/?section=${item.slug}`}
                className="block px-4 py-3 text-sm font-sans text-gray-200 border-b border-[#243660]"
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </Link>
            </div>
          ))}
          <Link
            href="#subscribe"
            className="block px-4 py-3 text-sm font-sans font-semibold text-[#B91C1C]"
            onClick={() => setMobileOpen(false)}
          >
            Subscribe Free
          </Link>
        </div>
      )}
    </header>
  )
}
