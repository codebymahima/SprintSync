const isValidOrigin = (value) => {
  try {
    const origin = new URL(value);
    return origin.origin === value && origin.protocol === "https:";
  } catch {
    return false;
  }
};

export const validateEnvironment = (env = process.env) => {
  const errors = [];
  const isProduction = env.NODE_ENV === "production";

  if (
    env.PORT !== undefined &&
    (!/^\d+$/.test(env.PORT) ||
      Number(env.PORT) < 1 ||
      Number(env.PORT) > 65535)
  ) {
    errors.push("PORT must be an integer between 1 and 65535");
  }

  if (env.WORKSPACE_INVITATION_EXPIRY_DAYS !== undefined) {
    const expiryDays = Number(env.WORKSPACE_INVITATION_EXPIRY_DAYS);
    if (!Number.isSafeInteger(expiryDays) || expiryDays < 1) {
      errors.push("WORKSPACE_INVITATION_EXPIRY_DAYS must be a positive integer");
    }
  }

  if (isProduction) {
    if (!/^mongodb(?:\+srv)?:\/\//i.test(env.MONGODB_URI || "")) {
      errors.push("MONGODB_URI must be a valid MongoDB connection URI");
    }

    const accessSecret = env.JWT_ACCESS_SECRET || "";
    if (
      Buffer.byteLength(accessSecret.trim(), "utf8") < 32 ||
      accessSecret.trim() ===
        "replace-with-a-random-secret-at-least-32-bytes-long"
    ) {
      errors.push("JWT_ACCESS_SECRET must be a non-placeholder secret of at least 32 bytes");
    }

    const origins = (env.CLIENT_ORIGIN || "")
      .split(",")
      .map((origin) => origin.trim());
    if (!origins.length || origins.some((origin) => !isValidOrigin(origin))) {
      errors.push("CLIENT_ORIGIN must contain explicit HTTPS frontend origins");
    }
  }

  if (errors.length) {
    throw new Error(`Invalid environment configuration: ${errors.join("; ")}`);
  }
};
