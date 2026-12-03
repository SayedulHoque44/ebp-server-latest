import httpStatus from "http-status";
import Jwt, { JwtPayload } from "jsonwebtoken";
import mongoose from "mongoose";
import QueryBuilder from "../../../builder/QueryBuilder";
import config from "../../config";
import AppError from "../../error/AppError";
import { courseTimesModel } from "../courseTime/courseTime.model";
import { coursesTimeService } from "../courseTime/courseTime.service";
import { UserSearchFields } from "./user.constant";
import { TLoginuser, Tuser } from "./user.interface";
import { userLogsModel, userModel } from "./user.model";
import { checkSameDeviceFound } from "./user.utils";

// register a user
const registerUserIntoDB = async (
  payload: Pick<Tuser, "name" | "phone" | "city" | "pin">,
) => {
  // SEC-23: build the record from whitelisted fields only. role/status/
  // paymentStatus/group always come from the model defaults
  // (Student / Disabled / unPaid / Free), never from the request.
  const userData = {
    name: payload.name,
    phone: payload.phone.replace(/\s/g, ""), // remove extra space
    city: payload.city,
    pin: payload.pin,
  };
  //
  // if there any exiting phone
  const existingUser = await userModel.findOne({
    phone: userData.phone,
  });

  if (existingUser) {
    if (existingUser.isDeleted) {
      // SEC-21: never revive a soft-deleted account through register (it kept
      // role, course times and progress). An admin restores it instead.
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "This phone number is already used. Please contact Nazmul Islam to recover your account.",
      );
    } else {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `${existingUser.phone} is already exits!`,
      );
    }
  }
  // check register limit
  // Calculate the start time of the last 24 hours
  const last24Hours = new Date(); //current time

  last24Hours.setHours(last24Hours.getHours() - 24); //24h fallback from current time

  // Count registrations within the last 24 hours
  const registrationCount = await userModel.countDocuments({
    createdAt: { $gte: last24Hours },
  });

  // Check if the registration limit is reached
  if (registrationCount >= 20) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Registration limit exceeded for today. Please try again later.",
    );
  }
  //
  const user = await userModel.create(userData);
  return user;
};
// loginUser
const loginUser = async (payload: TLoginuser) => {
  const deviceLoginInfo: Partial<TLoginuser> = {};
  deviceLoginInfo.deviceInfo = payload?.deviceInfo;
  deviceLoginInfo.systemId = payload?.systemId;
  deviceLoginInfo.userIp = payload?.userIp;
  // remove extra space
  const phone = payload.phone;
  const withOutSpacePhone = phone.replace(/\s/g, "");
  payload.phone = withOutSpacePhone;
  //
  const user = await userModel
    .findOne({
      phone: payload.phone,
      isDeleted: false,
    })
    .select("+pin"); // pin is select:false; needed only for the comparison
  // check user exits
  if (!user) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "ইউজার পাওয়া যায়নি,আপনার নাম্বার আবার চেক করুন।",
    );
  }
  // check pass
  if (payload.pin !== user.pin) {
    throw new AppError(httpStatus.BAD_REQUEST, "পিন সঠিক নয়,আবার চেষ্টা করুন।");
  }
  // check is blocked
  if (user.status === "Block") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Unable to Login. Try Again Later!",
    );
  }
  // device check -->
  const allDevices = user?.deviceLogin;
  // is there any deviceLogged in and not admin
  if (user.role !== "Admin" && allDevices && allDevices.length > 0) {
    // check current device found in any previous logged devices
    const sameDevice = checkSameDeviceFound(allDevices, payload.deviceInfo);

    // device not found -> new device
    if (!sameDevice) {
      // only 2 device login permission
      if (allDevices.length >= 3) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "আপনি সর্বোচ্চ 1 টি ডিভাইসে লগ-ইন করতে পারবেন❌",
        );
      }
      // update new device info
      const newUserDevice = await userModel.findByIdAndUpdate(user.id, {
        $addToSet: {
          deviceLogin: [deviceLoginInfo],
        },
      });
      //
      if (!newUserDevice) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "নতুন ডিভাইস আপডেট করা হয়নি,আবার চেষ্টা করুন।",
        );
      }
    }
  } else {
    // new Login with no logged device
    // update new device info
    const newUserDevice = await userModel.findByIdAndUpdate(user.id, {
      $addToSet: {
        deviceLogin: [deviceLoginInfo],
      },
    });
    //
    if (!newUserDevice) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "নতুন ডিভাইস আপডেট করা হয়নি,আবার চেষ্টা করুন।",
      );
    }
  }

  const jwtPayload = {
    userId: user._id,
    phone: user.phone,
    role: user.role,
  };
  const token = Jwt.sign(jwtPayload, config.jwt_access_secret as string, {
    expiresIn: config.jwt_access_expires_in,
  });

  // check token created successfully
  if (!token) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Somthing Wrong");
  }
  // loginAttempt
  const logInAttempt = user.logInAttempt || 0;
  const updatedUser = await userModel.findByIdAndUpdate(
    user._id,
    {
      logInAttempt: logInAttempt + 1,
    },
    { new: true },
  );

  return { user: updatedUser, token };
};

// getMe from DB
const getMeFromDB = async (deviceInfo: string, phone: string) => {
  const user = await userModel.findOne({
    phone,
    deviceLogin: { $elemMatch: { deviceInfo } },
    isDeleted: false,
  });
  if (!user) {
    throw new AppError(httpStatus.UNAUTHORIZED, "user not found!");
  }
  if (user.status === "Block") {
    throw new AppError(httpStatus.UNAUTHORIZED, "You Have Been Blocked!");
  }

  // Admin: return as-is
  if (user.role === "Admin") {
    return user;
  }

  // Passed student: validate course times and return
  if (user.status === "Passed") {
    const courseTimes = await coursesTimeService.getAllCourseTimeFromDbByUserId(
      user._id.toString(),
    );
    if (!courseTimes) {
      throw new AppError(httpStatus.BAD_REQUEST, "Failed to manipulate course");
    }
    return user;
  }

  // Student (not passed): sync status with ongoing course
  const courseTimes = await coursesTimeService.getAllCourseTimeFromDbByUserId(
    user._id.toString(),
  );
  const hasOngoingCourse =
    courseTimes.length > 0 && courseTimes.some(ct => ct.status === "ONGOING");

  const shouldBeActive = hasOngoingCourse;
  const targetStatus = shouldBeActive ? "Active" : "Disabled";
  const needsUpdate = user.status !== targetStatus;

  if (needsUpdate) {
    const updatedUser = await userModel.findByIdAndUpdate(
      user._id,
      { status: targetStatus },
      { new: true },
    );
    if (!updatedUser) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Failed to update user status",
      );
    }
    return updatedUser;
  }

  return user;
};
// getMe from DB (for app – no isDeleted filter)
const getMeFromDBForApp = async (deviceInfo: string, phone: string) => {
  const user = await userModel.findOne({
    phone,
    deviceLogin: { $elemMatch: { deviceInfo } },
  });
  if (!user) {
    throw new AppError(httpStatus.UNAUTHORIZED, "user not found!");
  }
  if (user.status === "Block") {
    throw new AppError(httpStatus.UNAUTHORIZED, "You Have Been Blocked!");
  }

  // Admin: return as-is
  if (user.role === "Admin") {
    return user;
  }

  // Passed student: validate course times and return
  if (user.status === "Passed") {
    const courseTimes = await coursesTimeService.getAllCourseTimeFromDbByUserId(
      user._id.toString(),
    );
    if (!courseTimes) {
      throw new AppError(httpStatus.BAD_REQUEST, "Failed to manipulate course");
    }
    return user;
  }

  // Student (not passed): sync status with ongoing course
  const courseTimes = await coursesTimeService.getAllCourseTimeFromDbByUserId(
    user._id.toString(),
  );
  const hasOngoingCourse =
    courseTimes.length > 0 && courseTimes.some(ct => ct.status === "ONGOING");

  const targetStatus = hasOngoingCourse ? "Active" : "Disabled";
  const needsUpdate = user.status !== targetStatus;

  if (needsUpdate) {
    const updatedUser = await userModel.findByIdAndUpdate(
      user._id,
      { status: targetStatus },
      { new: true },
    );
    if (!updatedUser) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Failed to update user status",
      );
    }
    return updatedUser;
  }

  return user;
};

// get single user by id from db
const getSingleUserFromDB = async (id: string, phone: string, role: string) => {
  // SEC-04: pin only for Admin callers (admin profile view); never for students
  const userQuery = userModel.findById(id);
  if (role === "Admin") {
    userQuery.select("+pin");
  }
  const user = await userQuery.lean();

  if (!user) {
    throw new AppError(httpStatus.UNAUTHORIZED, "user not found!");
  }
  if (role !== "Admin") {
    // its Student
    if (user.phone !== phone) {
      throw new AppError(httpStatus.UNAUTHORIZED, "you are not authorised");
    }
  }
  //
  let courseTimes;
  if (user.role !== "Admin") {
    courseTimes = await courseTimesModel.find({
      userId: id,
    });
  }
  // get courseTime

  return { ...user, courseTimes };
};
// get single user by id from db
const updateSingleUserFromDB = async (
  id: string,
  decodedData: JwtPayload,
  payload: Partial<Tuser>,
) => {
  const user = await userModel.findById(id);
  // check user found
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "user not found!");
  }
  // check user role and userHimSelf (by userId from the JWT; phone can change)
  if (decodedData.role !== "Admin") {
    if (String(user._id) !== String(decodedData.userId)) {
      throw new AppError(httpStatus.UNAUTHORIZED, "you are not authorised");
    }
  }

  const { deviceLogin, ...remainingData } = payload;

  const session = await mongoose.startSession();
  try {
    session.startTransaction();

    // update premitive data --> transaction -1
    const updateRemainigData = await userModel.findByIdAndUpdate(
      id,
      remainingData,
      {
        new: true,
        runValidators: true,
        session,
      },
    );
    if (!updateRemainigData) {
      throw new AppError(httpStatus.BAD_REQUEST, "Faild to update user!");
    }
    // update non premitive data //------->
    if (deviceLogin && deviceLogin.length > 0) {
      // find deleted element
      const deletedDeviceLogins = deviceLogin
        .filter(ele => (ele as any).deviceInfo && ele.isDeleted)
        .map(ele => (ele as any).deviceInfo);
      //   // --> transaction -2
      const deleteDeviceFromDb = await userModel.findByIdAndUpdate(
        id,
        {
          $pull: {
            deviceLogin: {
              deviceInfo: {
                $in: deletedDeviceLogins,
              },
            },
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      );
      if (!deleteDeviceFromDb) {
        throw new AppError(httpStatus.BAD_REQUEST, "Faild to update user!");
      }
    }
    // update non premitive data //------->
    // if (coursesTime && coursesTime.length > 0) {
    //   // find deleted element
    //   const addCoursTime = coursesTime.filter(
    //     ele => ele.startDate && !ele.isDeleted,
    //   );
    //   // console.log(addCoursTime);
    //   //   // --> transaction - 3
    //   const addCoursTimeIntoDb = await userModel.findByIdAndUpdate(
    //     id,
    //     {
    //       $addToSet: {
    //         coursesTime: {
    //           $each: addCoursTime,
    //         },
    //       },
    //     },
    //     {
    //       new: true,
    //       runValidators: true,
    //       session,
    //     },
    //   );
    //   if (!addCoursTimeIntoDb) {
    //     throw new AppError(httpStatus.BAD_REQUEST, "Faild to update user!");
    //   }
    // }

    await session.commitTransaction();
    await session.endSession();

    const updateUser = await userModel.findById(id);
    return updateUser;
  } catch (error: any) {
    await session.abortTransaction();
    await session.endSession();
    throw new AppError(httpStatus.BAD_REQUEST, error);
  }
};
// change PIN (SEC-04): own PIN needs currentPin; Admin may set anyone's PIN.
// Always clears the target's deviceLogin, so every session of that user must
// log in again with the new PIN (getMe rejects unknown devices).
const changeUserPinFromDB = async (
  targetUserId: string,
  decodedData: JwtPayload,
  payload: { currentPin?: number; newPin: number },
) => {
  const isSelf = String(targetUserId) === String(decodedData.userId);
  if (!isSelf && decodedData.role !== "Admin") {
    throw new AppError(httpStatus.UNAUTHORIZED, "you are not authorised");
  }

  const user = await userModel
    .findOne({ _id: targetUserId, isDeleted: false })
    .select("+pin");
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "user not found!");
  }

  if (isSelf) {
    if (payload.currentPin === undefined) {
      throw new AppError(httpStatus.BAD_REQUEST, "Current PIN is required");
    }
    if (payload.currentPin !== user.pin) {
      throw new AppError(httpStatus.BAD_REQUEST, "Current PIN is incorrect");
    }
  }
  if (payload.newPin === user.pin) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "New PIN must be different from the current PIN",
    );
  }

  await userModel.findByIdAndUpdate(user._id, {
    pin: payload.newPin,
    deviceLogin: [],
  });

  return { reLoginRequired: isSelf };
};

// get single user by id from db
const getAllUserFromDB = async (query: Record<string, unknown>) => {
  const users = new QueryBuilder(userModel.find(), query)
    .search(UserSearchFields)
    .filter()
    .sort()
    .paginate()
    .fields();

  const meta = await users.countTotal();
  const result = await users.modelQuery;

  return {
    meta,
    result,
  };
};
const getUsersLogsFromDB = async (query: Record<string, unknown>) => {
  const users = new QueryBuilder(userLogsModel.find(), query)
    .search(UserSearchFields)
    .filter()
    .sort()
    .paginate()
    .fields();

  const meta = await users.countTotal();
  const result = await users.modelQuery;

  return {
    meta,
    result,
  };
};

// get single user by id from db
const deleteSingleUserFromDB = async (id: string) => {
  const user = await userModel.findById(id);
  // check user found
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "user not found!");
  }
  //
  // Soft delete + reset access, so a deleted account keeps no privileges
  // (an Admin is demoted to Student). Restore = admin sets isDeleted:false;
  // payment/status must then be set again.
  const deleteUser = await userModel.findByIdAndUpdate(id, {
    isDeleted: true,
    paymentStatus: "unPaid",
    status: "Disabled",
    role: "Student",
    deviceLogin: [],
    logInAttempt: 0,
  });
  if (!deleteUser) {
    throw new AppError(httpStatus.NOT_FOUND, "Faild to delete user !");
  }

  return null;
};

// delete all users device and sync status by ongoing course (same logic as getMeFromDB)
const deleteAllUsersLoginFromDB = async () => {
  // 1. Clear device login for all users
  const clearResult = await userModel.updateMany(
    {},
    { $set: { deviceLogin: [] } },
  );

  // 2. Sync status for students (not passed): Active if has ongoing course, else Disabled
  const students = await userModel
    .find({
      role: "Student",
      status: { $in: ["Active", "Disabled"] },
    })
    .select("_id status")
    .lean();

  type StatusUpdate = {
    updateOne: {
      filter: { _id: mongoose.Types.ObjectId };
      update: { $set: { status: "Active" | "Disabled" } };
    };
  };
  const bulkOps: StatusUpdate[] = [];

  for (const user of students) {
    const courseTimes = await coursesTimeService.getAllCourseTimeFromDbByUserId(
      user._id.toString(),
    );

    const hasOngoingCourse =
      courseTimes.length > 0 && courseTimes.some(ct => ct.status === "ONGOING");
    const targetStatus = hasOngoingCourse ? "Active" : "Disabled";
    if (user.status !== targetStatus) {
      bulkOps.push({
        updateOne: {
          filter: { _id: user._id as mongoose.Types.ObjectId },
          update: { $set: { status: targetStatus } },
        },
      });
    }
  }

  if (bulkOps.length > 0) {
    await userModel.bulkWrite(bulkOps);
  }

  return clearResult;
};
// export
export const userServices = {
  registerUserIntoDB,
  loginUser,
  getMeFromDB,
  getSingleUserFromDB,
  updateSingleUserFromDB,
  getAllUserFromDB,
  deleteSingleUserFromDB,
  deleteAllUsersLoginFromDB,
  getMeFromDBForApp,
  getUsersLogsFromDB,
  changeUserPinFromDB,
};
