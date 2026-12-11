import { Router } from "express";
import { verifyUser } from "../middleware/auth.middleware.js";
import { registerUser,loginUser,getCurrentUser,logOutCurrentUser,refreshAccessToken, health } from "../controllers/user.controller.js";

const router=Router();


router.post("/registerUser",registerUser)
router.post("/loginUser",loginUser)
router.get("/getUser",verifyUser,getCurrentUser)
router.post("/logoutUser",verifyUser,logOutCurrentUser)
router.post("/refreshToken", refreshAccessToken);
router.get("/health",health)

export{router as userRouter}