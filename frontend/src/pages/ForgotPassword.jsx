import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const ForgotPassword = () => {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [sentMessage, setSentMessage] = useState("");
    const { showToast } = useToast();

    usePageTitle("Forgot Password");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const res = await fetch(apiUrl("/api/password-reset/"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim().toLowerCase() }),
            });
            const data = await res.json();
            if (res.ok) {
                setSentMessage(
                    data.message ||
                        "If an account exists with that email address, a password reset link has been sent."
                );
                showToast("Password reset link requested. Check your email.", "success");
            } else {
                setError(data.error || data.email?.[0] || "Unable to process password reset request.");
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
                    <span className="auth-kicker">ACCOUNT RECOVERY</span>
                    <h1>LoyalKart</h1>
                    <p>Enter your registered email address and we&apos;ll send you a secure, time-limited link to reset your password.</p>
                </div>
            </div>

            <div className="login-form-side">
                <div className="login-form-container">
                    <div className="login-header">
                        <h2>Forgot your password?</h2>
                        <p>No worries — we&apos;ll email you a secure reset link.</p>
                    </div>

                    {sentMessage ? (
                        <div className="auth-success-box" role="status">
                            <div className="auth-success-icon">
                                <CheckCircle2 size={24} aria-hidden="true" />
                            </div>
                            <h3>Check your email</h3>
                            <p>{sentMessage}</p>
                            <div className="auth-success-actions">
                                <Link to="/login" className="btn btn-primary btn-full">
                                    Back to Sign In
                                </Link>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-full"
                                    onClick={() => {
                                        setSentMessage("");
                                        setError("");
                                    }}
                                >
                                    Try a different email
                                </button>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="login-form">
                            <div className="field-group">
                                <label htmlFor="reset-email" className="field-label">Email Address</label>
                                <input
                                    type="email"
                                    id="reset-email"
                                    name="email"
                                    autoComplete="email"
                                    placeholder="you@example.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                    className="field-input"
                                />
                            </div>

                            {error && (
                                <div className="status-banner error" role="alert">
                                    <AlertCircle size={16} aria-hidden="true" />
                                    <span>{error}</span>
                                </div>
                            )}

                            <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
                                <Mail size={16} aria-hidden="true" />
                                <span>{loading ? "Sending link…" : "Send Reset Link"}</span>
                            </button>
                        </form>
                    )}

                    <div className="login-footer-link">
                        <Link to="/login" className="auth-back-inline">
                            <ArrowLeft size={14} aria-hidden="true" />
                            <span>Back to Sign In</span>
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ForgotPassword;
