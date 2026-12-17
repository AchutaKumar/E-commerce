import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import { apiUrl } from "../utils/api";
import { getPostLoginRoute, saveToken } from "../utils/auth";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const ResetPassword = () => {
    const { uid, token } = useParams();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { refreshNotifications } = useNotifications();
    const [redirectTarget, setRedirectTarget] = useState("/");

    usePageTitle("Reset Password");

    const [form, setForm] = useState({
        new_password: "",
        confirm_password: "",
    });
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [completed, setCompleted] = useState(false);

    const hasLength = form.new_password.length >= 8;
    const hasLetterAndNumber = /[A-Za-z]/.test(form.new_password) && /[0-9]/.test(form.new_password);
    const matchesConfirm =
        form.confirm_password.length > 0 && form.new_password === form.confirm_password;

    useEffect(() => {
        if (!completed) return;
        const timer = setTimeout(() => {
            navigate(redirectTarget, { replace: true });
        }, 1200);
        return () => clearTimeout(timer);
    }, [completed, navigate, redirectTarget]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");

        if (!hasLength) {
            setError("Password must be at least 8 characters long.");
            return;
        }
        if (form.new_password !== form.confirm_password) {
            setError("Passwords do not match.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch(apiUrl("/api/password-reset/confirm/"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    uid,
                    token,
                    new_password: form.new_password,
                    confirm_password: form.confirm_password,
                }),
            });
            const data = await res.json();
            if (res.ok) {
                if (data.access) {
                    saveToken(data);
                    refreshNotifications({ announceNew: false });
                }
                const target = getPostLoginRoute(data);
                setRedirectTarget(target);
                setCompleted(true);
                showToast("Password updated! Signed in automatically.", "success");
            } else {
                const detail =
                    data.error ||
                    data.new_password?.join(" ") ||
                    data.confirm_password ||
                    data.token ||
                    "This reset link is invalid or has expired.";
                setError(Array.isArray(detail) ? detail.join(" ") : String(detail));
            }
        } catch {
            setError("Unable to reach the server. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page-wrap">
            <div className="login-image-side">
                <div className="login-image-content">
                    <span className="auth-kicker">SECURITY RESET</span>
                    <h1>LoyalKart</h1>
                    <p>Choose a strong new password to regain access to your account safely.</p>
                </div>
            </div>

            <div className="login-form-side">
                <div className="login-form-container">
                    <div className="login-header">
                        <h2>Set new password</h2>
                        <p>Create a strong password you don&apos;t use elsewhere.</p>
                    </div>

                    {completed ? (
                        <div className="auth-success-box" role="status">
                            <div className="auth-success-icon">
                                <CheckCircle2 size={24} aria-hidden="true" />
                            </div>
                            <h3>Password updated</h3>
                            <p>Your password has been reset and you are signed in automatically. Redirecting…</p>
                            <div className="auth-success-actions">
                                <Link to={redirectTarget} className="btn btn-primary btn-full">
                                    Continue to LoyalKart
                                </Link>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="login-form">
                            <div className="field-group">
                                <label htmlFor="new_password" className="field-label">New Password</label>
                                <div className="password-field-wrap">
                                    <input
                                        type={showNew ? "text" : "password"}
                                        id="new_password"
                                        name="new_password"
                                        autoComplete="new-password"
                                        placeholder="At least 8 characters"
                                        value={form.new_password}
                                        onChange={(e) => setForm((prev) => ({ ...prev, new_password: e.target.value }))}
                                        required
                                        className="field-input password-input"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNew((s) => !s)}
                                        aria-label={showNew ? "Hide new password" : "Show new password"}
                                        className="password-toggle-btn"
                                    >
                                        {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>

                            <div className="field-group">
                                <label htmlFor="confirm_password" className="field-label">Confirm New Password</label>
                                <div className="password-field-wrap">
                                    <input
                                        type={showConfirm ? "text" : "password"}
                                        id="confirm_password"
                                        name="confirm_password"
                                        autoComplete="new-password"
                                        placeholder="Re-enter your new password"
                                        value={form.confirm_password}
                                        onChange={(e) => setForm((prev) => ({ ...prev, confirm_password: e.target.value }))}
                                        required
                                        className="field-input password-input"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirm((s) => !s)}
                                        aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                                        className="password-toggle-btn"
                                    >
                                        {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>

                            <ul className="password-rules-list" aria-label="Password strength requirements">
                                <li className={hasLength ? "is-met" : ""}>
                                    <CheckCircle2 size={13} aria-hidden="true" />
                                    <span>Minimum 8 characters</span>
                                </li>
                                <li className={hasLetterAndNumber ? "is-met" : ""}>
                                    <CheckCircle2 size={13} aria-hidden="true" />
                                    <span>Includes both letters and numbers</span>
                                </li>
                                <li className={matchesConfirm ? "is-met" : ""}>
                                    <CheckCircle2 size={13} aria-hidden="true" />
                                    <span>Confirmation matches</span>
                                </li>
                            </ul>

                            {error && (
                                <div className="status-banner error" role="alert">
                                    <AlertCircle size={16} aria-hidden="true" />
                                    <span>{error}</span>
                                </div>
                            )}

                            <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
                                <Lock size={16} aria-hidden="true" />
                                <span>{loading ? "Updating password…" : "Reset Password"}</span>
                            </button>
                        </form>
                    )}

                    <div className="login-footer-link">
                        <Link to="/forgot-password" className="auth-back-inline">
                            <ArrowLeft size={14} aria-hidden="true" />
                            <span>Request a new reset link</span>
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ResetPassword;
