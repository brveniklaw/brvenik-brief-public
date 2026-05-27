'use client'
import { useState } from 'react'

export default function SubscribeForm({ compact = false }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name || !email) return
    setLoading(true)
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email })
      })
      if (res.ok) {
        setStatus('success')
        setName('')
        setEmail('')
      } else {
        setStatus('error')
      }
    } catch {
      setStatus('error')
    } finally {
      setLoading(false)
    }
  }

  if (compact) {
    return (
      <div id="subscribe" className="bg-[#F0ECE6] border border-[#E2DDD6] rounded-xl p-6">
        <div className="text-xs font-sans uppercase tracking-widest text-[#B91C1C] mb-1 font-semibold">Free Newsletter</div>
        <h3 className="font-serif text-xl font-bold text-[#1B2A4A] mb-1">Join the Brief</h3>
        <p className="font-sans text-sm text-gray-600 mb-4 leading-relaxed">
          Intelligence at the intersection of AI, economy, and humanity. Delivered free.
        </p>
        {status === 'success' ? (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <div className="text-[#1B2A4A] font-serif text-lg mb-1">Welcome to the Brief!</div>
            <div className="text-sm text-gray-500 font-sans">Check your inbox for your first issue.</div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="text"
              placeholder="Your name"
              value={name}
              onChange={e => setName(e.target.value)}
              required
              className="w-full px-4 py-2.5 rounded-lg bg-white border border-gray-300 text-[#1B2A4A] placeholder-gray-400 font-sans text-sm outline-none focus:border-[#1B2A4A]"
            />
            <input
              type="email"
              placeholder="Your email address"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2.5 rounded-lg bg-white border border-gray-300 text-[#1B2A4A] placeholder-gray-400 font-sans text-sm outline-none focus:border-[#1B2A4A]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#B91C1C] hover:bg-[#991818] text-white font-sans font-semibold text-sm py-2.5 rounded-lg transition-colors disabled:opacity-50"
            >
              {loading ? 'Subscribing...' : 'Subscribe Free'}
            </button>
            {status === 'error' && (
              <p className="text-red-600 text-xs font-sans text-center">Something went wrong. Please try again.</p>
            )}
          </form>
        )}
      </div>
    )
  }

  return (
    <section id="subscribe" className="bg-[#F0ECE6] border-t border-[#E2DDD6] py-16">
      <div className="max-w-2xl mx-auto px-4 text-center">
        <div className="text-xs font-sans uppercase tracking-widest text-[#B91C1C] mb-3 font-semibold">Free Newsletter</div>
        <h2 className="font-serif text-3xl font-bold text-[#1B2A4A] mb-3">Join the Brief</h2>
        <p className="font-sans text-gray-600 mb-8 leading-relaxed">
          Intelligence at the intersection of AI, economy, and humanity. Delivered free to your inbox.
        </p>
        {status === 'success' ? (
          <div className="bg-green-50 border border-green-200 rounded-xl p-8">
            <div className="font-serif text-2xl text-[#1B2A4A] mb-2">Welcome to the Brief!</div>
            <div className="text-gray-500 font-sans text-sm">You are now part of our community of thinkers and builders.</div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-lg mx-auto">
            <input
              type="text"
              placeholder="Your name"
              value={name}
              onChange={e => setName(e.target.value)}
              required
              className="flex-1 px-4 py-3 rounded-lg bg-white border border-gray-300 text-[#1B2A4A] placeholder-gray-400 font-sans text-sm outline-none focus:border-[#1B2A4A]"
            />
            <input
              type="email"
              placeholder="Your email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="flex-1 px-4 py-3 rounded-lg bg-white border border-gray-300 text-[#1B2A4A] placeholder-gray-400 font-sans text-sm outline-none focus:border-[#1B2A4A]"
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-[#B91C1C] hover:bg-[#991818] text-white font-sans font-semibold px-6 py-3 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {loading ? 'Joining...' : 'Join Free'}
            </button>
          </form>
        )}
        {status === 'error' && (
          <p className="text-red-600 text-sm font-sans mt-3">Something went wrong. Please try again.</p>
        )}
      </div>
    </section>
  )
}
