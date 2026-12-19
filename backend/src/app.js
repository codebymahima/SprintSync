
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import userRoutes from "./modules/users/users.routes.js";
import workspaceRoutes from "./modules/workspaces/workspace.routes.js";
import workspaceOnboardingRoutes from "./modules/workspaces/workspaceOnboarding.routes.js";
import projectRoutes from "./modules/projects/project.routes.js";
import taskRoutes from "./modules/tasks/task.routes.js";
import sprintRoutes from "./modules/sprints/sprint.routes.js";
import meetingRoutes from "./modules/meetings/meeting.routes.js";
import activityLogRoutes from "./modules/activity/activityLog.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import notFound from "./middleware/notFound.js";
import errorHandler from "./middleware/errorHandler.js";

const app = express();

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(
  cors({
    origin(origin, callback) {
      const configuredOrigins = process.env.CLIENT_ORIGIN
        ? process.env.CLIENT_ORIGIN.split(",").map((value) => value.trim())
        : process.env.NODE_ENV === "production"
          ? []
          : ["http://localhost:5173"];
      if (!origin || configuredOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      const error = new Error("Origin is not allowed by CORS");
      error.statusCode = 403;
      error.isOperational = true;
      callback(error);
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to SprintSync API",
  });
});

app.use("/api/v1/health", healthRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/workspaces", workspaceRoutes);
app.use("/api/v1", projectRoutes);
app.use("/api/v1", taskRoutes);
app.use("/api/v1", sprintRoutes);
app.use("/api/v1", meetingRoutes);
app.use("/api/v1", activityLogRoutes);
app.use("/api/v1", notificationRoutes);
app.use("/api/v1", workspaceOnboardingRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
