
const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode !== 200 ? res.statusCode : 500;
  let message = err.message || "Internal Server Error";

  if (err.code === 11000) {
    statusCode = 409;
    message = "A record with the provided details already exists";
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = "Request validation failed";
  } else if (err.isOperational) {
    statusCode = err.statusCode;
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Invalid JSON request body";
  } else if (statusCode >= 500) {
    statusCode = 500;
    message = "Internal Server Error";
    console.error(`Request failed: ${req.method} ${req.originalUrl} (${err.name})`);
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
};

export default errorHandler;
