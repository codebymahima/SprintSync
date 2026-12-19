import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  getCurrentUser,
  login,
  logout,
  refresh,
  register,
} from "./auth.controller.js";
import authenticate from "./auth.middleware.js";
import {
  validateLogin,
  validateRegistration,
} from "./auth.validation.js";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts; try again later",
  },
});

router.post("/register", loginLimiter, validateRegistration, register);
router.post("/login", loginLimiter, validateLogin, login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", authenticate, getCurrentUser);

export default router;
