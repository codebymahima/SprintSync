import AppError from "../auth/appError.js";
import { parseMemberPagination } from "../workspaces/workspace.validation.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
} from "./activityLog.model.js";

export const parseActivityListQuery = (query) => {
  const pagination = parseMemberPagination(query);
  let entityType;
  let action;
  if (query.entityType !== undefined) {
    if (
      typeof query.entityType !== "string" ||
      !ACTIVITY_ENTITY_TYPES.includes(query.entityType.toUpperCase())
    ) {
      throw new AppError(400, "Activity entity type filter is invalid");
    }
    entityType = query.entityType.toUpperCase();
  }
  if (query.action !== undefined) {
    if (
      typeof query.action !== "string" ||
      !ACTIVITY_ACTIONS.includes(query.action.toUpperCase())
    ) {
      throw new AppError(400, "Activity action filter is invalid");
    }
    action = query.action.toUpperCase();
  }
  return { ...pagination, entityType, action };
};
