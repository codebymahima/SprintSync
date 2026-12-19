import AppError from "./appError.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }

  return value;
};

const validateEmail = (value) => {
  if (typeof value !== "string") {
    throw new AppError(400, "A valid email address is required");
  }

  const email = value.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email)) {
    throw new AppError(400, "A valid email address is required");
  }

  return email;
};

const validatePassword = (value) => {
  if (
    typeof value !== "string" ||
    value.length < 8 ||
    Buffer.byteLength(value, "utf8") > 72
  ) {
    throw new AppError(
      400,
      "Password must be at least 8 characters and no more than 72 bytes",
    );
  }

  return value;
};

export const parseRegistration = (body) => {
  const input = requireObject(body);
  const name = typeof input.name === "string" ? input.name.trim() : "";

  if (!name || name.length > 100) {
    throw new AppError(400, "Name is required and must be at most 100 characters");
  }

  return {
    name,
    email: validateEmail(input.email),
    password: validatePassword(input.password),
  };
};

export const parseLogin = (body) => {
  const input = requireObject(body);

  if (typeof input.password !== "string" || input.password.length === 0) {
    throw new AppError(400, "Password is required");
  }

  if (Buffer.byteLength(input.password, "utf8") > 72) {
    throw new AppError(400, "Password must be no more than 72 bytes");
  }

  return {
    email: validateEmail(input.email),
    password: input.password,
  };
};

export const parseProfileUpdate = (body) => {
  const input = requireObject(body);
  const profile = {};

  if (Object.hasOwn(input, "name")) {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 100) {
      throw new AppError(400, "Name must be between 1 and 100 characters");
    }
    profile.name = name;
  }

  if (Object.hasOwn(input, "avatar")) {
    if (
      input.avatar !== null &&
      (typeof input.avatar !== "string" || input.avatar.length > 2048)
    ) {
      throw new AppError(400, "Avatar must be a string of at most 2048 characters");
    }
    profile.avatar = input.avatar;
  }

  if (Object.keys(profile).length === 0) {
    throw new AppError(400, "Provide a supported profile field to update");
  }

  return profile;
};

export const validateRegistration = (req, res, next) => {
  req.validatedBody = parseRegistration(req.body);
  next();
};

export const validateLogin = (req, res, next) => {
  req.validatedBody = parseLogin(req.body);
  next();
};

export const validateProfileUpdate = (req, res, next) => {
  req.validatedBody = parseProfileUpdate(req.body);
  next();
};
