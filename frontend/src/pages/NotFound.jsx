import { Link } from "react-router-dom";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/NotFound.css";

export default function NotFound() {
  usePageTitle("Page Not Found");

  return (
    <div className="notfound-container">
      <div className="notfound-content">
        <p className="notfound-kicker">ERROR 404</p>
        <h1 className="notfound-title">404</h1>
        <h2 className="notfound-subtitle">We couldn&apos;t find that page.</h2>
        <p className="notfound-text">
          The page you&apos;re looking for may have moved, been renamed, or is temporarily unavailable.
        </p>
        <Link to="/" className="btn btn-primary btn-lg">
          Return to Shop
        </Link>
      </div>
    </div>
  );
}
