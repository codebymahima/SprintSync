
import dns from "node:dns";
import mongoose from "mongoose";

// Use public DNS resolvers for MongoDB Atlas SRV lookups
dns.setServers(["8.8.8.8", "1.1.1.1"]);

const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    throw new Error("MONGODB_URI is missing in environment variables");
  }

  const connection = await mongoose.connect(mongoURI);

  console.log(`MongoDB connected: ${connection.connection.host}`);
};

export default connectDB;
