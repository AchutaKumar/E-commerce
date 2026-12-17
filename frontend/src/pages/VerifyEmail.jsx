import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, MailCheck } from "lucide-react";
import { apiUrl } from "../utils/api";
import { getPostLoginRoute, saveToken } from "../utils/auth";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const VerifyEmail = () => {
    const { uid, token } = useParams();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { refreshNotifications } = useNotifications();
    const [status, setStatus] = useState("verifying");
    const [message, setMessage] = useState("Confirming your email verification link…");
    const [redirectTarget, setRedirectTarget] = useState("/");

    usePageTitle("Verify Email");

    useEffect(() => {
        let active = true;
        const verify = async () => {
            try {
                const res = await fetch(apiUrl("/api/verify-email/confirm/"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ uid, token }),
                });
                const data = await res.json();
                if (!active) return;
                if (res.ok) {
                    if (data.access) {
                        saveToken(data);
                        refreshNotifications({ announceNew: false });
                    }
                    const target = getPostLoginRoute(data);
                    setRedirectTarget(target);
                    setStatus("verified");
                    setMessage(
                        data.message || "Email verified successfully. You are now signed in!"
                    );
                    showToast("Email verified! Signed in automatically.", "success");
                } else {
                    setStatus("error");
                    setMessage(data.error || "This verification link is invalid or has expired.");
                }
            } catch {
                if (active) {
                    setStatus("error");
                    setMessage("Unable to verify right now. Please try again.");
                }
            }
        };
        verify();
        return () => {
            active = false;
        };
    }, [uid, token, refreshNotifications, showToast]);

    useEffect(() => {
        if (status !== "verified") return;
        const timer = setTimeout(() => {
            navigate(redirectTarget, { replace: true });
        }, 1200);
        return () => clearTimeout(timer);
    }, [status, navigate, redirectTarget]);

    return (
        <div className="login-page-wrap">
            <div className="login-image-side">
                <div className="login-image-content">
                    <span className="auth-kicker">EMAIL VERIFICATION</span>
                    <h1>LoyalKart</h1>
                    <p>Verified email addresses help protect your orders, password recovery, and seller store.</p>
                </div>
            </div>

            <div className="login-form-side">
                <div className="login-form-container">
                    <div className="auth-success-box" role="status">
                        <div className={`auth-success-icon ${status === "error" ? "is-error" : ""}`}>
                            {status === "verified" ? (
                                <CheckCircle2 size={24} aria-hidden="true" />
                            ) : status === "error" ? (
                                <AlertCircle size={24} aria-hidden="true" />
                            ) : (
                                <MailCheck size={24} aria-hidden="true" />
                            )}
                        </div>
                        <h3>
                            {status === "verified"
                                ? "Email verified"
                                : status === "error"
                                    ? "Verification link invalid"
                                    : "Verifying email…"}
                        </h3>
                        <p>{message}</p>
                        {status !== "verifying" && (
                            <div className="auth-success-actions">
                                <Link
                                    to={status === "verified" ? redirectTarget : "/login"}
                                    className="btn btn-primary btn-full"
                                >
                                    {status === "verified" ? "Continue to LoyalKart" : "Back to Sign In"}
                                </Link>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default VerifyEmail;
