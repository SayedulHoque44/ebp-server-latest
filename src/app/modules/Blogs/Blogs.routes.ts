import express from "express";
import auth from "../../../middlewares/auth";
import { BlogControllers } from "./Blogs.controller";
const router = express.Router();

router.post("/", auth("Admin"), BlogControllers.createBlog);
router.patch("/:blogId", auth("Admin"), BlogControllers.updateBlog);
router.get("/:blogId", BlogControllers.getSingleBlogById);
router.get("/", BlogControllers.getBlogsByQuery);
router.delete("/:blogId", auth("Admin"), BlogControllers.deleteBlog);

export const BlogRoutes = router;
