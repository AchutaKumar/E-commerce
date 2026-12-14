import '../static/SkeletonLoader.css';

export const ProductCardSkeleton = () => {
    return (
        <div className="skeleton-card" aria-hidden="true">
            <div className="skeleton-box skeleton-image" />
            <div className="skeleton-box skeleton-text tiny" />
            <div className="skeleton-box skeleton-text" />
            <div className="skeleton-box skeleton-text short" />
            <div className="skeleton-card-footer">
                <div className="skeleton-box skeleton-price" />
                <div className="skeleton-box skeleton-btn-sq" />
            </div>
        </div>
    );
};

export const ProductListSkeleton = ({ count = 8 }) => {
    return (
        <>
            {Array.from({ length: count }).map((_, index) => (
                <ProductCardSkeleton key={index} />
            ))}
        </>
    );
};

export const ProductDetailSkeleton = () => {
    return (
        <div className="skeleton-detail-container" aria-hidden="true">
            <div className="skeleton-box skeleton-detail-image-wrapper" />
            <div className="skeleton-detail-info">
                <div className="skeleton-box skeleton-detail-category" />
                <div className="skeleton-box skeleton-detail-title" />
                <div className="skeleton-box skeleton-detail-price" />
                <div className="skeleton-box skeleton-detail-desc" />
                <div className="skeleton-box skeleton-detail-specs" />
                <div className="skeleton-detail-actions">
                    <div className="skeleton-box skeleton-detail-qty" />
                    <div className="skeleton-box skeleton-detail-btn" />
                    <div className="skeleton-box skeleton-detail-btn" />
                </div>
            </div>
        </div>
    );
};

export const ProfileSkeleton = () => {
    return (
        <div className="profile-dashboard-wrap" aria-hidden="true">
            <aside className="profile-sidebar">
                <div className="skeleton-sidebar-block">
                    <div className="skeleton-box skeleton-avatar-circle" />
                    <div className="skeleton-box skeleton-text medium" />
                    <div className="skeleton-box skeleton-text short" />
                </div>
            </aside>

            <main className="profile-main-content">
                <header className="profile-top-bar">
                    <div className="skeleton-box skeleton-heading" />
                </header>

                <div className="profile-stats-grid">
                    <div className="skeleton-box skeleton-stat-box" />
                    <div className="skeleton-box skeleton-stat-box" />
                    <div className="skeleton-box skeleton-stat-box" />
                </div>

                <div className="profile-content-grid">
                    <div className="skeleton-box skeleton-panel-box" />
                    <div className="skeleton-box skeleton-panel-box" />
                </div>
            </main>
        </div>
    );
};
