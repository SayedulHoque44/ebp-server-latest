import express from "express";
import auth from "../../../middlewares/auth";
import validateRequest from "../../../middlewares/validateRequest";
import { QNAPdfControllers } from "./QNAPdf.controller";
import { QNAPdfValidation } from "./QNAPdf.validation";

const router = express.Router();

router.post(
  "/",
  auth("Admin"),
  validateRequest(QNAPdfValidation.createQNAPdf),
  QNAPdfControllers.createQNAPdf,
);

router.get("/", QNAPdfControllers.getAllQNAPdf);

router.delete("/:pdfId", auth("Admin"), QNAPdfControllers.deleteQNAPdf);

//
export const QNAPdfRoutes = router;
