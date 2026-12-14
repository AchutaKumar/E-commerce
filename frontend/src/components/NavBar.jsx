import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useNavigate, useSearchParams } from "react-router-dom";
import { Search, ShoppingBag, User, X, ArrowLeft, LogOut, ShieldCheck } from "lucide-react";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { clearToken, isAuthenticated, isAdminUser } from "../utils/auth.js";
import { getWatchlist, WATCHLIST_EVENT } from "../utils/watchlist.js";
import "../static/NavBar.css";

const NavBar = () => {
    const { cartItems, clearCart } = useCart();
    const { showToast } = useToast();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const urlQuery = searchParams.get("q") || "";

    const [searchQuery, setSearchQuery] = useState(urlQuery);
    const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
    const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
    const [watchlistCount, setWatchlistCount] = useState(() => getWatchlist().length);
    const searchInputRef = useRef(null);

    if (urlQuery !== prevUrlQuery) {
        setPrevUrlQuery(urlQuery);
        setSearchQuery(urlQuery);
    }

    useEffect(() => {
        if (isMobileSearchOpen && searchInputRef.current) {
            searchInputRef.current.focus();
        }
    }, [isMobileSearchOpen]);

    useEffect(() => {
        const syncWatchlist = () => setWatchlistCount(getWatchlist().length);
        window.addEventListener(WATCHLIST_EVENT, syncWatchlist);
        window.addEventListener("storage", syncWatchlist);
        return () => {
            window.removeEventListener(WATCHLIST_EVENT, syncWatchlist);
            window.removeEventListener("storage", syncWatchlist);
        };
    }, []);

    const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0);
    const isLoggedIn = isAuthenticated();
    const isAdmin = isAdminUser();

    const handleLogout = () => {
        clearToken();
        clearCart();
        showToast("Signed out successfully.", "info");
        navigate("/login");
    };

    const handleSearch = (e) => {
        e.preventDefault();
        const trimmed = searchQuery.trim();
        if (trimmed) {
            navigate(`/?q=${encodeURIComponent(trimmed)}`);
        } else {
            navigate("/");
        }
        setIsMobileSearchOpen(false);
    };

    const handleClearSearch = () => {
        setSearchQuery("");
        if (urlQuery) {
            navigate("/");
        }
        searchInputRef.current?.focus();
    };

    return (
        <header className="navbar-wrapper">
            <div className="announcement-bar">
                <p>Complimentary standard shipping on orders over $50 &middot; 30-day easy returns</p>
            </div>
            <nav className="navbar" aria-label="Primary">
                <Link to="/" className="navbar-logo" aria-label="LoyalKart Home">
                    <span className="navbar-logo-mark" aria-hidden="true">LK</span>
                    <span>LoyalKart</span>
                </Link>

                <div className="navbar-links" aria-label="Main navigation">
                    <NavLink to="/" end className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                        Shop
                    </NavLink>
                    <NavLink to="/saved-items" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                        <span>Saved</span>
                        {watchlistCount > 0 && (
                            <span className="navbar-link-count" aria-label={`${watchlistCount} saved items`}>
                                {watchlistCount}
                            </span>
                        )}
                    </NavLink>
                    <NavLink to="/shipping-info" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                        Shipping
                    </NavLink>
                    <NavLink to="/about" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                        About
                    </NavLink>
                </div>

                <form
                    className={`navbar-search ${isMobileSearchOpen ? "mobile-open" : ""}`}
                    onSubmit={handleSearch}
                    role="search"
                >
                    <button
                        type="button"
                        className="navbar-search-btn search-back-btn"
                        onClick={() => setIsMobileSearchOpen(false)}
                        aria-label="Close search"
                    >
                        <ArrowLeft size={18} />
                    </button>

                    <Search className="navbar-search-lead-icon" size={16} aria-hidden="true" />

                    <input
                        ref={searchInputRef}
                        type="search"
                        placeholder="Search products…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Escape") setIsMobileSearchOpen(false);
                        }}
                        className="navbar-search-input"
                        aria-label="Search products"
                    />

                    {searchQuery && (
                        <button
                            type="button"
                            className="navbar-search-btn search-clear-btn"
                            onClick={handleClearSearch}
                            aria-label="Clear search"
                        >
                            <X size={15} />
                        </button>
                    )}

                    <button type="submit" className="navbar-search-btn search-submit-btn" aria-label="Submit search">
                        <span>Search</span>
                    </button>
                </form>

                <div className="navbar-right">
                    <button
                        type="button"
                        className="navbar-icon-btn mobile-search-toggle"
                        onClick={() => setIsMobileSearchOpen(true)}
                        aria-label="Open search"
                    >
                        <Search size={18} />
                    </button>

                    {isLoggedIn ? (
                        <>
                            <Link
                                to="/cart"
                                className="navbar-icon-btn navbar-cart"
                                aria-label={`Shopping bag, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
                                title="Shopping Bag"
                            >
                                <ShoppingBag size={18} />
                                {cartCount > 0 && (
                                    <span className="navbar-cart-badge">{cartCount}</span>
                                )}
                            </Link>

                            {isAdmin && (
                                <Link
                                    to="/admin/add-product"
                                    className="navbar-btn-ghost navbar-admin-link"
                                    title="Admin Inventory"
                                >
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    <span>Admin</span>
                                </Link>
                            )}

                            <div className="navbar-divider" aria-hidden="true" />

                            <Link
                                to="/profile"
                                className="navbar-avatar"
                                aria-label="My Account Profile"
                                title="My Account"
                            >
                                <User size={17} />
                            </Link>

                            <button
                                type="button"
                                onClick={handleLogout}
                                className="navbar-logout"
                                aria-label="Sign out"
                            >
                                <LogOut size={14} className="navbar-logout-icon" aria-hidden="true" />
                                <span>Sign out</span>
                            </button>
                        </>
                    ) : (
                        <>
                            <Link to="/login" className="navbar-btn-ghost">
                                Sign in
                            </Link>
                            <Link to="/register" className="navbar-btn-primary">
                                Register
                            </Link>
                        </>
                    )}
                </div>
            </nav>
        </header>
    );
};

export default NavBar;
