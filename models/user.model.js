import mongoose from "mongoose";
import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import { randomUUID } from "node:crypto"

const userSchema=new mongoose.Schema({
    fullName:{
        type:String,
        required:true,
        trim:true
    },
    username:{
        type:String,
        lowercase:true,
        required:true,
        unique:true,
        trim:true
    },
    email:{
        type:String,
        lowercase:true,
        required:true,
        unique:true,
        trim:true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        maxLength:254
    },
    password:{
        type:String,
        required:true
    },
    refreshToken:{
        type:String,
        default:null
    }
},{timestamps:true}
)

//to store the hash password of the request password from the http request
userSchema.pre("save",async function(){
    if(!this.isModified("password"))return
    this.password=await bcrypt.hash(this.password,10);
})

userSchema.methods.isPasswordCorrect=async function(password){
    return await bcrypt.compare(password,this.password);
}

userSchema.methods.generateAccessToken=function(){
    return jwt.sign(
        {
            _id:this._id,
            fullName:this.fullName,
            email:this.email,
            username:this.username
        },
        process.env.ACCESS_TOKEN_SECRET,{
            expiresIn:process.env.ACCESS_TOKEN_EXPIRY
        }
    )
}
userSchema.methods.generateRefreshToken=function(){
    return jwt.sign(
        {
            _id:this._id,
            // A unique id makes every refresh token distinct even when two
            // refreshes happen within the same JWT iat second, so rotation
            // invalidates the previous token immediately.
            jti:randomUUID(),
        },
        process.env.REFRESH_TOKEN_SECRET,{
            expiresIn:process.env.REFRESH_TOKEN_EXPIRY
        }
    )
}
const User=mongoose.model("user",userSchema);
export{User}