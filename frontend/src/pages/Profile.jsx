import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    User,
    Package,
    Heart,
    LogOut,
    ShoppingBag,
    ArrowLeft,
    Truck,
    Info,
    Mail,
    Copy,
    ShieldCheck,
    Store,
    AlertCircle,
    MapPin,
} from "lucide-react";
import { clearToken, getAccessToken, authFetch } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { usePageTitle } from "../utils/usePageTitle.js";
import { getWatchlist, WATCHLIST_EVENT } from "../utils/watchlist.js";
import { ProfileSkeleton } from "../components/SkeletonLoader";
import DeliveryAddressSection from "../components/DeliveryAddressSection.jsx";
import "../static/Profile.css";

const Profile = () => {
    const [profileData, setProfileData] = useState(null);
    const [orders, setOrders] = useState([]);
    const [activeTab, setActiveTab] = useState("overview");
    const [isEditing, setIsEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [resendingVerify, setResendingVerify] = useState(false);
    const [editForm, setEditForm] = useState({ username: "", email: "", phone_number: "" });
    const [errorMsg, setErrorMsg] = useState("");
    const [watchlistCount, setWatchlistCount] = useState(() => getWatchlist().length);

    const navigate = useNavigate();
    const { cartItems, clearCart } = useCart();
    const { showToast } = useToast();

    usePageTitle("My Account");

    const bagCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

    const handleLogout = () => {
        const redirectToStoreHome = Boolean(profileData?.is_seller || profileData?.is_staff);
        clearToken();
        clearCart();
        showToast("Signed out successfully.", "info");
        navigate(redirectToStoreHome ? "/" : "/login", { replace: true });
    };

    useEffect(() => {
        const fetchProfileAndOrders = async () => {
            try {
                const [profileRes, ordersRes] = await Promise.all([
                    fetch(apiUrl("/api/profile/"), {
                        method: "GET",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${getAccessToken()}`,
                        },
                    }),
                    authFetch(apiUrl("/api/orders/")),
                ]);

                if (profileRes.ok) {
                    const data = await profileRes.json();
                    setProfileData(data);
                    setEditForm({
                        username: data.username || "",
                        email: data.email || "",
                        phone_number: data.phone_number || ""
                    });
                    if (data && data.is_staff !== undefined) {
                        localStorage.setItem("is_staff", data.is_staff ? "true" : "false");
                    }
                    if (data && data.is_seller !== undefined) {
                        localStorage.setItem("is_seller", data.is_seller ? "true" : "false");
                    }
                }

                if (ordersRes.ok) {
                    const ordersData = await ordersRes.json();
                    setOrders(Array.isArray(ordersData) ? ordersData : []);
                }
            } catch (error) {
                console.error("Error fetching profile:", error);
            }
        };
        fetchProfileAndOrders();

        const syncWatchlist = () => setWatchlistCount(getWatchlist().length);
        window.addEventListener(WATCHLIST_EVENT, syncWatchlist);
        return () => window.removeEventListener(WATCHLIST_EVENT, syncWatchlist);
    }, []);

    const initials = profileData?.username?.slice(0, 2).toUpperCase() ?? "?";

    const validateEmail = (email) => {
        return String(email)
            .toLowerCase()
            .match(
                /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
            );
    };

    const handleSaveProfile = async (e) => {
        e?.preventDefault();
        setErrorMsg("");

        if (!editForm.username.trim()) {
            setErrorMsg("Username cannot be empty.");
            return;
        }

        if (!validateEmail(editForm.email)) {
            setErrorMsg("Please enter a valid email address.");
            return;
        }

        setSaving(true);
        try {
            const res = await fetch(apiUrl("/api/profile/"), {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${getAccessToken()}`,
                },
                body: JSON.stringify(editForm)
            });
            const data = await res.json();
            if (res.ok) {
                setProfileData(data);
                setIsEditing(false);
                showToast("Profile updated successfully.", "success");
            } else {
                const errText = data.error || Object.values(data).flat().join(" ") || "Failed to update profile.";
                setErrorMsg(errText);
            }
        } catch (error) {
            console.error("Error updating profile:", error);
            setErrorMsg("A network error occurred. Please try again.");
        } finally {
            setSaving(false);
        }
    };

    const handleCopySupportEmail = async () => {
        try {
            await navigator.clipboard.writeText("support@loyalkart.com");
            showToast("Copied support@loyalkart.com to clipboard.", "success");
        } catch {
            showToast("Contact us at support@loyalkart.com.", "info");
        }
    };

    const handleResendVerification = async () => {
        setResendingVerify(true);
        try {
            const res = await authFetch(apiUrl("/api/verify-email/resend/"), {
                method: "POST",
            });
            const data = await res.json();
            if (res.ok) {
                showToast(data.message || "Verification link sent to your email.", "success");
            } else {
                showToast(data.error || "Could not send verification link.", "error");
            }
        } catch {
            showToast("Network error while sending verification link.", "error");
        } finally {
            setResendingVerify(false);
        }
    };

    if (!profileData) {
        return <ProfileSkeleton />;
    }

    const isSellerOnly = Boolean(profileData.is_seller && !profileData.is_staff);

    return (
        <div className="profile-dashboard-wrap">
            <aside className="profile-sidebar">
                <div className="profile-sidebar-header">
                    <div className="profile-avatar-large">{initials}</div>
                    <div className="profile-identity">
                        <h2 className="profile-name">{profileData.username}</h2>
                        <p className="profile-email">{profileData.email}</p>
                    </div>
                    <span className="tier-badge">
                        {profileData.is_staff ? "Store Admin" : isSellerOnly ? "Seller" : "Member"}
                    </span>
                </div>

                <nav className="profile-nav" aria-label="Account sections">
                    <button
                        type="button"
                        className={`nav-btn ${activeTab === "overview" ? "active" : ""}`}
                        onClick={() => setActiveTab("overview")}
                    >
                        <User size={17} aria-hidden="true" />
                        <span>Overview</span>
                    </button>

                    {!isSellerOnly && (
                        <>
                            <button
                                type="button"
                                className={`nav-btn ${activeTab === "addresses" ? "active" : ""}`}
                                onClick={() => setActiveTab("addresses")}
                            >
                                <MapPin size={17} aria-hidden="true" />
                                <span>Delivery Addresses</span>
                            </button>

                            <button
                                type="button"
                                className={`nav-btn ${activeTab === "support" ? "active" : ""}`}
                                onClick={() => setActiveTab("support")}
                            >
                                <Package size={17} aria-hidden="true" />
                                <span>Orders &amp; Support ({orders.length})</span>
                            </button>

                            <button
                                type="button"
                                className="nav-btn"
                                onClick={() => navigate("/orders")}
                            >
                                <Truck size={17} aria-hidden="true" />
                                <span>Track Orders</span>
                            </button>

                            <button
                                type="button"
                                className="nav-btn"
                                onClick={() => navigate("/saved-items")}
                            >
                                <Heart size={17} aria-hidden="true" />
                                <span>Watchlist ({watchlistCount})</span>
                            </button>
                        </>
                    )}

                    {(profileData.is_seller || profileData.is_staff) && (
                        <button
                            type="button"
                            className="nav-btn"
                            onClick={() => navigate("/seller")}
                        >
                            <Store size={17} aria-hidden="true" />
                            <span>Seller Hub</span>
                        </button>
                    )}

                    {profileData.is_staff && (
                        <>
                            <button
                                type="button"
                                className="nav-btn"
                                onClick={() => navigate("/admin/orders")}
                            >
                                <ShieldCheck size={17} aria-hidden="true" />
                                <span>Manage Orders</span>
                            </button>
                            <button
                                type="button"
                                className="nav-btn"
                                onClick={() => navigate("/admin/add-product")}
                            >
                                <ShieldCheck size={17} aria-hidden="true" />
                                <span>Add Product</span>
                            </button>
                        </>
                    )}

                    <div className="nav-divider" />

                    <button type="button" className="nav-btn logout" onClick={handleLogout}>
                        <LogOut size={17} aria-hidden="true" />
                        <span>Sign Out</span>
                    </button>
                </nav>
            </aside>

            <div className="profile-main-content">
                <header className="profile-top-bar">
                    <div>
                        <p className="profile-kicker">ACCOUNT DASHBOARD</p>
                        <h1>
                            {activeTab === "overview"
                                ? "My Account"
                                : activeTab === "addresses"
                                  ? "Delivery Addresses"
                                  : "Orders & Support"}
                        </h1>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate(isSellerOnly ? "/seller" : "/")}
                        className="btn btn-secondary btn-sm"
                    >
                        <ArrowLeft size={15} aria-hidden="true" />
                        <span>{isSellerOnly ? "Back to Seller Hub" : "Back to Shop"}</span>
                    </button>
                </header>

                {activeTab === "overview" ? (
                    <>
                        {!isSellerOnly && (
                            <div className="profile-stats-grid">
                                <Link to="/orders" className="stat-card stat-card-link">
                                    <div className="stat-icon">
                                        <Package size={19} aria-hidden="true" />
                                    </div>
                                    <div className="stat-info">
                                        <h3>Total Orders</h3>
                                        <p>{orders.length}</p>
                                    </div>
                                </Link>

                                <Link to="/cart" className="stat-card stat-card-link">
                                    <div className="stat-icon">
                                        <ShoppingBag size={19} aria-hidden="true" />
                                    </div>
                                    <div className="stat-info">
                                        <h3>Items in Bag</h3>
                                        <p>{bagCount}</p>
                                    </div>
                                </Link>

                                <Link to="/saved-items" className="stat-card stat-card-link">
                                    <div className="stat-icon">
                                        <Heart size={19} aria-hidden="true" />
                                    </div>
                                    <div className="stat-info">
                                        <h3>Saved Items</h3>
                                        <p>{watchlistCount}</p>
                                    </div>
                                </Link>
                            </div>
                        )}

                        <div className="profile-content-grid">
                            <section className="profile-section">
                                <div className="section-header">
                                    <h2>Personal Information</h2>
                                    {isEditing ? (
                                        <div className="profile-edit-actions">
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                onClick={() => {
                                                    setIsEditing(false);
                                                    setErrorMsg("");
                                                    setEditForm({
                                                        username: profileData.username || "",
                                                        email: profileData.email || "",
                                                        phone_number: profileData.phone_number || ""
                                                    });
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                onClick={handleSaveProfile}
                                                disabled={saving}
                                            >
                                                {saving ? "Saving…" : "Save Changes"}
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => setIsEditing(true)}
                                        >
                                            Edit Profile
                                        </button>
                                    )}
                                </div>

                                {errorMsg && (
                                    <div className="status-banner error profile-error-banner" role="alert">
                                        <AlertCircle size={16} aria-hidden="true" />
                                        <span>{errorMsg}</span>
                                    </div>
                                )}

                                <form className="info-grid" onSubmit={handleSaveProfile}>
                                    <div className="info-item">
                                        <label htmlFor="profile-username">Username</label>
                                        {isEditing ? (
                                            <input
                                                id="profile-username"
                                                type="text"
                                                value={editForm.username}
                                                onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                                                className="field-input"
                                            />
                                        ) : (
                                            <span>{profileData.username}</span>
                                        )}
                                    </div>

                                    <div className="info-item">
                                        <label htmlFor="profile-email">Email Address</label>
                                        {isEditing ? (
                                            <input
                                                id="profile-email"
                                                type="email"
                                                value={editForm.email}
                                                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                                className="field-input"
                                            />
                                        ) : (
                                            <div className="profile-email-verify-row">
                                                <span>{profileData.email}</span>
                                                <span
                                                    className={`email-verify-pill ${
                                                        profileData.email_verified ? "is-verified" : "is-unverified"
                                                    }`}
                                                >
                                                    {profileData.email_verified ? "Verified" : "Unverified"}
                                                </span>
                                                {!profileData.email_verified && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={handleResendVerification}
                                                        disabled={resendingVerify}
                                                    >
                                                        {resendingVerify ? "Sending…" : "Verify Email"}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="info-item">
                                        <label htmlFor="profile-phone">Phone Number</label>
                                        {isEditing ? (
                                            <input
                                                id="profile-phone"
                                                type="tel"
                                                value={editForm.phone_number}
                                                onChange={(e) => setEditForm({ ...editForm, phone_number: e.target.value })}
                                                placeholder="Enter phone number"
                                                className="field-input"
                                            />
                                        ) : (
                                            <span className={profileData.phone_number ? "" : "empty-state"}>
                                                {profileData.phone_number || "Not provided"}
                                            </span>
                                        )}
                                    </div>
                                </form>
                            </section>

                            <section className="profile-section">
                                <div className="section-header">
                                    <h2>Quick Destinations</h2>
                                </div>
                                <div className="quick-action-grid-modern">
                                    <Link to="/orders" className="modern-action-card">
                                        <div className="card-icon">
                                            <Truck size={18} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <strong>Track My Orders</strong>
                                            <span>{orders.length} {orders.length === 1 ? "order" : "orders"} in history</span>
                                        </div>
                                    </Link>

                                    <Link to="/saved-items" className="modern-action-card">
                                        <div className="card-icon">
                                            <Heart size={18} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <strong>Saved Watchlist</strong>
                                            <span>{watchlistCount} {watchlistCount === 1 ? "item" : "items"} saved</span>
                                        </div>
                                    </Link>

                                    <Link to="/cart" className="modern-action-card">
                                        <div className="card-icon">
                                            <ShoppingBag size={18} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <strong>Shopping Bag</strong>
                                            <span>{bagCount} {bagCount === 1 ? "item" : "items"} ready</span>
                                        </div>
                                    </Link>

                                    <Link to="/about" className="modern-action-card">
                                        <div className="card-icon">
                                            <Info size={18} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <strong>About LoyalKart</strong>
                                            <span>Our story &amp; standards</span>
                                        </div>
                                    </Link>
                                </div>
                            </section>
                        </div>
                    </>
                ) : activeTab === "addresses" ? (
                    <section className="profile-section">
                        <DeliveryAddressSection />
                    </section>
                ) : (
                    <div className="profile-content-grid">
                        <section className="profile-section">
                            <div className="section-header">
                                <h2>Recent Orders</h2>
                                <Link to="/orders" className="btn btn-secondary btn-sm">
                                    View All
                                </Link>
                            </div>
                            {orders.length === 0 ? (
                                <p className="profile-support-copy">
                                    You haven&apos;t placed any orders yet. Once you place an order, you can track every shipment step here.
                                </p>
                            ) : (
                                <div className="quick-action-grid-modern">
                                    {orders.slice(0, 4).map((order) => (
                                        <Link key={order.id} to={`/orders/${order.id}`} className="modern-action-card">
                                            <div className="card-icon">
                                                <Package size={18} aria-hidden="true" />
                                            </div>
                                            <div>
                                                <strong>Order #{order.id} &middot; {order.status_label}</strong>
                                                <span>
                                                    {order.tracking_number} &middot; ₹{parseFloat(order.total_amount).toFixed(2)}
                                                </span>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section className="profile-section">
                            <div className="section-header">
                                <h2>Customer Support</h2>
                            </div>
                            <p className="profile-support-copy">
                                Status updates for your orders appear automatically in your notification bell and are also sent to <strong>{profileData.email}</strong> when configured.
                            </p>
                            <div className="profile-support-actions">
                                <button type="button" className="btn btn-secondary" onClick={handleCopySupportEmail}>
                                    <Copy size={15} aria-hidden="true" />
                                    <span>Copy support@loyalkart.com</span>
                                </button>
                                <a href="mailto:support@loyalkart.com" className="btn btn-primary">
                                    <Mail size={15} aria-hidden="true" />
                                    <span>Email Support</span>
                                </a>
                            </div>
                        </section>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Profile;
