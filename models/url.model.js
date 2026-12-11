import mongoose from "mongoose";

const urlSchema=mongoose.Schema({
    shortId:{
        type:String,
        required:true,
        unique:true
    },
    redirectURL:{
        type:String,
        trim:true,
        required:true
    },
    createdBy:{
        type:mongoose.Schema.Types.ObjectId,
        ref:"user",
        required:true
    },
    visitCount: {
        type: Number,
        default: 0,
    },
    visitHistory:[
        {
            timestamp:{
                type:Date,
                default:Date.now,
            }
        }
    ]
},{timestamps:true}
);

urlSchema.index({createdBy:1,createdAt:-1})
urlSchema.index({createdBy:1,redirectURL:1},{unique:true})
const URL= mongoose.model("url",urlSchema)

export{URL}
