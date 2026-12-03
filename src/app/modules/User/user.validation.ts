import { z } from "zod";
import { userPaymentStatus, userStatus } from "./user.constant";

//register user
const registerUser = z.object({
  body: z.object({
    name: z.string(),
    phone: z.string(),
    city: z.string(),
    pin: z.number(),
  }),
});
// login user
const loginUser = z.object({
  body: z.object({
    phone: z.string(),
    pin: z.number(),
    deviceInfo: z.string(),
  }),
});
// me
const meSchema = z.object({
  body: z.object({
    deviceInfo: z.string(),
  }),
});

//
// const updateUserCourseTime = z.object({
//   startDate: z.string(),
//   endDate: z.string().optional(),
//   durationInMonths: z.number().optional(),
//   isActive: z.boolean().optional(),
//   isDeleted: z.boolean().optional(),
// });
//
// ---------- PATCH /users/:userId (SEC-02) ----------
// Bodies are validated in the controller by the caller's role (not via
// validateRequest). `.strict()` rejects any field not listed (400), so a
// student can never set role/status/paymentStatus/isDeleted/phone etc.
// `role` is not updatable by anyone through the API (owner decision 2026-12-03).

// Fields a student may change on their own profile
const studentUpdatableFields = {
  name: z.string().trim().min(1).max(50).optional(),
  email: z.union([z.literal(""), z.string().trim().email()]).optional(),
  city: z.string().trim().min(1).max(50).optional(),
  // `pin` is NOT here: PIN changes only via PATCH /users/:userId/pin (SEC-04)
  propileImageUrl: z.string().trim().max(500).optional(),
};

const studentUpdateUserBody = z.object(studentUpdatableFields).strict();

const adminUpdateUserBody = z
  .object({
    ...studentUpdatableFields,
    phone: z
      .string()
      .transform(value => value.replace(/\s/g, ""))
      .pipe(z.string().regex(/^\+?\d{8,15}$/, "Invalid phone number"))
      .optional(),
    group: z.string().trim().max(50).optional(),
    note: z.string().max(1000).optional(),
    paymantNote: z.string().max(1000).optional(),
    paymentStatus: z.enum(userPaymentStatus as [string, ...string[]]).optional(),
    status: z.enum(userStatus as [string, ...string[]]).optional(),
    isDeleted: z.boolean().optional(),
    deviceLogin: z
      .array(
        z
          .object({
            deviceInfo: z.string(),
            isDeleted: z.boolean().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

// ---------- PATCH /users/:userId/pin (SEC-04) ----------
// PIN rule (same as the web client): 4–6 digits, no leading 0,
// no digit repeated 4+ times in a row (e.g. 1111, 22222).
const pinRule = z
  .number()
  .int()
  .refine(value => /^[1-9]\d{3,5}$/.test(String(value)), {
    message: "PIN must be 4-6 digits",
  })
  .refine(value => !/(\d)\1{3,}/.test(String(value)), {
    message: "Weak PIN not allowed",
  });

const changePinSchema = z.object({
  body: z
    .object({
      // required when changing your own PIN (checked in the service)
      currentPin: z.number().int().optional(),
      newPin: pinRule,
    })
    .strict(),
});

//
export const userValidationSchema = {
  registerUser,
  loginUser,
  meSchema,
  studentUpdateUserBody,
  adminUpdateUserBody,
  changePinSchema,
};
