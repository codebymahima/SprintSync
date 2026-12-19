
import dotenv from "dotenv";
import app from "./app.js";
import connectDB from "./config/db.js";
import { validateEnvironment } from "./config/environment.js";

if (process.env.NODE_ENV !== "production") {
  dotenv.config({ quiet: true });
}

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    validateEnvironment();
    await connectDB();

    app.listen(PORT, () => {
      console.log(`SprintSync server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
