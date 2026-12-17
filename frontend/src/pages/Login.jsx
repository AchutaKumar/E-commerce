import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, AlertCircle } from "lucide-react";
import { getPostLoginRoute, saveToken } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/Login.css";

const Login = () => {
    const [form, setForm] = useState({ username: "", password: "" });
    const [msg, setMsg] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const navigate = useNavigate();
    const { showToast } = useToast();

    usePageTitle("Sign In");

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setMsg("");
        setLoading(true);
        try {
            const res = await fetch(apiUrl("/api/login/"), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(form)
            });
            const data = await res.json();
            if (res.ok) {
                saveToken(data);
                const target = getPostLoginRoute(data);
                if (data.is_staff) {
                    showToast("Signed in to Admin Control Center.", "success");
                } else if (data.is_seller && !data.is_staff) {
                    showToast("Welcome to your Seller Hub.", "success");
                } else {
                    showToast("Welcome back to LoyalKart.", "success");
                }
                navigate(target);
            } else {
                setMsg(data.detail || "Invalid username or password.");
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
                    <span className="auth-kicker">LOYALKART MEMBER ACCESS</span>
                    <h1>LoyalKart</h1>
                    <p>Sign in to manage your shopping bag, saved watchlist, and express checkout.</p>
                </div>
            </div>

            <div className="login-form-side">
                <div className="login-form-container">
                    <div className="login-header">
                        <h2>Welcome back</h2>
                        <p>Enter your credentials to access your account.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="login-form">
                        <div className="field-group">
                            <label htmlFor="username" className="field-label">Email or Username</label>
                            <input
                                type="text"
                                id="username"
                                name="username"
                                autoComplete="username"
                                placeholder="you@example.com or username"
                                value={form.username}
                                onChange={handleChange}
                                required
                                className="field-input"
                            />
                        </div>

                        <div className="field-group">
                            <div className="password-label-row">
                                <label htmlFor="password" className="field-label">Password</label>
                                <Link to="/forgot-password" className="forgot-link">
                                    Forgot password?
                                </Link>
                            </div>
                            <div className="password-field-wrap">
                                <input
                                    type={showPassword ? "text" : "password"}
                                    id="password"
                                    name="password"
                                    autoComplete="current-password"
                                    placeholder="Enter your password"
                                    value={form.password}
                                    onChange={handleChange}
                                    required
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
                        </div>

                        {msg && (
                            <div className="status-banner error" role="alert">
                                <AlertCircle size={16} aria-hidden="true" />
                                <span>{msg}</span>
                            </div>
                        )}

                        <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
                            {loading ? "Signing in…" : "Sign in"}
                        </button>
                    </form>

                    <div className="login-footer-link">
                        Don&apos;t have an account? <Link to="/register">Create one</Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Login;
