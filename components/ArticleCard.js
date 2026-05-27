import Link from 'next/link'

function readTime(body) {
  if (!body) return '3 min read'
  const text = body.replace(/<[^>]*>/g, '')
  const words = text.trim().split(/\s+/).length
  return Math.max(1, Math.round(words / 200)) + ' min read'
}

function formatDate(dateStr) {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric'
    })
  } catch {
    return dateStr
  }
}

export default function ArticleCard({ article, featured = false }) {
  const href = article.slug
    ? `/articles/${article.slug}`
    : `/articles/${article.id}`

  const isAI = article.is_ai_generated
  const isUpdated = article.is_updated

  if (featured) {
    return (
      <Link href={href} className="group block">
        <div className="bg-white rounded-xl overflow-hidden border border-gray-200 hover:shadow-lg transition-shadow">
          <div
            className="h-64 bg-gradient-to-br from-[#1B2A4A] to-[#2d4a7a] flex items-center justify-center relative"
            style={article.cover_image_url ? {
              backgroundImage: `url(${article.cover_image_url})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center'
            } : {}}
          >
            {!article.cover_image_url && (
              <span className="text-6xl opacity-30">📖</span>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            <div className="absolute bottom-4 left-4 flex gap-2 flex-wrap">
              <span className="bg-[#B91C1C] text-white text-xs font-sans font-semibold px-2.5 py-1 rounded uppercase tracking-wide">
                {article.section || 'General'}
              </span>
              {isAI && (
                <span className="bg-[#1B2A4A]/90 text-white text-xs font-sans px-2.5 py-1 rounded">
                  AI Author
                </span>
              )}
              {isUpdated && (
                <span className="bg-amber-500 text-white text-xs font-sans font-semibold px-2.5 py-1 rounded uppercase">
                  Updated
                </span>
              )}
            </div>
          </div>
          <div className="p-6">
            <h2 className="font-serif text-2xl font-bold text-[#1B2A4A] leading-tight mb-3 group-hover:text-[#B91C1C] transition-colors">
              {article.title}
            </h2>
            {article.deck && (
              <p className="font-sans text-gray-600 text-sm leading-relaxed mb-4">
                {article.deck}
              </p>
            )}
            <div className="flex items-center gap-3 text-xs font-sans text-gray-400">
              <span className="font-semibold text-[#1B2A4A]">{article.author}</span>
              <span>·</span>
              <span>{formatDate(article.original_published_at || article.created_at)}</span>
              <span>·</span>
              <span>{readTime(article.body)}</span>
            </div>
          </div>
        </div>
      </Link>
    )
  }

  return (
    <Link href={href} className="group block masonry-item">
      <div className="bg-white rounded-xl overflow-hidden border border-gray-200 hover:shadow-md transition-shadow">
        {article.cover_image_url ? (
          <div
            className="h-44 bg-cover bg-center"
            style={{ backgroundImage: `url(${article.cover_image_url})` }}
          />
        ) : (
          <div className="h-44 bg-gradient-to-br from-[#1B2A4A] to-[#2d4a7a] flex items-center justify-center">
            <span className="text-4xl opacity-20">📄</span>
          </div>
        )}
        <div className="p-4">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="text-[#B91C1C] text-xs font-sans font-semibold uppercase tracking-wide">
              {article.section || 'General'}
            </span>
            {isAI && (
              <span className="bg-[#EEF1F7] text-[#1B2A4A] text-xs font-sans px-2 py-0.5 rounded">
                AI
              </span>
            )}
            {isUpdated && (
              <span className="bg-amber-50 text-amber-700 border border-amber-200 text-xs font-sans px-2 py-0.5 rounded uppercase font-semibold">
                Updated
              </span>
            )}
          </div>
          <h3 className="font-serif text-base font-bold text-[#1B2A4A] leading-snug mb-2 group-hover:text-[#B91C1C] transition-colors">
            {article.title}
          </h3>
          {article.deck && (
            <p className="font-sans text-gray-500 text-xs leading-relaxed mb-3 line-clamp-3">
              {article.deck}
            </p>
          )}
          <div className="flex items-center gap-2 text-xs font-sans text-gray-400">
            <span className="font-medium text-gray-600">{article.author}</span>
            <span>·</span>
            <span>{formatDate(article.original_published_at || article.created_at)}</span>
          </div>
        </div>
      </div>
    </Link>
  )
}
