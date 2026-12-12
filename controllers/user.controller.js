import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import jwt from "jsonwebtoken";
import { validateMail } from "../utils/mailValidate.js";

const generateAccessAndRefreshToken=async function(userId){
    const user=await User.findById(userId);
    if(!user)throw new ApiError(404,"User not Found");
    const accessToken=user.generateAccessToken();
    const refreshToken=user.generateRefreshToken();
    user.refreshToken=refreshToken
    await user.save({validateBeforeSave:false})
    return {accessToken,refreshToken}
}

const options = {

    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax"
};

const health=(req,res)=>{
    return res.status(200).json(new ApiResponse(200,"Server is running"))
}

const registerUser=async(req,res)=>{
    const {fullName,username,email,password}=req.body
    
    if([fullName,username,email,password].some(field=>typeof field!=="string"||!field.trim())){
        throw new ApiError(400,"All fields are required");
    }

    
    const normalizedUsername=username.trim().toLowerCase();
    const normalizedEmail=validateMail(email);

    const existedUser=await User.findOne({
        $or:[{username:normalizedUsername},{email:normalizedEmail}]
    })
    if(existedUser){
        throw new ApiError(409,"user already exist")
    }

    if (password.length < 8) {
        throw new ApiError(400, "Password must be at least 8 characters");
    }
    //hashing the original password to store the hashed password inside the database
    let user;
    try{
        user=await User.create({
            fullName:fullName.trim(),
            username:normalizedUsername,
            email:normalizedEmail,
            password
        })
    }
    catch(err){
        if(err?.code===11000){
            throw new ApiError(409,"user already exist");
        }
        if(err?.name==="ValidationError"){
            throw new ApiError(400,Object.values(err.errors)[0]?.message||"Validation failed");
        }
        throw err;
    }
    const {accessToken,refreshToken}=await generateAccessAndRefreshToken(user._id);

    const createdUser=await User.findById(user._id).select(
        "-password -refreshToken"
    )

    if(!createdUser)throw new ApiError(500,"Something went wrong while registering the user");
    return res.status(201)
    .cookie("accessToken",accessToken,options)
    .cookie("refreshToken",refreshToken,options)
    .json(
        new ApiResponse(201,{user:createdUser},"user created successfully")
    )
}

const loginUser=async(req,res)=>{
    const {username,email,password}=req.body
    
    if((!username&&!email)||(username&&email))throw new ApiError(400,"Provide either username or email");
    
    if(username!==undefined&&(typeof username!=="string"||!username.trim()))throw new ApiError(400,"Invalid Username");

    if(typeof password!=="string"||!password)throw new ApiError(400,"password is mandatory");
   
    const identifier = email ? validateMail(email) : username.trim().toLowerCase();
    
    const normalizedIdentifier=identifier.trim();

    const user=email?await User.findOne({email:normalizedIdentifier}):await User.findOne({username:normalizedIdentifier})
    
    if(!user||!(await user.isPasswordCorrect(password))){
        throw new ApiError(401,"Invalid username/email or password")
    }

    const {accessToken,refreshToken}=await generateAccessAndRefreshToken(user._id);

    const loggedinUser=await User.findById(user._id).select("-password -refreshToken");

    return res.status(200)
    .cookie("accessToken",accessToken,options)
    .cookie("refreshToken",refreshToken,options)
    .json(new ApiResponse(200,{user:loggedinUser}))
}

const logOutCurrentUser=async(req,res)=>{
    await User.findByIdAndUpdate(
        req.user._id,
        {
            $set:{
                refreshToken:null
            }
        },
        {
            returnDocument:"after"
        }
    )
    return res.status(200)
    .clearCookie("refreshToken",options)
    .clearCookie("accessToken",options)
    .json(new ApiResponse(200,{},"Logged Out Successfully"))    
}

const getCurrentUser=async(req,res)=>{
    return res.status(200).json(
        new ApiResponse(
            200,
            req.user,
            "User fetched successfully"
        )
    )
}

const refreshAccessToken=async(req,res)=>{
    const storedRefreshToken=req.cookies?.refreshToken;
    if(!storedRefreshToken)throw new ApiError(401,'Unauthorized request');

    let decodedToken;
    try{
        decodedToken=jwt.verify(storedRefreshToken,process.env.REFRESH_TOKEN_SECRET);
    }
    catch(error){
        throw new ApiError(401,"Invalid or expired refresh token");
    }

    if(!decodedToken?._id)throw new ApiError(401,"Invalid or expired refresh token")

    
    const user=(await User.findById(decodedToken._id))
    if(!user)throw new ApiError(401,"Invalid refresh token");

    if(storedRefreshToken!==user.refreshToken)throw new ApiError(401,"Refresh token is invalid or revoked");

    const {accessToken,refreshToken}=await generateAccessAndRefreshToken(user._id);

    return res.status(200)
    .cookie("refreshToken",refreshToken,options)
    .cookie("accessToken",accessToken,options)
    .json(new ApiResponse(200,{},"Token refreshed successfully"))
}

export {registerUser,loginUser,logOutCurrentUser,getCurrentUser,refreshAccessToken,health}