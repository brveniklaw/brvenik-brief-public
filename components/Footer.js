import Link from 'next/link'

export default function Footer() {
  return (
    <footer className="bg-[#F0ECE6] border-t border-[#E2DDD6] font-sans">
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
          <div>
            <div className="font-serif text-xl font-bold text-[#1B2A4A] mb-2">
              The Brvenik <span className="text-[#B91C1C]">Brief</span>
            </div>
            <p className="text-sm leading-relaxed text-gray-500 italic">
              Weaving AI and Humanity Into the Future You Author.
            </p>
            <p className="text-xs mt-3 text-gray-400">
              Founded by Andrea Brvenik<br />
              Editor-in-Chief: Isabel Brvenik
            </p>
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-gray-400 mb-3 font-semibold">Sections</div>
            <div className="flex flex-col gap-2 text-sm text-gray-600">
              <Link href="/?section=isabel-insights" className="hover:text-[#B91C1C] transition-colors">Isabel&apos;s Insight</Link>
              <Link href="/?section=law-politics" className="hover:text-[#B91C1C] transition-colors">Law &amp; Politics</Link>
              <Link href="/?section=technology" className="hover:text-[#B91C1C] transition-colors">Technology</Link>
              <Link href="/?section=education" className="hover:text-[#B91C1C] transition-colors">Education</Link>
              <Link href="/?section=economic-authorship" className="hover:text-[#B91C1C] transition-colors">Economic Authorship</Link>
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-gray-400 mb-3 font-semibold">Connect</div>
            <div className="flex flex-col gap-2 text-sm text-gray-600">
              <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#B91C1C] transition-colors flex items-center gap-2">
                <span className="w-5 h-5 bg-[#0A66C2] rounded flex items-center justify-center text-white text-xs font-bold flex-shrink-0">in</span>
                LinkedIn Newsletter
              </a>
              <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#B91C1C] transition-colors flex items-center gap-2">
                <span className="w-5 h-5 bg-black rounded flex items-center justify-center text-white text-xs font-bold flex-shrink-0">X</span>
                X / Twitter
              </a>
              <Link href="#subscribe" className="text-[#B91C1C] hover:text-red-700 transition-colors font-semibold">
                Subscribe Free
              </Link>
            </div>
          </div>
        </div>
        <div className="border-t border-[#E2DDD6] pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-400">
          <span>&copy; {new Date().getFullYear()} The Brvenik Brief &middot; IntexiaU Corp. All rights reserved.</span>
          <div className="flex gap-4">
            <Link href="/cms" className="hover:text-[#1B2A4A] transition-colors">CMS Login</Link>
            <span>brief.intexiau.com</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
