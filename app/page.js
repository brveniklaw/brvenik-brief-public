import { supabase } from '@/lib/supabase'
import Nav from '@/components/Nav'
import ArticleCard from '@/components/ArticleCard'
import SubscribeForm from '@/components/SubscribeForm'
import Footer from '@/components/Footer'

export const revalidate = 60

async function getArticles() {
  const { data, error } = await supabase
    .from('articles')
    .select('*')
    .eq('status', 'published')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching articles:', error)
    return []
  }
  return data || []
}

export default async function Home({ searchParams }) {
  const articles = await getArticles()
  const section = searchParams?.section || null

  const filtered = section
    ? articles.filter(a =>
        (a.section || '').toLowerCase().replace(/\s+/g, '-') === section
      )
    : articles

  const featured = filtered[0] || null
  const rest = filtered.slice(1)

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      <Nav />

      <main className="max-w-7xl mx-auto px-4 py-10">

        {/* Section filter label */}
        {section && (
          <div className="mb-6 flex items-center gap-3">
            <span className="text-xs font-sans uppercase tracking-widest text-gray-400">Filtering by</span>
            <span className="bg-[#1B2A4A] text-white text-xs font-sans font-semibold px-3 py-1 rounded-full capitalize">
              {section.replace(/-/g, ' ')}
            </span>
            <a href="/" className="text-xs font-sans text-[#B91C1C] hover:underline">Clear filter</a>
          </div>
        )}

        {/* Hero section */}
        {featured ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
            <div className="lg:col-span-2">
              <div className="text-xs font-sans uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
                <span className="w-8 h-0.5 bg-[#B91C1C] inline-block"></span>
                Latest
              </div>
              <ArticleCard article={featured} featured={true} />
            </div>
            <div className="lg:col-span-1">
              <SubscribeForm compact={true} />
              {rest[0] && (
                <div className="mt-6">
                  <div className="text-xs font-sans uppercase tracking-widest text-gray-400 mb-4">Also New</div>
                  <ArticleCard article={rest[0]} />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-20">
            <div className="font-serif text-2xl text-[#1B2A4A] mb-3">
              {section ? 'No articles in this section yet.' : 'No published articles yet.'}
            </div>
            <p className="font-sans text-gray-400 text-sm">
              {section ? 'Check back soon or explore other sections.' : 'The first issue is coming soon.'}
            </p>
          </div>
        )}

        {/* Masonry grid */}
        {rest.length > 1 && (
          <div>
            <div className="flex items-center gap-4 mb-6">
              <span className="w-8 h-0.5 bg-[#B91C1C] inline-block"></span>
              <span className="text-xs font-sans uppercase tracking-widest text-gray-400">More Stories</span>
              <span className="flex-1 h-px bg-gray-200"></span>
            </div>
            <div className="masonry-grid">
              {rest.slice(1).map(article => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          </div>
        )}
      </main>

      <SubscribeForm />
      <Footer />
    </div>
  )
}
