'use client'
import { useEffect } from 'react'

export default function CMSRedirect() {
  useEffect(() => {
    window.location.href = 'https://brvenik-brief-media.vercel.app'
  }, [])

  return (
    <div className="min-h-screen bg-[#1B2A4A] flex items-center justify-center">
      <div className="text-center text-white">
        <div className="font-serif text-2xl font-bold mb-2">
          The Brvenik <span className="text-red-500">Brief</span>
        </div>
        <div className="text-gray-400 font-sans text-sm">Redirecting to CMS...</div>
      </div>
    </div>
  )
}
