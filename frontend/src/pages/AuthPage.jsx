import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";

function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const { login, register } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const email = formData.get("email");
    const password = formData.get("password");

    try {
      if (isSignup) {
        await register({
          name: formData.get("name"),
          email,
          password,
        });
      } else {
        await login({ email, password });
      }
      navigate(location.state?.redirectTo || "/app", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-layout">
      <section className="auth-main">
        <div className="auth-card">
          <Link className="mobile-brand brand" to="/">
            <span className="brand-mark">S</span>
            SprintSync
          </Link>
          <p className="eyebrow">{isSignup ? "YOUR ACCOUNT STARTS HERE" : "WELCOME BACK"}</p>
          <h2>{isSignup ? "Create your account" : "Log in to SprintSync"}</h2>
          <p className="auth-subtitle">
            {isSignup
              ? "Your account is global. You can join or create a workspace later."
              : "Pick up where your team left off."}
          </p>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <label>
                Full name
                <input
                  autoComplete="name"
                  name="name"
                  placeholder="Your name"
                  required
                  maxLength={100}
                />
              </label>
            )}
            <label>
              Email address
              <input
                autoComplete="email"
                name="email"
                placeholder="you@company.com"
                required
                type="email"
                maxLength={254}
              />
            </label>
            <label>
              Password
              <span className="password-control">
                <input
                  aria-label="Password"
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  name="password"
                  placeholder={isSignup ? "At least 8 characters" : "Your password"}
                  required
                  minLength={isSignup ? 8 : undefined}
                  maxLength={72}
                  type={showPassword ? "text" : "password"}
                />
                <button
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  type="button"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="button button-primary button-large submit-button"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting
                ? "Please wait…"
                : isSignup
                  ? "Create account"
                  : "Log in"}
            </button>
          </form>

          <p className="auth-switch">
            {isSignup ? "Already have an account?" : "New to SprintSync?"}{" "}
            <Link
              state={location.state}
              to={isSignup ? "/login" : "/signup"}
            >
              {isSignup ? "Log in" : "Create an account"}
            </Link>
          </p>
          <Link className="back-link" to="/">
            ← Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}

export default AuthPage;
