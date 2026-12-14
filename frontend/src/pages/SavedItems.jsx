import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Heart, Trash2 } from "lucide-react";
import ProductCard from "../components/ProductCard";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import { clearWatchlist, getWatchlist, WATCHLIST_EVENT } from "../utils/watchlist";
import { ProductListSkeleton } from "../components/SkeletonLoader";
import "../static/SavedItems.css";

const SavedItems = () => {
    const [savedProducts, setSavedProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();
    const { showToast } = useToast();

    usePageTitle("Saved Items");

    useEffect(() => {
        window.scrollTo(0, 0);
        const fetchSavedItems = async () => {
            const watchlist = getWatchlist();
            if (watchlist.length === 0) {
                setSavedProducts([]);
                setLoading(false);
                return;
            }

            try {
                const results = await Promise.allSettled(
                    watchlist.map(async (id) => {
                        const res = await fetch(apiUrl(`/api/products/${id}/`));
                        if (!res.ok) throw new Error(`Failed to fetch product ${id}`);
                        return res.json();
                    })
                );

                const fulfilled = results
                    .filter((result) => result.status === "fulfilled")
                    .map((result) => result.value);

                setSavedProducts(fulfilled);
            } catch (error) {
                console.error("Failed to fetch saved items:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchSavedItems();

        const handleWatchlistChange = () => {
            const currentIds = getWatchlist();
            setSavedProducts((prev) => prev.filter((item) => currentIds.includes(Number(item.id))));
        };

        window.addEventListener(WATCHLIST_EVENT, handleWatchlistChange);
        return () => window.removeEventListener(WATCHLIST_EVENT, handleWatchlistChange);
    }, []);

    const handleClearAll = () => {
        clearWatchlist();
        setSavedProducts([]);
        showToast("Cleared all saved items.", "info");
    };

    return (
        <div className="saved-items-container">
            <div className="page-breadcrumb-bar">
                <button type="button" className="back-btn" onClick={() => navigate("/")}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Shop</span>
                </button>
            </div>

            <div className="saved-items-header">
                <div>
                    <p className="saved-items-eyebrow">YOUR WATCHLIST</p>
                    <h1>Saved Items</h1>
                </div>

                {!loading && savedProducts.length > 0 && (
                    <div className="saved-items-actions">
                        <span className="saved-items-count">
                            {savedProducts.length} {savedProducts.length === 1 ? "item" : "items"}
                        </span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearAll}>
                            <Trash2 size={14} aria-hidden="true" />
                            <span>Clear all</span>
                        </button>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="saved-items-grid">
                    <ProductListSkeleton count={4} />
                </div>
            ) : savedProducts.length > 0 ? (
                <div className="saved-items-grid">
                    {savedProducts.map((product) => (
                        <ProductCard key={product.id} product={product} />
                    ))}
                </div>
            ) : (
                <div className="empty-state-panel">
                    <div className="empty-state-icon">
                        <Heart size={26} />
                    </div>
                    <h2>No saved items yet</h2>
                    <p>Tap the heart icon on any product to save pieces here for later.</p>
                    <button type="button" className="btn btn-primary" onClick={() => navigate("/")}>
                        Browse Products
                    </button>
                </div>
            )}
        </div>
    );
};

export default SavedItems;
