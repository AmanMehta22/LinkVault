import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import jwt from "jsonwebtoken";

const verifyUser=async(req,res,next)=>{
    const authHeader = req.headers.authorization;

    const candidates=[
        authHeader?.startsWith("Bearer ")?authHeader.slice(7):null,
        req.cookies?.accessToken
    ].filter(Boolean);

    let decodedToken;
    for(const token of candidates){
        try{
            decodedToken=jwt.verify(
                token,
                process.env.ACCESS_TOKEN_SECRET
            );
            break;
        }
        catch{

        }
    }
    if(!decodedToken)throw new ApiError(401, "Invalid access token");

    const user=await User.findById(decodedToken?._id).select("-refreshToken -password");

    if(!user)throw new ApiError(401,"Invalid access token");

    req.user=user;
    next()
}

export {verifyUser}