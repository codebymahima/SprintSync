const DEFAULT_INVITATION_EXPIRY_DAYS = 7;

export const getInvitationExpiryMs = () => {
  const configuredExpiryDays = Number(
    process.env.WORKSPACE_INVITATION_EXPIRY_DAYS ??
      DEFAULT_INVITATION_EXPIRY_DAYS,
  );
  if (!Number.isSafeInteger(configuredExpiryDays) || configuredExpiryDays < 1) {
    throw new Error(
      "WORKSPACE_INVITATION_EXPIRY_DAYS must be a positive whole number",
    );
  }
  return configuredExpiryDays * 24 * 60 * 60 * 1000;
};
