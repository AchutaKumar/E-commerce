import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, AlertCircle, CheckCircle2, Circle, ShieldCheck } from "lucide-react";
import { apiUrl } from "../utils/api";
import { evaluatePasswordStrength } from "../utils/passwordStrength";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const SignupPage = () => {
    const [form, setForm] = useState({
        username: "",
        password: "",
        password2: "",
        email: "",
        phone_number: "",
        is_seller: false,
        store_name: "",
    });
    const [msg, setMsg] = useState("");
    const [isSuccess, setIsSuccess] = useState(false);
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showPassword2, setShowPassword2] = useState(false);
    const navigate = useNavigate();
    const { showToast } = useToast();

    usePageTitle("Create Account");

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm((prev) => ({ ...prev, [name]: value }));
    };

    const strength = evaluatePasswordStrength(form.password, form.username, form.email);
    const passwordsMatch = form.password2.length > 0 && form.password === form.password2;
    const passwordsMismatch = form.password2.length > 0 && form.password !== form.password2;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setMsg("");
        setIsSuccess(false);

        if (form.username.trim().length < 3) {
            setMsg("Username must be at least 3 characters long.");
            return;
        }

        if (!form.email.trim()) {
            setMsg("A valid email address is required.");
            return;
        }

        if (!strength.isStrongEnough) {
            const firstUnmet = strength.checks.find((c) => !c.met);
            setMsg(
                firstUnmet
                    ? `Password requirement not met: ${firstUnmet.label}.`
                    : "Please choose a stronger password meeting all requirements."
            );
            return;
        }

        if (form.password !== form.password2) {
            setMsg("Passwords do not match.");
            return;
        }

        setLoading(true);
        try {
            const res = await fetch(apiUrl("/api/register/"), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    ...form,
                    username: form.username.trim(),
                    email: form.email.trim().toLowerCase(),
                    phone_number: form.phone_number.trim(),
                })
            });
            const data = await res.json();
            if (res.ok) {
                setIsSuccess(true);
                const createdMessage = data.requires_email_verification
                    ? "Account created! Check your email for the verification link before signing in."
                    : data.email_verification_sent
                        ? "Account created! Verification link sent to your email. Redirecting to sign in…"
                        : "Account created! Redirecting to sign in…";
                setMsg(createdMessage);
                showToast("Account created! Please check your email.", "success");
                if (!data.requires_email_verification) {
                    setTimeout(() => {
                        navigate("/login");
                    }, 1500);
                }
            } else {
                const errVal =
                    data.email ||
                    data.username ||
                    data.phone_number ||
                    data.password ||
                    data.password2 ||
                    data.error ||
                    Object.values(data).flat();
                const formatted = Array.isArray(errVal) ? errVal.join(" ") : errVal;
                setMsg(formatted || "Registration failed. Please check your details.");
                setLoading(false);
            }
        } catch {
            setMsg("Unable to reach the server. Please try again.");
            setLoading(false);
        }
    };

    return (
        <div className="login-page-wrap">
            <div className="login-image-side">
                <div className="login-image-content">
                    <span className="auth-kicker">JOIN LOYALKART</span>
                    <h1>LoyalKart</h1>
                    <p>Create an account for seamless checkout, saved watchlists, and curated edits.</p>
                </div>
            </div>

            <div className="login-form-side">
                <div className="login-form-container">
                    <div className="login-header">
                        <h2>Create Account</h2>
                        <p>Fill in your details below to get started.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="login-form">
                        <div className="field-group">
                            <span className="field-label">Account Type</span>
                            <div className="role-toggle-grid" role="radiogroup" aria-label="Account role">
                                <button
                                    type="button"
                                    className={`role-toggle-btn ${!form.is_seller ? "is-active" : ""}`}
                                    onClick={() => setForm((prev) => ({ ...prev, is_seller: false }))}
                                >
                                    Shopper Account
                                </button>
                                <button
                                    type="button"
                                    className={`role-toggle-btn ${form.is_seller ? "is-active" : ""}`}
                                    onClick={() => setForm((prev) => ({ ...prev, is_seller: true }))}
                                >
                                    Seller Account
                                </button>
                            </div>
                        </div>

                        {form.is_seller && (
                            <div className="field-group">
                                <label htmlFor="store_name" className="field-label">Store Name (Optional)</label>
                                <input
                                    type="text"
                                    id="store_name"
                                    name="store_name"
                                    placeholder="e.g. Studio Craft Goods"
                                    value={form.store_name}
                                    onChange={handleChange}
                                    maxLength={120}
                                    className="field-input"
                                />
                            </div>
                        )}

                        <div className="field-group">
                            <label htmlFor="username" className="field-label">Username</label>
                            <input
                                type="text"
                                id="username"
                                name="username"
                                autoComplete="username"
                                placeholder="Choose a username"
                                value={form.username}
                                onChange={handleChange}
                                required
                                className="field-input"
                            />
                        </div>

                        <div className="field-group">
                            <label htmlFor="email" className="field-label">Email Address</label>
                            <input
                                type="email"
                                id="email"
                                name="email"
                                autoComplete="email"
                                placeholder="you@example.com"
                                value={form.email}
                                onChange={handleChange}
                                required
                                className="field-input"
                            />
                        </div>

                        <div className="field-group">
                            <label htmlFor="phone_number" className="field-label">Phone Number (Optional)</label>
                            <input
                                type="tel"
                                id="phone_number"
                                name="phone_number"
                                autoComplete="tel"
                                placeholder="+1 (555) 000-0000"
                                value={form.phone_number}
                                onChange={handleChange}
                                className="field-input"
                            />
                        </div>

                        <div className="field-group">
                            <label htmlFor="password" className="field-label">Password</label>
                            <div className="password-field-wrap">
                                <input
                                    type={showPassword ? "text" : "password"}
                                    id="password"
                                    name="password"
                                    autoComplete="new-password"
                                    placeholder="Use upper, lower, number & symbol"
                                    value={form.password}
                                    onChange={handleChange}
                                    required
                                    aria-describedby="password-strength-meter"
                                    className="field-input password-input"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    className="password-toggle-btn"
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>

                            <div
                                id="password-strength-meter"
                                className={`password-strength-box tone-${strength.tone}`}
                                aria-live="polite"
                            >
                                <div className="password-strength-header">
                                    <span className="password-strength-title">
                                        <ShieldCheck size={14} aria-hidden="true" />
                                        Password strength
                                    </span>
                                    <strong className={`password-strength-label tone-${strength.tone}`}>
                                        {strength.label}
                                    </strong>
                                </div>

                                <div className="password-strength-bars" aria-hidden="true">
                                    {[1, 2, 3, 4].map((segment) => (
                                        <span
                                            key={segment}
                                            className={`strength-segment ${
                                                strength.level >= segment ? `is-filled tone-${strength.tone}` : ""
                                            }`}
                                        />
                                    ))}
                                </div>

                                <ul className="password-rules-list" aria-label="Password requirements">
                                    {strength.checks.map((rule) => (
                                        <li key={rule.key} className={rule.met ? "is-met" : ""}>
                                            {rule.met ? (
                                                <CheckCircle2 size={13} aria-hidden="true" />
                                            ) : (
                                                <Circle size={13} aria-hidden="true" />
                                            )}
                                            <span>{rule.label}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>

                        <div className="field-group">
                            <label htmlFor="password2" className="field-label">Confirm Password</label>
                            <div className="password-field-wrap">
                                <input
                                    type={showPassword2 ? "text" : "password"}
                                    id="password2"
                                    name="password2"
                                    autoComplete="new-password"
                                    placeholder="Re-enter your password"
                                    value={form.password2}
                                    onChange={handleChange}
                                    required
                                    className="field-input password-input"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword2(!showPassword2)}
                                    aria-label={showPassword2 ? "Hide confirm password" : "Show confirm password"}
                                    className="password-toggle-btn"
                                >
                                    {showPassword2 ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                            {passwordsMatch && (
                                <span className="password-match-hint is-match">
                                    <CheckCircle2 size={13} aria-hidden="true" /> Passwords match
                                </span>
                            )}
                            {passwordsMismatch && (
                                <span className="password-match-hint is-mismatch">
                                    <AlertCircle size={13} aria-hidden="true" /> Passwords do not match
                                </span>
                            )}
                        </div>

                        {msg && (
                            <div className={`status-banner ${isSuccess ? "success" : "error"}`} role="status">
                                {isSuccess ? (
                                    <CheckCircle2 size={16} aria-hidden="true" />
                                ) : (
                                    <AlertCircle size={16} aria-hidden="true" />
                                )}
                                <span>{msg}</span>
                            </div>
                        )}

                        <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading || isSuccess}>
                            {loading ? "Creating account…" : "Create Account"}
                        </button>
                    </form>

                    <div className="login-footer-link">
                        Already have an account? <Link to="/login">Sign in</Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SignupPage;
