import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Heart, ShoppingBag, Check } from "lucide-react";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { isAuthenticated } from "../utils/auth.js";
import { isInWatchlist, toggleWatchlistItem, WATCHLIST_EVENT } from "../utils/watchlist.js";
import ProductImage from "./ProductImage.jsx";
import "../static/ProductCard.css";

function ProductCard({ product }) {
    const { cartItems, addToCart } = useCart();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const [saved, setSaved] = useState(() => isInWatchlist(product.id));
    const [justAdded, setJustAdded] = useState(false);

    useEffect(() => {
        const sync = () => setSaved(isInWatchlist(product.id));
        window.addEventListener(WATCHLIST_EVENT, sync);
        return () => window.removeEventListener(WATCHLIST_EVENT, sync);
    }, [product.id]);

    const inBag = cartItems.some((item) => String(item.product) === String(product.id));

    const handleAddToCart = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAuthenticated()) {
            showToast("Please sign in to add items to your bag.", "info");
            navigate("/login");
            return;
        }
        const ok = await addToCart(product);
        if (ok) {
            setJustAdded(true);
            setTimeout(() => setJustAdded(false), 1600);
        }
    };

    const handleToggleSave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAuthenticated()) {
            showToast("Please sign in to save items to your watchlist.", "info");
            navigate("/login");
            return;
        }
        const nowSaved = toggleWatchlistItem(product.id);
        setSaved(nowSaved);
        showToast(
            nowSaved ? `Saved ${product.name} to your watchlist.` : `Removed ${product.name} from saved items.`,
            nowSaved ? "success" : "info"
        );
    };

    return (
        <article className="pc-card">
            <Link to={`/products/${product.id}`} className="pc">
                <div className="pc-img-wrap">
                    <ProductImage
                        src={product.image}
                        alt={product.name}
                        className="pc-img"
                    />
                    {product.badge && (
                        <span className="pc-badge">{product.badge}</span>
                    )}
                    <button
                        type="button"
                        className={`pc-save-btn ${saved ? "is-saved" : ""}`}
                        onClick={handleToggleSave}
                        aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`}
                        aria-pressed={saved}
                        title={saved ? "Saved" : "Save item"}
                    >
                        <Heart size={15} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
                    </button>
                </div>

                <div className="pc-body">
                    {product.category?.name && (
                        <span className="pc-category">{product.category.name}</span>
                    )}
                    <h2 className="pc-name">{product.name}</h2>
                    <div className="pc-bottom">
                        <p className="pc-price">${parseFloat(product.price).toFixed(2)}</p>
                        <button
                            type="button"
                            className={`pc-cart-btn ${inBag || justAdded ? "is-added" : ""}`}
                            onClick={handleAddToCart}
                            aria-label={inBag ? `${product.name} is in your bag` : `Add ${product.name} to bag`}
                            title={inBag ? "In your bag" : "Add to bag"}
                        >
                            {inBag || justAdded ? (
                                <>
                                    <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                                    <span className="pc-cart-label">In Bag</span>
                                </>
                            ) : (
                                <>
                                    <ShoppingBag size={14} strokeWidth={2} aria-hidden="true" />
                                    <span className="pc-cart-label">Add</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </Link>
        </article>
    );
}

export default ProductCard;
