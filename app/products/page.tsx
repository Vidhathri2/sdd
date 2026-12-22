'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Header from '../../components/Header'
import { ProductDto } from '../../lib/types'

const families = [
  'Design Automation (EDA)',
  'Design IP (Silicon IP)',
  'Simulation & Analysis (Ansys)',
  'Services'
]
const PAGE_SIZE = 10

function ProductsPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const opportunityId = searchParams.get('opportunityId')
  
  const [products, setProducts] = useState<ProductDto[]>([])
  const [family, setFamily] = useState(families[0])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(0)

  const pageCount = Math.max(1, Math.ceil(products.length / PAGE_SIZE))
  const visibleProducts = products.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
  const firstVisibleProduct = products.length === 0 ? 0 : currentPage * PAGE_SIZE + 1
  const lastVisibleProduct = Math.min((currentPage + 1) * PAGE_SIZE, products.length)

  // Fetch products from our Salesforce API endpoint
  useEffect(() => {
    setLoading(true)
    setCurrentPage(0)
    setError(null)
    const queryParams = new URLSearchParams()
    if (family) queryParams.set('family', family)
    if (search) queryParams.set('search', search)

    fetch(`/api/salesforce/products?${queryParams.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error)
        } else {
          setProducts(data.products ?? [])
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [family, search])

  const handleAddProduct = (product: ProductDto) => {
    const data = {
      opportunityId,
      selectedProducts: [product]
    }
    sessionStorage.setItem('dealStudioQuoteDraft', JSON.stringify(data))
    router.push(`/subscription?opportunityId=${encodeURIComponent(opportunityId ?? '')}`)
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      <Header hideSearch />

      <main className="flex-1 p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6">
        
        {/* Sub-header with Back Button and Title */}
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={() => router.push('/opportunities')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer font-bold"
          >
            ←
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Select Products</h1>
          </div>
        </div>

        {/* 3-Column Layout */}
        <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
          
          {/* Left Column: Product Family Sidebar */}
          <aside className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
            <h2 className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
              Product Family
            </h2>
            <div className="space-y-1">
              {families.map((familyItem) => (
                <button
                  key={familyItem}
                  type="button"
                  onClick={() => setFamily(familyItem)}
                  className={`w-full rounded-xl px-4 py-3 text-left text-sm font-semibold transition ${
                    family === familyItem 
                      ? 'bg-blue-50 text-blue-600' 
                      : 'bg-transparent text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {familyItem}
                </button>
              ))}
            </div>
          </aside>

          {/* Center Column: Search & Product List */}
          <section className="space-y-6">
            {/* Search Box */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-slate-400 mb-2" htmlFor="product-search">
                Search by keyword
              </label>
              <input
                id="product-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition"
              />
            </div>

            {/* Products List */}
            <div className="grid max-h-[calc(100vh-300px)] min-h-0 grid-cols-1 gap-3 overflow-y-auto pr-1 lg:grid-cols-2">
              {loading ? (
                <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                  <span className="mt-3 block text-sm text-slate-500 font-medium">Fetching products…</span>
                </div>
              ) : error ? (
                <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-red-600 shadow-sm">
                  Failed to load products: {error}
                </div>
              ) : products.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500 shadow-sm">
                  No products found for this family.
                </div>
              ) : (
                visibleProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleAddProduct(product)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition duration-150 hover:border-slate-300 hover:shadow-md"
                  >
                    <div className="flex items-center gap-4">
                      {/* Colored Google Logo G shape for premium feel */}
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-slate-50 text-lg font-bold">
                        <svg className="h-5 w-5" viewBox="0 0 24 24">
                          <path
                            fill="#EA4335"
                            d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.41 0-6.19-2.78-6.19-6.19s2.78-6.19 6.19-6.19c1.62 0 3.013.627 4.095 1.664l3.078-3.078C19.296 2.872 16.035 1.5 12.24 1.5 6.31 1.5 1.5 6.31 1.5 12.24s4.81 10.74 10.74 10.74c5.96 0 10.66-4.14 10.66-10.74 0-.693-.08-1.378-.21-1.955H12.24z"
                          />
                        </svg>
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">{product.name}</h2>
                        <span className="mt-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {product.family}
                        </span>
                      </div>
                    </div>
                    <span className="ml-3 shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[10px] font-semibold text-slate-600 transition hover:border-blue-600 hover:bg-blue-50 hover:text-blue-600">
                      Select
                    </span>
                  </button>
                ))
              )}
            </div>
            {!loading && !error && products.length > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
                <span>Showing {firstVisibleProduct}-{lastVisibleProduct} of {products.length}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.max(0, page - 1))}
                    disabled={currentPage === 0}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="min-w-[58px] text-center">Page {currentPage + 1} of {pageCount}</span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.min(pageCount - 1, page + 1))}
                    disabled={currentPage >= pageCount - 1}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>

        </div>

      </main>
    </div>
  )
}
export default function ProductsPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    }>
      <ProductsPageContent />
    </Suspense>
  )
}
