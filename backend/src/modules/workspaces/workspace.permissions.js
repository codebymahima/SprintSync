import AppError from "../auth/appError.js";

export const WORKSPACE_CAPABILITIES = Object.freeze({
  VIEW: "workspace:view",
  UPDATE_SETTINGS: "workspace:update-settings",
  MANAGE_MEMBERS: "workspace:manage-members",
});

const ROLE_CAPABILITIES = Object.freeze({
  OWNER: new Set(Object.values(WORKSPACE_CAPABILITIES)),
  ADMIN: new Set([
    WORKSPACE_CAPABILITIES.VIEW,
    WORKSPACE_CAPABILITIES.UPDATE_SETTINGS,
    WORKSPACE_CAPABILITIES.MANAGE_MEMBERS,
  ]),
  MEMBER: new Set([WORKSPACE_CAPABILITIES.VIEW]),
});

export const roleHasWorkspaceCapability = (role, capability) =>
  ROLE_CAPABILITIES[role]?.has(capability) ?? false;

export const assertMembershipMutationAllowed = ({
  actorRole,
  actorUserId,
  targetRole,
  targetStatus,
  targetUserId,
  activeAdminCount,
  update,
}) => {
  if (
    !roleHasWorkspaceCapability(
      actorRole,
      WORKSPACE_CAPABILITIES.MANAGE_MEMBERS,
    )
  ) {
    throw new AppError(403, "You cannot manage workspace memberships");
  }

  const changesRoleOrStatus =
    Object.hasOwn(update, "workspaceRole") ||
    Object.hasOwn(update, "membershipStatus");

  if (
    (Object.hasOwn(update, "workspaceRole") &&
      update.workspaceRole === targetRole) ||
    (Object.hasOwn(update, "membershipStatus") &&
      update.membershipStatus === targetStatus)
  ) {
    throw new AppError(400, "The requested membership transition is a no-op");
  }

  if (targetRole === "OWNER") {
    if (actorRole === "ADMIN" || changesRoleOrStatus) {
      throw new AppError(403, "The original workspace owner is protected");
    }
  }

  if (
    actorUserId.toString() === targetUserId.toString() &&
    update.workspaceRole === "ADMIN" &&
    targetRole !== "ADMIN"
  ) {
    throw new AppError(403, "You cannot promote yourself to workspace admin");
  }

  if (targetStatus === "REMOVED") {
    throw new AppError(
      409,
      "Removed membership details are preserved; rejoining uses the membership onboarding flow",
    );
  }

  const nextRole = update.workspaceRole ?? targetRole;
  const nextStatus = update.membershipStatus ?? targetStatus;
  const isRecoveryPromotion =
    targetRole === "MEMBER" &&
    update.workspaceRole === "ADMIN" &&
    nextRole === "ADMIN" &&
    nextStatus === "ACTIVE";
  const isRecoveryReactivation =
    targetRole === "ADMIN" &&
    targetStatus === "SUSPENDED" &&
    update.membershipStatus === "ACTIVE" &&
    !Object.hasOwn(update, "workspaceRole");
  const isRecoveryAction =
    actorRole === "OWNER" &&
    activeAdminCount === 0 &&
    (isRecoveryPromotion || isRecoveryReactivation) &&
    Object.keys(update).every((key) =>
      ["workspaceRole", "membershipStatus"].includes(key),
    );

  if (
    Object.hasOwn(update, "workspaceRole") &&
    targetStatus !== "ACTIVE" &&
    !(activeAdminCount === 0 && isRecoveryPromotion)
  ) {
    throw new AppError(409, "Only active memberships can change workspace roles");
  }

  if (activeAdminCount === 0 && !isRecoveryAction) {
    throw new AppError(
      409,
      "Workspace membership administration is locked until an owner restores an active admin",
    );
  }

  const isActiveAdmin = targetRole === "ADMIN" && targetStatus === "ACTIVE";
  const remainsActiveAdmin = nextRole === "ADMIN" && nextStatus === "ACTIVE";

  if (isActiveAdmin && !remainsActiveAdmin && activeAdminCount <= 1) {
    throw new AppError(
      409,
      "The last active workspace admin cannot be demoted, suspended or removed",
    );
  }
};
