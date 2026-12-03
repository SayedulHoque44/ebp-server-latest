import express from "express";
import auth from "../../../middlewares/auth";
import validateRequest from "../../../middlewares/validateRequest";
import { userControllers } from "./user.controllers";
import { userValidationSchema } from "./user.validation";
import { ConfigLimiter } from "../../../middlewares/RateLimiter/CreateRateLimiter";

const router = express.Router();

// register user
router.post(
  "/register",
  ConfigLimiter.auth,
  validateRequest(userValidationSchema.registerUser),
  userControllers.userRegister,
);
// login user
router.post(
  "/login",
  ConfigLimiter.auth,
  validateRequest(userValidationSchema.loginUser),
  userControllers.userLogin,
);
// getMe
router.post(
  "/getMe",
  auth("Admin", "Student"),
  validateRequest(userValidationSchema.meSchema),
  userControllers.getMe,
);
// getMe
router.post(
  "/app/getMe",
  auth("Admin", "Student"),
  validateRequest(userValidationSchema.meSchema),
  userControllers.getMeForApp,
);
//get single user by id
router.get(
  "/:userId",
  auth("Student", "Admin"),
  userControllers.getSingleUserById,
);
//update single user by id
router.patch(
  "/:userId",
  auth("Student", "Admin"),
  // body validated in the controller by role (student/admin strict schemas, SEC-02)
  userControllers.updateSingleUserById,
);
// change PIN (SEC-04): own PIN needs currentPin; Admin may set anyone's PIN.
// Rate limit only own-PIN changes (currentPin guessing); admin resets of other
// users are not limited.
router.patch(
  "/:userId/pin",
  auth("Student", "Admin"),
  (req, res, next) => {
    const isSelf = req.params.userId === String((req as any).user?.userId);
    if (isSelf) {
      return ConfigLimiter.pin(req, res, next);
    }
    return next();
  },
  validateRequest(userValidationSchema.changePinSchema),
  userControllers.changeUserPin,
);
//delete single user by id
router.delete(
  "/:userId",
  auth("Admin", "Student"),
  userControllers.deleteSingleUserById,
);
// get all users
router.get("/", auth("Admin"), userControllers.getAllUsers);
//
// SEC-05: logs hold IPs/phones/request bodies → Admin only
router.get("/get/logs", auth("Admin"), userControllers.getUsersLogs);
// delete all users login
router.patch(
  "/device/deleteDevices",
  auth("Admin"),
  userControllers.deleteAllUsersLogin,
);
// Get User Logs

//
export const userRoutes = router;
