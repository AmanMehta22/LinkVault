import mongoose from "mongoose";
import dotenv from "dotenv"

dotenv.config()

function dbConnection(){
    return mongoose.connect(process.env.MONGODB_URI)
}
export{dbConnection}
