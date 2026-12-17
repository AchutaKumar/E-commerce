import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, MailCheck } from "lucide-react";
import { apiUrl } from "../utils/api";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const VerifyEmail = () => {
    const { uid, token } = useParams();
    const [status, setStatus] = useState("verifying");
    const [message, setMessage] = useState("Confirming your email verification link…");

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
                    setStatus("verified");
                    setMessage(data.message || "Your email address is verified.");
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
    }, [uid, token]);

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
                                <Link to="/login" className="btn btn-primary btn-full">
                                    Continue to Sign In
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
