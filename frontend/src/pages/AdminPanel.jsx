import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
    Package,
    Truck,
    Users,
    Megaphone,
    BarChart3,
    Settings,
    ShieldOff,
} from "lucide-react";
import { getAdminPermissions } from "../utils/auth";
import { usePageTitle } from "../utils/usePageTitle";
import AdminSection1Products from "../components/admin/AdminSection1Products";
import AdminSection2Orders from "../components/admin/AdminSection2Orders";
import AdminSection3Customers from "../components/admin/AdminSection3Customers";
import AdminSection4Marketing from "../components/admin/AdminSection4Marketing";
import AdminSection5Analytics from "../components/admin/AdminSection5Analytics";
import AdminSection6Settings from "../components/admin/AdminSection6Settings";
import "../static/AdminPanel.css";

const ADMIN_SECTIONS = [
    {
        id: "products",
        number: "1",
        label: "Product & Inventory",
        shortLabel: "Products",
        permKey: "can_manage_products",
        icon: Package,
        Component: AdminSection1Products,
    },
    {
        id: "orders",
        number: "2",
        label: "Order & Fulfillment",
        shortLabel: "Orders",
        permKey: "can_manage_orders",
        icon: Truck,
        Component: AdminSection2Orders,
    },
    {
        id: "customers",
        number: "3",
        label: "Customer Management",
        shortLabel: "CRM",
        permKey: "can_manage_customers",
        icon: Users,
        Component: AdminSection3Customers,
    },
    {
        id: "marketing",
        number: "4",
        label: "Sales & Marketing",
        shortLabel: "Marketing",
        permKey: "can_manage_marketing",
        icon: Megaphone,
        Component: AdminSection4Marketing,
    },
    {
        id: "analytics",
        number: "5",
        label: "Analytics & Reporting",
        shortLabel: "Analytics",
        permKey: "can_view_analytics",
        icon: BarChart3,
        Component: AdminSection5Analytics,
    },
    {
        id: "settings",
        number: "6",
        label: "Website & Settings",
        shortLabel: "Settings",
        permKey: "can_manage_settings",
        icon: Settings,
        Component: AdminSection6Settings,
    },
];

const AdminPanel = ({ defaultSection = "" }) => {
    const [searchParams, setSearchParams] = useSearchParams();
    usePageTitle("Admin Control Center");

    const permissions = getAdminPermissions();

    const allowedSections = useMemo(
        () => ADMIN_SECTIONS.filter((sec) => Boolean(permissions?.[sec.permKey])),
        [permissions]
    );

    const requestedSectionId = searchParams.get("section") || defaultSection;
    const requestedSection = ADMIN_SECTIONS.find((s) => s.id === requestedSectionId);
    const activeSection =
        requestedSection ||
        allowedSections[0] ||
        ADMIN_SECTIONS[0];

    const isAuthorizedForActive = Boolean(permissions?.[activeSection.permKey]);
    const ActiveComponent = activeSection.Component;

    const handleSelectSection = (sectionId) => {
        setSearchParams({ section: sectionId });
    };

    return (
        <div className="admin-panel-wrapper">
            <div className="admin-panel-container">
                <header className="admin-panel-topbar no-print">
                    <div>
                        <p className="admin-panel-eyebrow">LOYALKART OPERATIONS</p>
                        <h1>Admin Control Center</h1>
                    </div>
                    <span className="admin-role-badge">
                        {permissions?.role_label || "Store Administrator"}
                    </span>
                </header>

                <div className="admin-panel-shell">
                    <aside className="admin-sidebar no-print" aria-label="Admin Sections">
                        <nav className="admin-nav-list">
                            {allowedSections.length === 0 ? (
                                <p className="admin-muted-text">No sections assigned to this staff account.</p>
                            ) : (
                                allowedSections.map((sec) => {
                                    const Icon = sec.icon;
                                    const isActive = activeSection.id === sec.id;
                                    return (
                                        <button
                                            key={sec.id}
                                            type="button"
                                            className={`admin-nav-item ${isActive ? "is-active" : ""}`}
                                            onClick={() => handleSelectSection(sec.id)}
                                            aria-current={isActive ? "page" : undefined}
                                        >
                                            <span className="admin-nav-num">{sec.number}</span>
                                            <Icon size={17} aria-hidden="true" />
                                            <span className="admin-nav-label">{sec.label}</span>
                                        </button>
                                    );
                                })
                            )}
                        </nav>
                    </aside>

                    <section className="admin-main-stage">
                        {isAuthorizedForActive ? (
                            <ActiveComponent />
                        ) : (
                            <div className="admin-card admin-restricted-box">
                                <ShieldOff size={32} aria-hidden="true" />
                                <h2>Access Restricted</h2>
                                <p>
                                    Your staff account ({permissions?.role_label || "Sub-Admin"}) does not have
                                    permission to view <strong>{activeSection.label}</strong>.
                                </p>
                                {allowedSections.length > 0 && (
                                    <button
                                        type="button"
                                        className="btn-admin-primary"
                                        onClick={() => handleSelectSection(allowedSections[0].id)}
                                    >
                                        Go to {allowedSections[0].label}
                                    </button>
                                )}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
};

export default AdminPanel;
