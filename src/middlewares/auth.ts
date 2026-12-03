import httpStatus from "http-status";
import jwt, { JwtPayload } from "jsonwebtoken";
import config from "../app/config";
import AppError from "../app/error/AppError";
import catchAsync from "../app/utils/catchAsync";
import { userModel } from "../app/modules/User/user.model";

type TRole = "Admin" | "Student";
const auth = (...requiredRole: TRole[]) => {
  return catchAsync(async (req, res, next) => {
    const token = req.headers.authorization;

    if (!token) {
      throw new AppError(
        httpStatus.UNAUTHORIZED,
        "unAuthorized user! Token not found",
      );
    }

    let decode: JwtPayload;
    try {
      decode = jwt.verify(
        token,
        config.jwt_access_secret as string,
      ) as JwtPayload;
    } catch (error: any) {
      throw new AppError(httpStatus.UNAUTHORIZED, error.message);
    }

    // SEC-09: re-check the account on every request (the JWT lives 30 days).
    // Outside the try above so a DB outage is a 500, not a 401.
    const dbUser = await userModel
      .findById(decode.userId)
      .select("role status isDeleted")
      .lean();
    if (!dbUser || dbUser.isDeleted) {
      throw new AppError(httpStatus.UNAUTHORIZED, "user not found!");
    }
    if (dbUser.status === "Block") {
      throw new AppError(httpStatus.UNAUTHORIZED, "You Have Been Blocked!");
    }
    // Role comes from the DB, not the token (a demoted/deleted Admin loses access now)
    const role = dbUser.role as TRole;
    if (!requiredRole.includes(role)) {
      throw new AppError(httpStatus.UNAUTHORIZED, "unAuthorized user role!");
    }

    // const req_ip = req?.ip;
    // const req_connection_remoteAddress = req?.connection?.remoteAddress;
    // const req_socket_remoteAddress = req?.socket?.remoteAddress;
    // const forwarded = req?.headers["x-forwarded-for"];
    // let forwardedIp: string;

    // if (Array.isArray(forwarded)) {
    //   // If it's an array, take the first element
    //   forwardedIp = forwarded[0];
    // } else if (typeof forwarded === "string") {
    //   // If it's a string, split it
    //   forwardedIp = forwarded.split(",")[0];
    // } else {
    //   // Fallback to req.ip
    //   forwardedIp = "none";
    // }
    // const userAgent = req?.headers["user-agent"];

    // const user = await userModel.findOne({ _id: userId });
    // if (user?.role === "Admin") {
    //   await userModel.findByIdAndUpdate(userId, {
    //     $push: {
    //       userInfo: {
    //         req_ip,
    //         req_connection_remoteAddress,
    //         req_socket_remoteAddress,
    //         forwardedIp,
    //         userAgent,
    //       },
    //     },
    //   });
    // }

    (req as any).user = { ...decode, role };
    next();
  });
};

export default auth;
