import express from "express";
import auth from "../../../middlewares/auth";
import validateRequest from "../../../middlewares/validateRequest";
import { ArgumentControllers } from "./arguments.controller";
import { argumentsValidation } from "./arguments.validation";

const router = express.Router();

// routes
// create
router.post(
  "/",
  auth("Admin"),
  validateRequest(argumentsValidation.createArgumentSchema),
  ArgumentControllers.createArgument,
);
// get all
router.get("/", ArgumentControllers.getArgumentsByQuery);
// single get
router.get("/:argId", ArgumentControllers.getSingleArgumentById);
// update
router.patch(
  "/:argId",
  auth("Admin"),
  validateRequest(argumentsValidation.updateArgumentSchema),
  ArgumentControllers.updateArgument,
);
// delete
router.delete("/:argId", auth("Admin"), ArgumentControllers.deleteArgument);

// --------------- App
router.get("/app/query", ArgumentControllers.getArgumentsByQueryInApp);

// export route
export const argumentsRoutes = router;
