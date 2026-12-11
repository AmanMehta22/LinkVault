import { Router } from "express";
import { verifyUser } from "../middleware/auth.middleware.js";
import { deleteURL, generateShortUrl, getURLAnalytics, getUserURLs, redirectURL } from "../controllers/url.controller.js";

const router=Router()

router.post("/generateShortId",verifyUser,generateShortUrl)
router.get('/getUserURLs',verifyUser,getUserURLs)
router.get("/redirect/:shortId",redirectURL);
router.delete("/delete/:shortId",verifyUser,deleteURL)
router.get("/analytics/:shortId",verifyUser,getURLAnalytics)

export {router as urlRouter}