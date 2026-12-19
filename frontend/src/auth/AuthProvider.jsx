import { useEffect, useState } from "react";
import { AuthContext } from "./AuthContext.js";
import { apiRequest } from "./api.js";

export function AuthProvider({ children }) {
  const [accessToken, setAccessToken] = useState(null);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    apiRequest("/auth/refresh", { method: "POST" })
      .then((data) => {
        if (active) {
          setAccessToken(data.accessToken);
          setUser(data.user);
        }
      })
      .catch((error) => {
        if (active && error.status !== 401) {
          console.error("Could not restore the SprintSync session", error.message);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const authenticate = (data) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  const register = async (details) => {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: details,
    });
    authenticate(data);
  };

  const login = async (credentials) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: credentials,
    });
    authenticate(data);
  };

  const logout = async () => {
    await apiRequest("/auth/logout", { method: "POST" });
    setAccessToken(null);
    setUser(null);
  };

  const value = {
    accessToken,
    isLoading,
    login,
    logout,
    register,
    user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
