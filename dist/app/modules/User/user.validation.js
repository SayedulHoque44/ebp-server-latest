"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.userValidationSchema = void 0;
const zod_1 = require("zod");
const user_constant_1 = require("./user.constant");
//register user
const registerUser = zod_1.z.object({
    body: zod_1.z.object({
        name: zod_1.z.string(),
        phone: zod_1.z.string(),
        city: zod_1.z.string(),
        pin: zod_1.z.number(),
    }),
});
// login user
const loginUser = zod_1.z.object({
    body: zod_1.z.object({
        phone: zod_1.z.string(),
        pin: zod_1.z.number(),
        deviceInfo: zod_1.z.string(),
    }),
});
// me
const meSchema = zod_1.z.object({
    body: zod_1.z.object({
        deviceInfo: zod_1.z.string(),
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
    name: zod_1.z.string().trim().min(1).max(50).optional(),
    email: zod_1.z.union([zod_1.z.literal(""), zod_1.z.string().trim().email()]).optional(),
    city: zod_1.z.string().trim().min(1).max(50).optional(),
    pin: zod_1.z.number().int().min(1000).max(999999).optional(), // 4–6 digits
    propileImageUrl: zod_1.z.string().trim().max(500).optional(),
};
const studentUpdateUserBody = zod_1.z.object(studentUpdatableFields).strict();
const adminUpdateUserBody = zod_1.z
    .object(Object.assign(Object.assign({}, studentUpdatableFields), { phone: zod_1.z
        .string()
        .transform(value => value.replace(/\s/g, ""))
        .pipe(zod_1.z.string().regex(/^\+?\d{8,15}$/, "Invalid phone number"))
        .optional(), group: zod_1.z.string().trim().max(50).optional(), note: zod_1.z.string().max(1000).optional(), paymantNote: zod_1.z.string().max(1000).optional(), paymentStatus: zod_1.z.enum(user_constant_1.userPaymentStatus).optional(), status: zod_1.z.enum(user_constant_1.userStatus).optional(), isDeleted: zod_1.z.boolean().optional(), deviceLogin: zod_1.z
        .array(zod_1.z
        .object({
        deviceInfo: zod_1.z.string(),
        isDeleted: zod_1.z.boolean().optional(),
    })
        .strict())
        .optional() }))
    .strict();
//
exports.userValidationSchema = {
    registerUser,
    loginUser,
    meSchema,
    studentUpdateUserBody,
    adminUpdateUserBody,
};
