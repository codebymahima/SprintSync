import mongoose from "mongoose";
import AppError from "./appError.js";
import AuthSession from "./authSession.model.js";
import User from "./user.model.js";
import { verifyAccessToken } from "./auth.service.js";

const authenticate = async (req, res, next) => {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer ([^\s]+)$/i);
  if (!match) {
    throw new AppError(401, "Authentication is required");
  }

  const payload = verifyAccessToken(match[1]);
  if (
    typeof payload.sub !== "string" ||
    typeof payload.sid !== "string" ||
    !mongoose.isValidObjectId(payload.sub) ||
    !mongoose.isValidObjectId(payload.sid)
  ) {
    throw new AppError(401, "Authentication token is invalid or expired");
  }

  const now = new Date();
  const [session, user] = await Promise.all([
    AuthSession.findOne({
      _id: payload.sid,
      userId: payload.sub,
      revokedAt: null,
      expiresAt: { $gt: now },
    }).select("_id"),
    User.findById(payload.sub),
  ]);

  if (!session || !user || !user.isActive) {
    throw new AppError(401, "Authentication session is invalid or expired");
  }

  req.auth = { userId: user._id, sessionId: session._id };
  req.user = user;
  next();
};

export default authenticate;
