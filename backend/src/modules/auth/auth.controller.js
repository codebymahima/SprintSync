import {
  getPublicUser,
  login as loginUser,
  refreshSession,
  register as registerUser,
  revokeRefreshSession,
} from "./auth.service.js";

const REFRESH_COOKIE = "sprints_sync_refresh";
const REFRESH_COOKIE_PATH = "/api/v1/auth";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const cookieOptions = () => ({
  httpOnly: true,
  maxAge: REFRESH_COOKIE_MAX_AGE,
  path: REFRESH_COOKIE_PATH,
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  secure: process.env.NODE_ENV === "production",
});

const clearRefreshCookie = (res) => {
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie(REFRESH_COOKIE, options);
};

const sendAuthenticatedResponse = (res, result, statusCode = 200) => {
  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions());
  res.status(statusCode).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
};

export const register = async (req, res) => {
  const result = await registerUser(req.validatedBody);
  sendAuthenticatedResponse(res, result, 201);
};

export const login = async (req, res) => {
  const result = await loginUser(req.validatedBody);
  sendAuthenticatedResponse(res, result);
};

export const refresh = async (req, res) => {
  const result = await refreshSession(req.cookies?.[REFRESH_COOKIE]);
  sendAuthenticatedResponse(res, result);
};

export const logout = async (req, res) => {
  await revokeRefreshSession(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.status(204).end();
};

export const getCurrentUser = (req, res) => {
  res.status(200).json({
    success: true,
    data: { user: getPublicUser(req.user) },
  });
};
