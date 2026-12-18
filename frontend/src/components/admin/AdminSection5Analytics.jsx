import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, TrendingUp } from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const formatIsoDate = (dateObj) => dateObj.toISOString().slice(0, 10);

const AdminSection5Analytics = () => {
    const { showToast } = useToast();
    const today = useMemo(() => new Date(), []);
    const [startDate, setStartDate] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() - 29);
        return formatIsoDate(d);
    });
    const [endDate, setEndDate] = useState(() => formatIsoDate(today));
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);

    const loadAnalytics = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (startDate) params.set("start_date", startDate);
            if (endDate) params.set("end_date", endDate);
            const res = await authFetch(apiUrl(`/api/admin/analytics/?${params.toString()}`));
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Unable to load analytics.");
            }
            setReport(data);
        } catch (err) {
            showToast(err.message || "Error fetching analytics.", "error");
        } finally {
            setLoading(false);
        }
    }, [startDate, endDate, showToast]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadAnalytics();
        });
        return () => {
            active = false;
        };
    }, [loadAnalytics]);

    const handleDownloadCsv = async () => {
        setExporting(true);
        try {
            const params = new URLSearchParams();
            if (startDate) params.set("start_date", startDate);
            if (endDate) params.set("end_date", endDate);
            const res = await authFetch(apiUrl(`/api/admin/analytics/export/?${params.toString()}`));
            if (!res.ok) {
                throw new Error("CSV export failed.");
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `loyalkart-tax-report-${startDate}-to-${endDate}.csv`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
            showToast("Tax & Financial CSV downloaded.", "success");
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            setExporting(false);
        }
    };

    const summary = report?.summary || {};
    const dailySeries = report?.daily_series || [];
    const maxDailyRevenue = Math.max(1, ...dailySeries.map((d) => Number(d.revenue || 0)));

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 5</p>
                    <h2>Analytics &amp; Reporting</h2>
                    <p>Monitor total revenue, net profit, AOV, conversion rates, top-selling/slow-moving/most-viewed products, and download GST/VAT tax reports.</p>
                </div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="btn-admin-primary"
                        onClick={handleDownloadCsv}
                        disabled={exporting}
                    >
                        <Download size={16} aria-hidden="true" />
                        <span>{exporting ? "Exporting..." : "Export Tax & Sales CSV"}</span>
                    </button>
                </div>
            </div>

            <div className="admin-toolbar">
                <div className="admin-date-range">
                    <label>
                        <span>From</span>
                        <input
                            type="date"
                            className="field-input"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                        />
                    </label>
                    <label>
                        <span>To</span>
                        <input
                            type="date"
                            className="field-input"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                        />
                    </label>
                    <button type="button" className="btn-admin-ghost" onClick={loadAnalytics}>
                        Apply Range
                    </button>
                </div>
            </div>

            {loading || !report ? (
                <div className="admin-loading-box">Generating financial metrics...</div>
            ) : (
                <>
                    <div className="admin-kpi-row">
                        <div className="admin-kpi-card">
                            <span className="admin-kpi-label">Total Revenue</span>
                            <strong className="admin-kpi-value">₹{summary.total_revenue}</strong>
                            <small className="admin-muted-text">{summary.total_orders} orders in range</small>
                        </div>
                        <div className="admin-kpi-card">
                            <span className="admin-kpi-label">Est. Net Profit</span>
                            <strong className="admin-kpi-value">₹{summary.net_profit}</strong>
                            <small className="admin-muted-text">After COGS &amp; tax</small>
                        </div>
                        <div className="admin-kpi-card">
                            <span className="admin-kpi-label">Avg Order Value</span>
                            <strong className="admin-kpi-value">₹{summary.average_order_value}</strong>
                            <small className="admin-muted-text">Tax rate: {summary.tax_rate_percent}%</small>
                        </div>
                        <div className="admin-kpi-card">
                            <span className="admin-kpi-label">Conversion &amp; Tax</span>
                            <strong className="admin-kpi-value">{summary.conversion_rate}%</strong>
                            <small className="admin-muted-text">Tax collected: ₹{summary.tax_collected}</small>
                        </div>
                    </div>

                    <div className="admin-card admin-chart-card">
                        <div className="admin-card-head">
                            <h3>
                                <TrendingUp size={16} aria-hidden="true" /> Daily Revenue Trend
                            </h3>
                            <span className="admin-muted-text">{dailySeries.length} active billing days</span>
                        </div>
                        {dailySeries.length === 0 ? (
                            <p className="admin-muted-text">No non-cancelled orders within this date range.</p>
                        ) : (
                            <div className="admin-bar-chart">
                                {dailySeries.map((day) => {
                                    const pct = Math.max(8, Math.round((Number(day.revenue) / maxDailyRevenue) * 100));
                                    return (
                                        <div key={day.day} className="admin-bar-col">
                                            <div className="admin-bar-value">₹{Number(day.revenue).toFixed(0)}</div>
                                            <div className="admin-bar-track">
                                                <div className="admin-bar-fill" style={{ height: `${pct}%` }} />
                                            </div>
                                            <div className="admin-bar-label">{day.day.slice(5)}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="admin-three-col-grid">
                        <div className="admin-card admin-table-card">
                            <h3 className="admin-card-title">Top-Selling Products</h3>
                            <ul className="admin-metric-list">
                                {(report.top_products || []).map((item) => (
                                    <li key={item.product_id}>
                                        <div>
                                            <strong>{item.product__name}</strong>
                                            <small className="admin-muted-text"> · {item.units_sold} sold</small>
                                        </div>
                                        <strong>₹{Number(item.revenue || 0).toFixed(2)}</strong>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="admin-card admin-table-card">
                            <h3 className="admin-card-title">Slow-Moving Stock</h3>
                            <ul className="admin-metric-list">
                                {(report.slow_moving_products || []).map((p) => (
                                    <li key={p.id}>
                                        <div>
                                            <strong>{p.name}</strong>
                                            <small className="admin-muted-text"> · {p.units_sold} sold</small>
                                        </div>
                                        <span className="admin-pill is-warning">{p.stock} left</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="admin-card admin-table-card">
                            <h3 className="admin-card-title">Most-Viewed Items</h3>
                            <ul className="admin-metric-list">
                                {(report.most_viewed_products || []).map((p) => (
                                    <li key={p.id}>
                                        <strong>{p.name}</strong>
                                        <span className="admin-pill is-info">{p.views_count} views</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default AdminSection5Analytics;
