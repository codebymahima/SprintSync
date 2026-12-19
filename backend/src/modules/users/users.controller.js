import AppError from "../auth/appError.js";
import User from "../auth/user.model.js";

export const updateCurrentUser = async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.auth.userId,
    { $set: req.validatedBody },
    { new: true, runValidators: true },
  );

  if (!user) {
    throw new AppError(404, "User not found");
  }

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        isEmailVerified: user.isEmailVerified,
      },
    },
  });
};
