import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Lock, Eye, EyeOff, AlertCircle, ArrowLeft } from "lucide-react";
import { saveToken, isAdminUser, clearToken } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/AdminLogin.css";

const AdminLogin = () => {
    const [form, setForm] = useState({ username: "", password: "" });
    const [msg, setMsg] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const navigate = useNavigate();
    const { showToast } = useToast();

    usePageTitle("Admin Portal");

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
                if (isAdminUser()) {
                    showToast("Signed in to Admin Portal.", "success");
                    navigate("/admin/add-product");
                } else {
                    clearToken();
                    setMsg("Access denied. You do not have administrative privileges.");
                    setLoading(false);
                }
            } else {
                setMsg(data.detail || "Authentication failed. Please check your credentials.");
                setLoading(false);
            }
        } catch {
            setMsg("A network error occurred. Please try again.");
            setLoading(false);
        }
    };

    return (
        <div className="admin-login-wrapper">
            <div className="admin-login-container">
                <div className="admin-login-logo" aria-hidden="true">
                    <Lock size={24} />
                </div>

                <p className="admin-login-kicker">STORE OPERATIONS</p>
                <h1 className="admin-login-title">Admin Portal</h1>
                <p className="admin-login-subtitle">Sign in with staff credentials to publish and manage inventory.</p>

                {msg && (
                    <div className="status-banner error admin-login-alert" role="alert">
                        <AlertCircle size={16} aria-hidden="true" />
                        <span>{msg}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="admin-login-form">
                    <div className="field-group">
                        <label htmlFor="admin-username" className="field-label">Admin Username</label>
                        <input
                            type="text"
                            id="admin-username"
                            name="username"
                            autoComplete="username"
                            placeholder="Enter staff username"
                            value={form.username}
                            onChange={handleChange}
                            required
                            className="field-input"
                        />
                    </div>

                    <div className="field-group">
                        <label htmlFor="admin-password" className="field-label">Password</label>
                        <div className="admin-input-wrapper">
                            <input
                                type={showPassword ? "text" : "password"}
                                id="admin-password"
                                name="password"
                                autoComplete="current-password"
                                placeholder="Enter password"
                                value={form.password}
                                onChange={handleChange}
                                required
                                className="field-input admin-password-input"
                            />
                            <button
                                type="button"
                                className="admin-password-toggle"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                            >
                                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                    </div>

                    <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
                        {loading ? "Authenticating…" : "Secure Sign In"}
                    </button>
                </form>

                <Link to="/" className="admin-back-home">
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Return to Storefront</span>
                </Link>
            </div>
        </div>
    );
};

export default AdminLogin;
