import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight, Loader2, Tag, Palette, Sparkles, Folder } from 'lucide-react';
import { formatPrice } from '../../lib/utils';
import productService from '../../services/productService';

export const SearchBar = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({
    products: [],
    categories: [],
    variants: [],
  });
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'products' | 'categories' | 'variants'
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const searchTimeoutRef = useRef(null);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        if (onClose) onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ products: [], categories: [], variants: [] });
      setIsLoading(false);
      return;
    }

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    setIsLoading(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const data = await productService.searchProducts(trimmed, 8);
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          setResults({
            products: data.products || [],
            categories: data.categories || [],
            variants: data.variants || [],
          });
        } else if (Array.isArray(data)) {
          setResults({
            products: data,
            categories: [],
            variants: [],
          });
        }
      } catch (err) {
        setResults({ products: [], categories: [], variants: [] });
      } finally {
        setIsLoading(false);
      }
    }, 220);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [query]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (query.trim()) {
      navigate(`/shop?search=${encodeURIComponent(query.trim())}`);
      if (onClose) onClose();
    }
  };

  const handleSelectProduct = (slug) => {
    navigate(`/product/${slug}`);
    if (onClose) onClose();
  };

  const handleSelectCategory = (catSlug) => {
    navigate(`/shop?category=${encodeURIComponent(catSlug)}`);
    if (onClose) onClose();
  };

  const handleSelectVariant = (productSlug, variantId) => {
    navigate(`/product/${productSlug}?variant=${variantId}`);
    if (onClose) onClose();
  };

  const totalResults =
    (results.products?.length || 0) +
    (results.categories?.length || 0) +
    (results.variants?.length || 0);

  const hasMultipleTypes =
    [
      results.products?.length > 0,
      results.categories?.length > 0,
      results.variants?.length > 0,
    ].filter(Boolean).length > 1;

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="relative flex items-center group">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveTab('all');
          }}
          placeholder="Search sarees, Paithani, colours, categories, or SKU..."
          className="w-full bg-[#FAF7F2]/90 border border-[#D4AF37]/35 rounded-full py-2.5 pl-11 pr-10 text-xs sm:text-sm text-[#1E1719] placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:border-[#641B32] focus:ring-2 focus:ring-[#641B32]/15 shadow-2xs transition-all duration-300"
        />
        <Search className="w-4 h-4 text-[#D4AF37] group-focus-within:text-[#641B32] absolute left-4 pointer-events-none transition-colors" />

        {isLoading ? (
          <Loader2 className="w-4 h-4 text-[#641B32] animate-spin absolute right-3.5" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults({ products: [], categories: [], variants: [] });
            }}
            className="absolute right-3.5 text-neutral-400 hover:text-neutral-700 cursor-pointer p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </form>

      {/* Synchronized Autocomplete Dropdown */}
      {query.trim().length > 0 && !isLoading && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white/98 backdrop-blur-md border border-[#D4AF37]/30 rounded-2xl shadow-2xl z-50 overflow-hidden max-h-[32rem] flex flex-col">
          {totalResults > 0 ? (
            <>
              {/* Header with Quick Filter Tabs */}
              <div className="px-4 py-2.5 bg-[#FFF9F0] border-b border-[#D4AF37]/20 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar py-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className={`text-[10px] sm:text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition-all cursor-pointer ${
                      activeTab === 'all'
                        ? 'bg-[#641B32] text-white shadow-xs'
                        : 'bg-white/80 text-neutral-600 hover:bg-[#641B32]/10 hover:text-[#641B32]'
                    }`}
                  >
                    All ({totalResults})
                  </button>

                  {results.categories?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('categories')}
                      className={`text-[10px] sm:text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center space-x-1 ${
                        activeTab === 'categories'
                          ? 'bg-[#641B32] text-white shadow-xs'
                          : 'bg-white/80 text-neutral-600 hover:bg-[#641B32]/10 hover:text-[#641B32]'
                      }`}
                    >
                      <span>Categories</span>
                      <span className="opacity-75 font-mono">({results.categories.length})</span>
                    </button>
                  )}

                  {results.variants?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('variants')}
                      className={`text-[10px] sm:text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center space-x-1 ${
                        activeTab === 'variants'
                          ? 'bg-[#641B32] text-white shadow-xs'
                          : 'bg-white/80 text-neutral-600 hover:bg-[#641B32]/10 hover:text-[#641B32]'
                      }`}
                    >
                      <span>Colors & Variants</span>
                      <span className="opacity-75 font-mono">({results.variants.length})</span>
                    </button>
                  )}

                  {results.products?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('products')}
                      className={`text-[10px] sm:text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center space-x-1 ${
                        activeTab === 'products'
                          ? 'bg-[#641B32] text-white shadow-xs'
                          : 'bg-white/80 text-neutral-600 hover:bg-[#641B32]/10 hover:text-[#641B32]'
                      }`}
                    >
                      <span>Products</span>
                      <span className="opacity-75 font-mono">({results.products.length})</span>
                    </button>
                  )}
                </div>

                <span className="text-[10px] text-neutral-400 hidden sm:inline">Press Enter to view all</span>
              </div>

              {/* Scrollable Results Content */}
              <div className="overflow-y-auto divide-y divide-neutral-100 max-h-80">
                {/* 1. MATCHING CATEGORIES */}
                {(activeTab === 'all' || activeTab === 'categories') && results.categories?.length > 0 && (
                  <div className="p-3 bg-[#FCFBF8]">
                    <div className="flex items-center space-x-1.5 text-[10px] uppercase font-bold tracking-wider text-[#D4AF37] mb-2 px-1">
                      <Folder className="w-3.5 h-3.5 text-[#641B32]" />
                      <span>Matching Categories</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {results.categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.slug)}
                          className="group inline-flex items-center space-x-2 bg-white hover:bg-[#FFF9F0] border border-[#D4AF37]/30 hover:border-[#641B32] px-3 py-1.5 rounded-lg shadow-2xs transition-all cursor-pointer text-left"
                        >
                          <span className="text-xs font-semibold text-[#1E1719] group-hover:text-[#641B32]">
                            {cat.name}
                          </span>
                          {cat._count?.products !== undefined && (
                            <span className="text-[10px] bg-[#641B32]/10 text-[#641B32] px-1.5 py-0.2 rounded font-mono font-medium">
                              {cat._count.products} sarees
                            </span>
                          )}
                          <ArrowRight className="w-3 h-3 text-[#D4AF37] group-hover:translate-x-0.5 transition-transform" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. MATCHING COLOR VARIANTS */}
                {(activeTab === 'all' || activeTab === 'variants') && results.variants?.length > 0 && (
                  <div className="p-3 bg-white">
                    <div className="flex items-center space-x-1.5 text-[10px] uppercase font-bold tracking-wider text-[#851C3B] mb-2 px-1">
                      <Palette className="w-3.5 h-3.5 text-[#851C3B]" />
                      <span>Matching Color Shades & Variants</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {results.variants.map((v) => {
                        const variantImg =
                          v.imageUrl ||
                          v.product?.images?.[0]?.url ||
                          'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=200&q=80';
                        return (
                          <div
                            key={`variant-${v.id}`}
                            onClick={() => handleSelectVariant(v.product.slug, v.id)}
                            className="p-2 hover:bg-[#FFF9F0]/80 rounded-xl flex items-center space-x-3 cursor-pointer transition-all border border-transparent hover:border-[#D4AF37]/30"
                          >
                            <img
                              src={variantImg}
                              alt={v.variantValue}
                              className="w-11 h-13 object-cover rounded-md border border-neutral-200 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center space-x-2">
                                {v.colorCode && (
                                  <span
                                    className="w-3 h-3 rounded-full border border-neutral-300 shadow-2xs shrink-0"
                                    style={{ backgroundColor: v.colorCode }}
                                  />
                                )}
                                <span className="text-xs font-bold text-[#641B32] truncate">
                                  {v.variantValue}
                                </span>
                                <span className="text-[10px] bg-neutral-100 text-neutral-600 px-1.5 py-0.2 rounded font-mono">
                                  Shade
                                </span>
                              </div>
                              <p className="text-[11px] text-neutral-600 truncate mt-0.5">
                                in {v.product.name}
                              </p>
                              <div className="flex items-center space-x-2 mt-0.5">
                                <span className="text-xs font-bold text-[#641B32]">
                                  {formatPrice(v.product.sellingPrice)}
                                </span>
                                {v.sku && (
                                  <span className="text-[9px] text-neutral-400 font-mono">
                                    SKU: {v.sku}
                                  </span>
                                )}
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. MATCHING PRODUCTS */}
                {(activeTab === 'all' || activeTab === 'products') && results.products?.length > 0 && (
                  <div className="p-3 bg-white">
                    <div className="flex items-center space-x-1.5 text-[10px] uppercase font-bold tracking-wider text-[#641B32] mb-2 px-1">
                      <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Matching Sarees & Products</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {results.products.map((item) => {
                        const thumbnail =
                          item.images?.[0]?.url ||
                          'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=200&q=80';
                        const categoryName = item.categories?.[0]?.category?.name;
                        return (
                          <div
                            key={item.id || item.sku}
                            onClick={() => handleSelectProduct(item.slug)}
                            className="p-2.5 hover:bg-[#FFF9F0]/80 rounded-xl flex items-center space-x-3 cursor-pointer transition-all border border-transparent hover:border-[#D4AF37]/30"
                          >
                            <img
                              src={thumbnail}
                              alt={item.name}
                              className="w-12 h-14 object-cover rounded-md border border-neutral-200 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-[#1E1719] truncate group-hover:text-[#641B32]">
                                {item.name}
                              </p>

                              <div className="flex items-center space-x-2 mt-1 flex-wrap gap-y-1">
                                {categoryName && (
                                  <span className="text-[10px] bg-[#D4AF37]/15 text-[#851C3B] px-1.5 py-0.2 rounded font-medium">
                                    {categoryName}
                                  </span>
                                )}
                                <span className="text-[10px] bg-[#641B32]/10 text-[#641B32] px-1.5 py-0.2 rounded font-mono font-semibold">
                                  SKU: {item.sku}
                                </span>
                                <span className="text-xs font-bold text-[#641B32]">
                                  {formatPrice(item.sellingPrice)}
                                </span>
                              </div>

                              {/* Available Variants Swatches Preview */}
                              {item.variants && item.variants.length > 0 && (
                                <div className="flex items-center space-x-1.5 mt-1.5">
                                  <span className="text-[9px] text-neutral-400">Available in:</span>
                                  <div className="flex items-center -space-x-1">
                                    {item.variants.slice(0, 4).map((v) => (
                                      <span
                                        key={v.id}
                                        title={v.variantValue}
                                        className="w-2.5 h-2.5 rounded-full border border-white shadow-2xs inline-block"
                                        style={{ backgroundColor: v.colorCode || '#851C3B' }}
                                      />
                                    ))}
                                    {item.variants.length > 4 && (
                                      <span className="text-[8px] text-neutral-500 pl-1.5">
                                        +{item.variants.length - 4} shades
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Footer */}
              <button
                type="button"
                onClick={handleSubmit}
                className="w-full py-2.5 px-4 bg-[#641B32] hover:bg-[#4E1527] text-white text-xs font-bold flex items-center justify-center space-x-2 transition-colors cursor-pointer"
              >
                <span>View all results for "{query}"</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <div className="p-8 text-center bg-white">
              <div className="w-10 h-10 rounded-full bg-[#FFF9F0] border border-[#D4AF37]/30 flex items-center justify-center mx-auto mb-3">
                <Search className="w-5 h-5 text-[#D4AF37]" />
              </div>
              <p className="text-xs font-semibold text-[#1E1719]">
                No matching sarees, shades, or categories found for "{query}"
              </p>
              <p className="text-[11px] text-neutral-400 mt-1">
                Try searching for "Paithani", "Nauvari", "Silk", "Red", or SKU "S7B3"
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBar;
