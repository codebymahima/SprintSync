import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";

function ProtectedRoute({ children }) {
  const { isLoading, user } = useAuth();

  if (isLoading) {
    return <main className="loading-screen">Restoring your session…</main>;
  }

  return user ? children : <Navigate to="/login" replace />;
}

export default ProtectedRoute;
