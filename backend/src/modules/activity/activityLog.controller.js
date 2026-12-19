import { listProjectActivities } from "./activityLog.service.js";

export const getProjectActivities = async (req, res) => {
  const data = await listProjectActivities(
    req.params.projectId,
    req.auth.userId,
    req.activityListQuery,
  );
  res.status(200).json({ success: true, data });
};
