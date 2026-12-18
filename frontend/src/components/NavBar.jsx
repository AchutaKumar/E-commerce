import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import useSWR from "swr";
import {
    Search,
    ShoppingBag,
    User,
    X,
    ArrowLeft,
    LogOut,
    ShieldCheck,
    Bell,
    CheckCheck,
    Package,
} from "lucide-react";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useNotifications } from "../context/NotificationContext.jsx";
import { clearToken, isAuthenticated, isAdminUser, isSellerUser } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { getWatchlist, WATCHLIST_EVENT } from "../utils/watchlist.js";
import "../static/NavBar.css";

const configFetcher = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const formatShortTime = (iso) => {
    if (!iso) return "";
    try {
        return new Date(iso).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
        });
    } catch {
        return "";
    }
};

const NavBar = () => {
    const { cartItems, clearCart } = useCart();
    const { showToast } = useToast();
    const { notifications, unreadCount, markAsRead, markAllRead } = useNotifications();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const urlQuery = searchParams.get("q") || "";
    const sellerTab = searchParams.get("tab") || "products";

    const [searchQuery, setSearchQuery] = useState(urlQuery);
    const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
    const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
    const [isNotifOpen, setIsNotifOpen] = useState(false);
    const [watchlistCount, setWatchlistCount] = useState(() => getWatchlist().length);
    const { data: storeConfig } = useSWR(apiUrl("/api/store-config/"), configFetcher);
    const searchInputRef = useRef(null);
    const notifRef = useRef(null);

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

    useEffect(() => {
        if (!isNotifOpen) return;
        const handleClickOutside = (e) => {
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setIsNotifOpen(false);
            }
        };
        const handleEscape = (e) => {
            if (e.key === "Escape") setIsNotifOpen(false);
        };
        const handleRouteChange = () => {
            setIsNotifOpen(false);
        };
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleEscape);
        window.addEventListener("hashchange", handleRouteChange);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEscape);
            window.removeEventListener("hashchange", handleRouteChange);
        };
    }, [isNotifOpen]);

    const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0);
    const isLoggedIn = isAuthenticated();
    const isAdmin = isAdminUser();
    const isSeller = isSellerUser();
    const isAdminOnly = isLoggedIn && isAdmin;
    const isSellerOnly = isLoggedIn && isSeller && !isAdmin;
    const isRestrictedWorkspace = isAdminOnly || isSellerOnly;

    const handleLogout = () => {
        const redirectToStoreHome = isAdmin || isSeller;
        clearToken();
        clearCart();
        setIsNotifOpen(false);
        showToast("Signed out successfully.", "info");
        navigate(redirectToStoreHome ? "/" : "/login", { replace: true });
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

    const handleNotificationClick = async (notif) => {
        if (!notif.is_read) {
            await markAsRead(notif.id);
        }
        setIsNotifOpen(false);
        navigate(`/orders/${notif.order_id}`);
    };

    return (
        <header className="navbar-wrapper">
            <div className="announcement-bar">
                <p>
                    {isAdminOnly
                        ? "LoyalKart Admin Workspace · Store Operations & Control Center"
                        : isSellerOnly
                            ? "LoyalKart Seller Center · Manage your catalog, stock levels, and buyer dispatch"
                            : storeConfig?.announcement_text ||
                              "Complimentary standard shipping on orders over $50 · 30-day easy returns"}
                </p>
            </div>
            <nav className="navbar" aria-label="Primary">
                <Link
                    to={isAdminOnly ? "/admin" : isSellerOnly ? "/seller" : "/"}
                    className="navbar-logo"
                    aria-label={isAdminOnly ? "LoyalKart Admin Workspace" : isSellerOnly ? "LoyalKart Seller Center" : "LoyalKart Home"}
                >
                    <span className="navbar-logo-mark" aria-hidden="true">LK</span>
                    <span>LoyalKart</span>
                </Link>

                {isAdminOnly ? (
                    <div className="navbar-links" aria-label="Admin workspace navigation">
                        <Link
                            to="/admin"
                            className={`navbar-link${location.pathname.startsWith("/admin") ? " active" : ""}`}
                        >
                            <ShieldCheck size={15} aria-hidden="true" />
                            <span>Admin Workspace</span>
                        </Link>
                    </div>
                ) : isSellerOnly ? (
                    <div className="navbar-links" aria-label="Seller workspace navigation">
                        <Link
                            to="/seller"
                            className={`navbar-link${
                                location.pathname === "/seller" && sellerTab === "products" ? " active" : ""
                            }`}
                        >
                            My Products
                        </Link>
                        <Link
                            to="/seller?tab=upload"
                            className={`navbar-link${
                                location.pathname === "/seller" && sellerTab === "upload" ? " active" : ""
                            }`}
                        >
                            Upload Product
                        </Link>
                        <Link
                            to="/seller?tab=orders"
                            className={`navbar-link${
                                location.pathname === "/seller" && sellerTab === "orders" ? " active" : ""
                            }`}
                        >
                            Customer Orders
                        </Link>
                    </div>
                ) : (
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
                        {isLoggedIn && (
                            <NavLink to="/orders" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                                Orders
                            </NavLink>
                        )}
                        <NavLink to="/shipping-info" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                            Shipping
                        </NavLink>
                        <NavLink to="/about" className={({ isActive }) => `navbar-link${isActive ? " active" : ""}`}>
                            About
                        </NavLink>
                    </div>
                )}

                {!isRestrictedWorkspace && (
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
                )}

                <div className="navbar-right">
                    {!isRestrictedWorkspace && (
                        <button
                            type="button"
                            className="navbar-icon-btn mobile-search-toggle"
                            onClick={() => setIsMobileSearchOpen(true)}
                            aria-label="Open search"
                        >
                            <Search size={18} />
                        </button>
                    )}

                    {isLoggedIn ? (
                        <>
                            {!isRestrictedWorkspace && (
                                <div className="navbar-notif-wrap" ref={notifRef}>
                                <button
                                    type="button"
                                    className={`navbar-icon-btn ${isNotifOpen ? "is-open" : ""}`}
                                    onClick={() => setIsNotifOpen((prev) => !prev)}
                                    aria-label={`Order notifications, ${unreadCount} unread`}
                                    aria-expanded={isNotifOpen}
                                    title="Order Status Notifications"
                                >
                                    <Bell size={18} />
                                    {unreadCount > 0 && (
                                        <span className="navbar-cart-badge">{unreadCount}</span>
                                    )}
                                </button>

                                {isNotifOpen && (
                                    <div className="notif-dropdown" role="dialog" aria-label="Order status notifications">
                                        <div className="notif-dropdown-header">
                                            <strong>Order Updates</strong>
                                            {unreadCount > 0 && (
                                                <button
                                                    type="button"
                                                    className="notif-mark-all-btn"
                                                    onClick={markAllRead}
                                                >
                                                    <CheckCheck size={14} aria-hidden="true" />
                                                    <span>Mark all read</span>
                                                </button>
                                            )}
                                        </div>

                                        {notifications.length === 0 ? (
                                            <div className="notif-empty-state">
                                                <Package size={22} aria-hidden="true" />
                                                <p>No order status notifications yet.</p>
                                            </div>
                                        ) : (
                                            <ul className="notif-list">
                                                {notifications.slice(0, 8).map((notif) => (
                                                    <li key={notif.id}>
                                                        <button
                                                            type="button"
                                                            className={`notif-item-btn ${!notif.is_read ? "is-unread" : ""}`}
                                                            onClick={() => handleNotificationClick(notif)}
                                                        >
                                                            <div className="notif-item-top">
                                                                <strong>{notif.title}</strong>
                                                                {!notif.is_read && <span className="notif-unread-dot" aria-label="Unread" />}
                                                            </div>
                                                            <p>{notif.message}</p>
                                                            <span className="notif-item-time">{formatShortTime(notif.created_at)}</span>
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}

                                        <div className="notif-dropdown-footer">
                                            <Link to="/orders" onClick={() => setIsNotifOpen(false)}>
                                                View all orders &amp; tracking &rarr;
                                            </Link>
                                        </div>
                                    </div>
                                )}
                                </div>
                            )}

                            {!isRestrictedWorkspace && (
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
                            )}

                            {!isAdminOnly && (
                                <>
                                    <div className="navbar-divider" aria-hidden="true" />

                                    <Link
                                        to="/profile"
                                        className="navbar-avatar"
                                        aria-label="My Account Profile"
                                        title="My Account"
                                    >
                                        <User size={17} />
                                    </Link>
                                </>
                            )}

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
