import { ApiError } from "./ApiError.js"

const validateMail=(email)=>{
    if(typeof email!=="string"||!email.trim())throw new ApiError(400,"Enter a valid mail");
    email=email.trim().toLowerCase()
    if (email.length > 254) {
        throw new ApiError(400, "Email is too long");
    }
    const emailRegex=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if(!emailRegex.test(email))throw new ApiError(400,"Invalid Mail");
    return email;
}
export {validateMail}