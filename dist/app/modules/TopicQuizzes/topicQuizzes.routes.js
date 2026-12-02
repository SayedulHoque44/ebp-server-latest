"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.topicQuizzes = void 0;
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../../middlewares/auth"));
const validateRequest_1 = __importDefault(require("../../../middlewares/validateRequest"));
const topicQuizzes_controller_1 = require("./topicQuizzes.controller");
const topicQuizzes_validation_1 = require("./topicQuizzes.validation");
const router = express_1.default.Router();
// routes
// create
router.post("/", (0, auth_1.default)("Admin"), (0, validateRequest_1.default)(topicQuizzes_validation_1.argumentsValidation.createArgumentSchema), topicQuizzes_controller_1.TopicQuizControllers.createTopicQuiz);
// get all
router.get("/", topicQuizzes_controller_1.TopicQuizControllers.getTopicQuizzesByQuery);
// single get
router.get("/:topicQuizId", topicQuizzes_controller_1.TopicQuizControllers.getSingleTopicQuizById);
// update
router.patch("/:topicQuizId", (0, auth_1.default)("Admin"), (0, validateRequest_1.default)(topicQuizzes_validation_1.argumentsValidation.updateArgumentSchema), topicQuizzes_controller_1.TopicQuizControllers.updateTopicQuiz);
// random topic quizzes
router.post("/random/by-topics-ids", topicQuizzes_controller_1.TopicQuizControllers.getRandomTopicQuizzesByTopicsIds);
// random thirty quizzes - from random arguments with 2 quizzes from first 5 arguments and 1 quiz from remaining 20 arguments
router.get("/random/thirty-quizzes", topicQuizzes_controller_1.TopicQuizControllers.getRandomThirtyQuizzes);
// delete
router.delete("/:topicQuizId", (0, auth_1.default)("Admin"), topicQuizzes_controller_1.TopicQuizControllers.deleteTopicQuiz);
// --------------- App
router.get("/app/query", topicQuizzes_controller_1.TopicQuizControllers.getQuizzesQueryFromDbinApp);
// export route
exports.topicQuizzes = router;
