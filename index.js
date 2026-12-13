import express from "express"
import dotenv from "dotenv"
import { dbConnection } from "./dbConnection.js"
import cookieParser from "cookie-parser"
import { userRouter } from "./routes/user.router.js"
import { urlRouter } from "./routes/url.router.js"
import { ApiError } from "./utils/ApiError.js"
import cors from "cors"
import { health } from "./controllers/user.controller.js"

dotenv.config()

const app=express()

const port=process.env.PORT||8000

dbConnection().then(()=>{
    console.log("DB connected successfully")
    app.listen(port,()=>{
        console.log(`Server is running on PORT : ${port}`)
    })
})
.catch((error)=>{
    console.log("DB connection failed")
    console.log(error)
    process.exit(1);
})
app.use(cors({
    origin:process.env.CORS_ORIGIN,
    credentials:true
}))
app.use(express.json({strict:false}));
app.use(cookieParser())
app.use(express.urlencoded({extended:true}))

//it turns the null or undefined without object into the {} object
app.use((req,res,next)=>{
    req.body??={};
    next()
})
app.use("/users",userRouter)
app.use("/url",urlRouter)
app.get("/health",health)

//for the invalid url , url which are not defined 
app.use((req, res, next) => {
    next(new ApiError(404, `Route ${req.originalUrl} not found`));
});

//middleware error hadler
app.use((err, req, res, next) => {
    const statusCode = err.statusCode || 500;

    if(statusCode>=500)console.log(err);

    res.status(statusCode).json({
        success: false,
        message: statusCode>=500?"Internal Server Error":err.message,
        errors:err.errors||[]
    });
});
