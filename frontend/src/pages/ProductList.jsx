import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, AlertCircle, PackageSearch, Truck, RotateCcw, ShieldCheck, Sparkles, X } from "lucide-react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import ProductCard from "../components/ProductCard";
import ProductImage from "../components/ProductImage";
import { apiUrl } from "../utils/api";
import { usePageTitle } from "../utils/usePageTitle";
import { ProductListSkeleton } from "../components/SkeletonLoader";
import "../static/ProductList.css";

const fetcher = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Failed to fetch");
    return res.json();
};

function ProductList() {
    const [searchParams, setSearchParams] = useSearchParams();
    const query = searchParams.get("q") || "";
    const selectedCategory = searchParams.get("category") || "All";

    usePageTitle(
        query ? `Search: ${query}` : "Shop Collection",
        "Explore curated everyday essentials, apparel, electronics, and accessories at LoyalKart."
    );

    const { data: categories = [] } = useSWR(
        apiUrl("/api/category/"),
        fetcher,
        {
            fallbackData: (() => {
                try {
                    const cached = sessionStorage.getItem("cachedCategories");
                    return cached ? JSON.parse(cached) : [];
                } catch {
                    return [];
                }
            })(),
            onSuccess: (data) => sessionStorage.setItem("cachedCategories", JSON.stringify(data)),
        }
    );

    const { data: storeConfig } = useSWR(apiUrl("/api/store-config/"), fetcher);

    const getKey = (pageIndex, previousPageData) => {
        if (previousPageData && !previousPageData.next) return null;

        const params = new URLSearchParams({
            page: pageIndex + 1,
            ...(query && { q: query }),
            ...(selectedCategory !== "All" && { category: selectedCategory })
        });

        return `${apiUrl("/api/products/")}?${params.toString()}`;
    };

    const { data, error, size, setSize, isValidating, mutate } = useSWRInfinite(getKey, fetcher, {
        revalidateFirstPage: false,
    });

    const products = data ? data.flatMap((page) => page?.results || []) : [];
    const totalCount = data?.[0]?.count ?? products.length;
    const featuredProduct = products[0];
    const isLandingView = !query && selectedCategory === "All";
    const selectedCategoryName = categories.find(
        (category) => category.id.toString() === selectedCategory || category.name === selectedCategory
    )?.name;

    const isLoadingInitialData = !data && !error;
    const isLoadingMore = isLoadingInitialData || (size > 0 && data && typeof data[size - 1] === "undefined");
    const hasMore = Boolean(data && data[data.length - 1]?.next);

    const handleCategorySelect = (catId) => {
        const params = {};
        if (catId !== "All") params.category = catId;
        if (query) params.q = query;
        setSearchParams(params);
    };

    const handleResetFilters = () => {
        setSearchParams({});
    };

    const scrollToCollection = () => {
        document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" });
    };

    if (error) {
        return (
            <div className="products-container">
                <div className="products-catalog-header">
                    <div className="empty-state-panel is-error">
                        <div className="empty-state-icon">
                            <AlertCircle size={26} />
                        </div>
                        <h3>Unable to load the catalog</h3>
                        <p>We couldn't connect to the store right now. Please check your connection and try again.</p>
                        <button type="button" className="btn btn-primary" onClick={() => mutate()}>
                            Try Again
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="products-container">
            {isLandingView && (
                <div className="landing-shell">
                    {storeConfig?.promo_popup_enabled && storeConfig?.promo_popup_title && (
                        <div className="status-banner info" style={{ marginBottom: 14 }}>
                            <Sparkles size={16} aria-hidden="true" />
                            <span>
                                <strong>{storeConfig.promo_popup_title}</strong>
                                {storeConfig.promo_popup_text ? ` — ${storeConfig.promo_popup_text}` : ""}
                            </span>
                        </div>
                    )}
                    {storeConfig?.active_flash_sale && (
                        <div className="status-banner success" style={{ marginBottom: 14 }}>
                            <Sparkles size={16} aria-hidden="true" />
                            <span>
                                <strong>FLASH SALE: {storeConfig.active_flash_sale.title}</strong>
                                {` · Save ${storeConfig.active_flash_sale.discount_percent}%`}
                                {storeConfig.active_flash_sale.category_name
                                    ? ` on ${storeConfig.active_flash_sale.category_name}`
                                    : " storewide"}
                            </span>
                        </div>
                    )}
                    <section className="landing-hero" aria-labelledby="landing-title">
                        <div className="landing-copy">
                            <span className="landing-kicker">
                                {storeConfig?.hero_kicker || "NEW SEASON · LOYALKART"}
                            </span>
                            <h1 id="landing-title">
                                {storeConfig?.hero_title || "Modern essentials built for everyday pace."}
                            </h1>
                            <p className="landing-description">
                                {storeConfig?.hero_subtitle ||
                                    (categories.length > 0
                                        ? `Discover thoughtfully designed pieces across ${categories.map((category) => category.name.toLowerCase()).join(", ")}.`
                                        : "Discover the latest curated arrivals in the LoyalKart collection.")}
                            </p>
                            <div className="landing-cta-group">
                                <button type="button" className="landing-cta" onClick={scrollToCollection}>
                                    <span>Shop Collection</span>
                                    <ArrowRight size={17} aria-hidden="true" />
                                </button>
                                <Link to="/about" className="landing-secondary-link">
                                    About LoyalKart
                                </Link>
                            </div>
                            <div className="landing-footnote">
                                <span>CURATED CATALOG</span>
                                {data?.[0]?.count != null && <span>{data[0].count} products available</span>}
                            </div>
                        </div>

                        <div className="landing-visual">
                            <div className="landing-visual-media">
                                {storeConfig?.hero_banner_url ? (
                                    <img
                                        src={storeConfig.hero_banner_url}
                                        alt={storeConfig.hero_title || "Featured store banner"}
                                        className="landing-image"
                                    />
                                ) : featuredProduct ? (
                                    <ProductImage
                                        src={featuredProduct.image}
                                        alt={featuredProduct.name}
                                        className="landing-image"
                                        eager
                                    />
                                ) : (
                                    <div className="landing-image-placeholder" aria-hidden="true">
                                        <span>LK</span>
                                    </div>
                                )}
                                <span className="landing-image-index">SPOTLIGHT</span>
                            </div>
                            {featuredProduct && (
                                <Link to={`/products/${featuredProduct.id}`} className="landing-product-caption">
                                    <div>
                                        <span>FEATURED PICK</span>
                                        <strong>{featuredProduct.name}</strong>
                                    </div>
                                    <span className="landing-caption-price">
                                        ${parseFloat(featuredProduct.price).toFixed(2)} &rarr;
                                    </span>
                                </Link>
                            )}
                        </div>
                    </section>

                    <section className="store-assurances" aria-label="Store guarantees">
                        <div className="assurance-item">
                            <Truck size={16} aria-hidden="true" />
                            <span>Free shipping over $50</span>
                        </div>
                        <div className="assurance-item">
                            <RotateCcw size={16} aria-hidden="true" />
                            <span>30-day easy returns</span>
                        </div>
                        <div className="assurance-item">
                            <Sparkles size={16} aria-hidden="true" />
                            <span>Quality-checked stock</span>
                        </div>
                        <div className="assurance-item">
                            <ShieldCheck size={16} aria-hidden="true" />
                            <span>Encrypted checkout</span>
                        </div>
                    </section>
                </div>
            )}

            <div className="products-catalog-header" id="collection">
                <div className="catalog-heading-row">
                    <div className="catalog-heading">
                        <p className="catalog-eyebrow">
                            {query ? "SEARCH RESULTS" : "THE CATALOG"}
                        </p>
                        <h1 className="products-title">
                            {query
                                ? `Results for "${query}"`
                                : isLandingView
                                    ? "Explore All Products"
                                    : selectedCategoryName || "Explore Products"}
                        </h1>
                    </div>

                    {!isLoadingInitialData && (
                        <div className="catalog-meta">
                            <span className="catalog-count">
                                Showing {products.length} of {totalCount} {totalCount === 1 ? "item" : "items"}
                            </span>
                            {(query || selectedCategory !== "All") && (
                                <button
                                    type="button"
                                    className="clear-filters-chip"
                                    onClick={handleResetFilters}
                                >
                                    <X size={13} aria-hidden="true" />
                                    <span>Clear filters</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                <div className="category-filter-bar" role="tablist" aria-label="Filter by category">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={selectedCategory === "All"}
                        className={`category-pill ${selectedCategory === "All" ? "active" : ""}`}
                        onClick={() => handleCategorySelect("All")}
                    >
                        All Items
                    </button>
                    {categories.map((cat) => {
                        const isActive =
                            selectedCategory === cat.id.toString() || selectedCategory === cat.name;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                className={`category-pill ${isActive ? "active" : ""}`}
                                onClick={() => handleCategorySelect(cat.id.toString())}
                            >
                                {cat.name}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="products-grid">
                {isLoadingInitialData ? (
                    <ProductListSkeleton count={8} />
                ) : products.length > 0 ? (
                    products.map((product) => (
                        <ProductCard key={product.id} product={product} />
                    ))
                ) : (
                    <div className="no-products empty-state-panel">
                        <div className="empty-state-icon">
                            <PackageSearch size={26} />
                        </div>
                        <h3>No matching products</h3>
                        <p>
                            We couldn't find any items matching your current filter or search term.
                        </p>
                        {(query || selectedCategory !== "All") && (
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleResetFilters}
                            >
                                Reset filters
                            </button>
                        )}
                    </div>
                )}
            </div>

            {hasMore && products.length > 0 && !isLoadingInitialData && (
                <div className="load-more-wrap">
                    <button
                        type="button"
                        onClick={() => setSize(size + 1)}
                        disabled={isLoadingMore || isValidating}
                        className="btn btn-secondary btn-lg"
                    >
                        {isLoadingMore || isValidating ? "Loading more…" : "Load more products"}
                    </button>
                </div>
            )}
        </div>
    );
}

export default ProductList;
