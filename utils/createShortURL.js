import { URL as URLmodel} from "../models/url.model.js";
import { nanoid } from "nanoid";
import { ApiError } from "./ApiError.js";

const createShortURL=async(data)=>{
    for(let i=0;i<3;i++){
        try{
            return await URLmodel.create({
                ...data,
                shortId:nanoid(8)
            })
        }
        catch(err){
            const isShortIdCollision=err?.code===11000&&(
                err?.keyPattern?.shortId!==undefined||
                err?.keyValue?.shortId!==undefined
            );
            if(!isShortIdCollision)throw err
        }
    }
    throw new ApiError(500,"Failed to generate ShortId");
};
export {createShortURL}