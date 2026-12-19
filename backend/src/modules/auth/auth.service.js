import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import AppError from "./appError.js";
import AuthSession from "./authSession.model.js";
import User from "./user.model.js";

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const JWT_ISSUER = "sprints-sync-api";
const JWT_AUDIENCE = "sprints-sync-web";

const getAccessTokenSecret = () => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new AppError(
      503,
      "Authentication is not configured; set JWT_ACCESS_SECRET to a random value of at least 32 bytes",
    );
  }

  return secret;
};

export const hashRefreshToken = (token) =>
  createHash("sha256").update(token).digest("hex");

export const createAccessToken = (userId, sessionId) =>
  jwt.sign(
    { sid: sessionId.toString() },
    getAccessTokenSecret(),
    {
      algorithm: "HS256",
      audience: JWT_AUDIENCE,
      expiresIn: ACCESS_TOKEN_TTL,
      issuer: JWT_ISSUER,
      subject: userId.toString(),
    },
  );

export const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, getAccessTokenSecret(), {
      algorithms: ["HS256"],
      audience: JWT_AUDIENCE,
      issuer: JWT_ISSUER,
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(401, "Authentication token is invalid or expired");
  }
};

const createRefreshToken = () => randomBytes(48).toString("base64url");

const createSession = async (user) => {
  const refreshToken = createRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_SESSION_TTL_MS);
  const session = await AuthSession.create({
    userId: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
  });

  return {
    accessToken: createAccessToken(user._id, session._id),
    refreshToken,
  };
};

const publicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  avatar: user.avatar,
  isEmailVerified: user.isEmailVerified,
});

export const register = async ({ name, email, password }) => {
  getAccessTokenSecret();
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, passwordHash });
  const tokens = await createSession(user);

  return { ...tokens, user: publicUser(user) };
};

export const login = async ({ email, password }) => {
  getAccessTokenSecret();
  const user = await User.findOne({ email }).select("+passwordHash");
  const validPassword =
    user && (await bcrypt.compare(password, user.passwordHash));

  if (!user || !validPassword || !user.isActive) {
    throw new AppError(401, "Email or password is incorrect");
  }

  const tokens = await createSession(user);
  return { ...tokens, user: publicUser(user) };
};

export const refreshSession = async (refreshToken) => {
  getAccessTokenSecret();
  if (!refreshToken) {
    throw new AppError(401, "A valid refresh session is required");
  }

  const nextRefreshToken = createRefreshToken();
  const now = new Date();
  const session = await AuthSession.findOneAndUpdate(
    {
      tokenHash: hashRefreshToken(refreshToken),
      revokedAt: null,
      expiresAt: { $gt: now },
      createdAt: { $gt: new Date(now.getTime() - SESSION_ABSOLUTE_TTL_MS) },
    },
    {
      $set: {
        tokenHash: hashRefreshToken(nextRefreshToken),
        expiresAt: new Date(now.getTime() + REFRESH_SESSION_TTL_MS),
        lastUsedAt: now,
      },
    },
    { new: true },
  );

  if (!session) {
    throw new AppError(401, "Refresh session is invalid or expired");
  }

  const user = await User.findById(session.userId);
  if (!user || !user.isActive) {
    await AuthSession.updateOne(
      { _id: session._id, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    throw new AppError(401, "Refresh session is invalid or expired");
  }

  return {
    accessToken: createAccessToken(user._id, session._id),
    refreshToken: nextRefreshToken,
    user: publicUser(user),
  };
};

export const revokeRefreshSession = async (refreshToken) => {
  if (refreshToken) {
    await AuthSession.updateOne(
      {
        tokenHash: hashRefreshToken(refreshToken),
        revokedAt: null,
      },
      { $set: { revokedAt: new Date() } },
    );
  }
};

export const getPublicUser = (user) => publicUser(user);
