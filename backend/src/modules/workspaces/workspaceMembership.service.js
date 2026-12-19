import AppError from "../auth/appError.js";
import User from "../auth/user.model.js";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";

const mapMembershipConflict = (error) => {
  if (error?.code !== 11000) {
    throw error;
  }
  if (
    error.keyPattern?.employeeId ||
    error.message?.includes("uniq_workspace_employee_id")
  ) {
    throw new AppError(409, "That employee ID is already used in this workspace");
  }
  throw new AppError(409, "The user already has a membership in this workspace");
};

export const ensureActiveMemberMembership = async (
  session,
  { workspace, userId, employeeId, allowSuspended = false },
) => {
  if (!workspace || workspace.status !== "ACTIVE") {
    throw new AppError(409, "The workspace is not available for joining");
  }
  if (workspace.employeeIdRequired && !employeeId) {
    throw new AppError(400, "An employee ID is required for this workspace");
  }
  if (!(await User.exists({ _id: userId }).session(session))) {
    throw new AppError(404, "User not found");
  }

  await Workspace.updateOne(
    { _id: workspace._id },
    { $inc: { __v: 1 } },
    { session },
  );

  const existing = await WorkspaceMembership.findOne({
    workspaceId: workspace._id,
    userId,
  }).session(session);
  const employeeIdConflict = employeeId
    ? await WorkspaceMembership.exists({
        workspaceId: workspace._id,
        employeeId,
        userId: { $ne: userId },
      }).session(session)
    : false;

  if (employeeIdConflict) {
    throw new AppError(409, "That employee ID is already used in this workspace");
  }
  if (existing?.membershipStatus === "ACTIVE") {
    throw new AppError(409, "The user is already an active workspace member");
  }
  if (existing?.membershipStatus === "SUSPENDED" && !allowSuspended) {
    throw new AppError(
      409,
      "A suspended membership must be reactivated by a workspace administrator",
    );
  }

  const now = new Date();
  try {
    if (existing) {
      existing.employeeId = employeeId;
      existing.workspaceRole = "MEMBER";
      existing.membershipStatus = "ACTIVE";
      existing.joinedAt = now;
      await existing.save({ session });
      return existing;
    }

    const [membership] = await WorkspaceMembership.create(
      [
        {
          workspaceId: workspace._id,
          userId,
          employeeId,
          workspaceRole: "MEMBER",
          membershipStatus: "ACTIVE",
          joinedAt: now,
        },
      ],
      { session },
    );
    return membership;
  } catch (error) {
    mapMembershipConflict(error);
  }
};
