import express from "express";
import auth from "../../../middlewares/auth";
import validateRequest from "../../../middlewares/validateRequest";
import { ArgTopicControllers } from "./argTopics.controller";
import { argTopicValidation } from "./argTopics.validation";

const router = express.Router();

// routes
// create
router.post(
  "/",
  auth("Admin"),
  validateRequest(argTopicValidation.createArgTopicSchema),
  ArgTopicControllers.createArgTopic,
);
// get all
router.get("/", ArgTopicControllers.getArgTopicsByQuery);
router.post("/get-by-argIds", ArgTopicControllers.getArgTopicsByQuery);
// single get
router.get("/:argTopicId", ArgTopicControllers.getSingleArgTopicById);
// update
router.patch(
  "/:argTopicId",
  auth("Admin"),
  validateRequest(argTopicValidation.updateArgTopicSchema),
  ArgTopicControllers.updateArgTopic,
);
// delete
router.delete("/:argTopicId", auth("Admin"), ArgTopicControllers.deleteArgTopic);

// update theoryimages
router.patch(
  "/:argTopicId/theoryImages",
  auth("Admin"),
  validateRequest(argTopicValidation.updateArgTopicTheroyImagesSchema),
  ArgTopicControllers.addTheroyImagesInArgTopic,
);
// delete theoryimages
router.delete(
  "/:argTopicId/theoryImages",
  auth("Admin"),
  validateRequest(argTopicValidation.updateArgTopicTheroyImagesSchema),
  ArgTopicControllers.deleteTheroyImagesFromArgTopic,
);

// --------------- App
router.get("/app/query", ArgTopicControllers.getArgTopicsQueryFromDbinApp);
// export route
export const argTopicRoutes = router;
