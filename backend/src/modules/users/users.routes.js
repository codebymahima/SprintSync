import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import { getCurrentUser } from "../auth/auth.controller.js";
import { validateProfileUpdate } from "../auth/auth.validation.js";
import { updateCurrentUser } from "./users.controller.js";

const router = Router();

router.use(authenticate);
router.get("/me", getCurrentUser);
router.patch("/me", validateProfileUpdate, updateCurrentUser);

export default router;
