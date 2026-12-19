import AppError from "../auth/appError.js";
import { isValidObjectIdParam } from "../workspaces/workspace.validation.js";
import { parseActivityListQuery } from "./activityLog.validation.js";

export const validateProjectId = (req, res, next) => {
  if (!isValidObjectIdParam(req.params.projectId)) {
    throw new AppError(400, "Project ID is invalid");
  }
  next();
};

export const validateActivityListQuery = (req, res, next) => {
  req.activityListQuery = parseActivityListQuery(req.query);
  next();
};
