import { supabase } from '@/lib/supabase'
import Nav from '@/components/Nav'
import Footer from '@/components/Footer'
import Link from 'next/link'
import { notFound } from 'next/navigation'

export const revalidate = 60

async function getArticle(slug) {
  // Try by slug first
  let { data } = await supabase
    .from('articles')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'published')
    .single()

  if (!data) {
    // Try by id
    const res = await supabase
      .from('articles')
      .select('*')
      .eq('id', slug)
      .eq('status', 'published')
      .single()
    data = res.data
  }

  return data
}

async function getRelated(article) {
  const { data } = await supabase
    .from('articles')
    .select('id, title, slug, author, section, created_at, deck')
    .eq('status', 'published')
    .eq('section', article.section)
    .neq('id', article.id)
    .order('created_at', { ascending: false })
    .limit(3)
  return data || []
}

function readTime(body) {
  if (!body) return '3 min read'
  const text = body.replace(/<[^>]*>/g, '')
  const words = text.trim().split(/\s+/).length
  return Math.max(1, Math.round(words / 200)) + ' min read'
}

export async function generateMetadata({ params }) {
  const article = await getArticle(params.slug)
  if (!article) return { title: 'Article Not Found' }
  return {
    title: article.title + ' | The Brvenik Brief',
    description: article.deck || article.seo_description || '',
  }
}

export default async function ArticlePage({ params }) {
  const article = await getArticle(params.slug)
  if (!article) notFound()

  const related = await getRelated(article)

  const publishDate = new Date(article.original_published_at || article.created_at)
    .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  const updateDate = article.is_updated && article.updated_at
    ? new Date(article.updated_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <Nav />

      <main className="max-w-7xl mx-auto px-4 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">

          {/* Article */}
          <article className="lg:col-span-3">

            {/* Breadcrumb */}
            <div className="flex items-center gap-2 text-xs font-sans text-gray-400 mb-6">
              <Link href="/" className="hover:text-[#1B2A4A] transition-colors">Home</Link>
              <span>/</span>
              <Link href={`/?section=${(article.section || '').toLowerCase().replace(/\s+/g, '-')}`} className="hover:text-[#1B2A4A] transition-colors">
                {article.section || 'General'}
              </Link>
            </div>

            {/* Category */}
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <span className="bg-[#B91C1C] text-white text-xs font-sans font-semibold px-3 py-1 rounded uppercase tracking-wide">
                {article.section || 'General'}
              </span>
              {article.is_ai_generated && (
                <span className="bg-[#EEF1F7] text-[#1B2A4A] text-xs font-sans px-3 py-1 rounded border border-[#1B2A4A]/20">
                  AI Author
                </span>
              )}
              {article.is_updated && (
                <span className="bg-amber-50 text-amber-700 border border-amber-200 text-xs font-sans font-semibold px-3 py-1 rounded uppercase">
                  Updated
                </span>
              )}
            </div>

            {/* Headline */}
            <h1 className="font-serif text-3xl sm:text-4xl font-black text-[#1B2A4A] leading-tight mb-4">
              {article.title}
            </h1>

            {/* Deck */}
            {article.deck && (
              <p className="font-serif text-xl text-gray-600 italic leading-relaxed mb-6 border-l-4 border-[#B91C1C] pl-4">
                {article.deck}
              </p>
            )}

            {/* Byline */}
            <div className="flex items-center gap-3 py-4 border-y border-gray-200 mb-6 font-sans text-sm text-gray-500">
              <div className="w-9 h-9 rounded-full bg-[#1B2A4A] flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                {article.author ? article.author.split(' ').map(w => w[0]).join('').slice(0, 2) : 'BB'}
              </div>
              <div>
                <div className="font-semibold text-[#1B2A4A]">{article.author}</div>
                <div className="text-xs text-gray-400 flex items-center gap-2">
                  <span>{publishDate}</span>
                  <span>·</span>
                  <span>{readTime(article.body)}</span>
                  {updateDate && (
                    <>
                      <span>·</span>
                      <span className="text-amber-600">Updated {updateDate}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Cover image */}
            {article.cover_image_url && (
              <div className="mb-8 rounded-xl overflow-hidden">
                <img
                  src={article.cover_image_url}
                  alt={article.title}
                  className="w-full object-cover max-h-96"
                />
              </div>
            )}

            {/* Body */}
            <div
              className="article-body"
              dangerouslySetInnerHTML={{ __html: article.body || '<p>Content coming soon.</p>' }}
            />

            {/* Share */}
            <div className="mt-10 pt-6 border-t border-gray-200">
              <div className="text-xs font-sans uppercase tracking-widest text-gray-400 mb-3">Share this article</div>
              <div className="flex gap-3">
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://brief.intexiau.com/articles/' + params.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 bg-[#0A66C2] text-white text-xs font-sans font-semibold px-4 py-2 rounded hover:bg-blue-700 transition-colors"
                >
                  Share on LinkedIn
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(article.title)}&url=${encodeURIComponent('https://brief.intexiau.com/articles/' + params.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 bg-black text-white text-xs font-sans font-semibold px-4 py-2 rounded hover:bg-gray-800 transition-colors"
                >
                  Share on X
                </a>
              </div>
            </div>
          </article>

          {/* Sidebar */}
          <aside className="lg:col-span-1 space-y-6">

            {/* Subscribe */}
            <div className="bg-[#1B2A4A] rounded-xl p-5 text-white">
              <div className="font-serif text-lg font-bold mb-2">Join the Brief</div>
              <p className="font-sans text-xs text-gray-300 mb-4 leading-relaxed">
                Get the latest from The Brvenik Brief delivered free to your inbox.
              </p>
              <Link
                href="/#subscribe"
                className="block w-full bg-[#B91C1C] hover:bg-[#991818] text-white font-sans font-semibold text-sm py-2.5 rounded-lg transition-colors text-center"
              >
                Subscribe Free
              </Link>
            </div>

            {/* Related */}
            {related.length > 0 && (
              <div>
                <div className="text-xs font-sans uppercase tracking-widest text-gray-400 mb-4">More in {article.section}</div>
                <div className="flex flex-col gap-4">
                  {related.map(r => (
                    <Link
                      key={r.id}
                      href={r.slug ? `/articles/${r.slug}` : `/articles/${r.id}`}
                      className="group block"
                    >
                      <div className="text-xs font-sans text-[#B91C1C] font-semibold uppercase mb-1">{r.section}</div>
                      <div className="font-serif text-sm font-bold text-[#1B2A4A] leading-snug group-hover:text-[#B91C1C] transition-colors mb-1">
                        {r.title}
                      </div>
                      <div className="text-xs font-sans text-gray-400">{r.author}</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>

        </div>
      </main>

      <Footer />
    </div>
  )
}
