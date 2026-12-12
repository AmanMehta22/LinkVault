import { URL as UrlModel } from "../models/url.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { normalizeURL } from "../utils/normalizeURL.js";
import { createShortURL } from "../utils/createShortURL.js";

const buildShortUrlPayload=(req,url,alreadyExists)=>{
    const baseUrl=(process.env.BASE_URL||`${req.protocol}://${req.get("host")}`).replace(/\/+$/,"");
    return {
        ...url.toObject(),
        shortUrl:`${baseUrl}/url/redirect/${url.shortId}`,
        alreadyExists,
    };
};

const generateShortUrl=async(req,res)=>{
    const {url}=req.body;
    const user=req.user;
    if(!url)throw new ApiError(400,"URL is required");
    const normalizedUrl=normalizeURL(url)

    // One short link per user/target keeps the list free of duplicates.
    const existingUrl=await UrlModel.findOne({
        createdBy:user._id,
        redirectURL:normalizedUrl
    });
    if(existingUrl){
        return res.status(200).json(new ApiResponse(
            200,
            buildShortUrlPayload(req,existingUrl,true),
            "URL already shortened"
        ));
    }

    let newUrl;
    try{
        newUrl=await createShortURL({
            redirectURL:normalizedUrl,
            createdBy:user._id
        });
    }
    catch(err){
        // A concurrent create may win the unique (createdBy, redirectURL) index.
        if(err?.code===11000){
            const racedUrl=await UrlModel.findOne({
                createdBy:user._id,
                redirectURL:normalizedUrl
            });
            if(racedUrl){
                return res.status(200).json(new ApiResponse(
                    200,
                    buildShortUrlPayload(req,racedUrl,true),
                    "URL already shortened"
                ));
            }
        }
        throw err;
    }

    return res.status(200).json(new ApiResponse(
        200,
        buildShortUrlPayload(req,newUrl,false),
        "URL Shortened Successfully"
    ));
}

const redirectURL=async(req,res)=>{
    const {shortId}=req.params;

    const url=await UrlModel.findOneAndUpdate(
        {
            shortId
        },
        {
            $inc:{
                visitCount:1
            },
            $push:{
                visitHistory:{
                    $each: [{ timestamp: new Date() }],
                    $slice:-50,
                }
            }
        },
        {
            returnDocument:"after"
        }
    )
    if(!url)throw new ApiError(404,"URL not found");

    return res.redirect(url.redirectURL);
}

const parsePositiveInt=(value,fallback,max=Number.MAX_SAFE_INTEGER)=>{
    const parsed=Number(value);
    if(!Number.isFinite(parsed))return fallback;
    const integer=Math.floor(parsed);
    if(integer<1)return fallback;
    return Math.min(integer,max);
};

const getUserURLs=async(req,res)=>{
    const page=parsePositiveInt(req.query.page,1);
    const limit=parsePositiveInt(req.query.limit,20,100);

    const filter={createdBy:req.user._id};
    const [urls,total]=await Promise.all([
        UrlModel.find(filter)
        .sort({createdAt:-1,_id:-1})
        .skip((page-1)*limit)
        .limit(limit)
        .lean(),
        UrlModel.countDocuments(filter)
    ]);

    return res.status(200).json(new ApiResponse(200,{
        urls,
        page,
        limit,
        total,
        totalPages:Math.ceil(total/limit)
    },"URLs fetched successfully"))
}

const deleteURL=async(req,res)=>{
    const {shortId}=req.params;

    const deletedURL=await UrlModel.findOneAndDelete({
        shortId,
        createdBy:req.user._id
    })

    if(!deletedURL)throw new ApiError(404,"URL not found");

    return res.status(200).json(new ApiResponse(200,{
        shortId: deletedURL.shortId,
        redirectURL: deletedURL.redirectURL,
        deleted: true
    },"URL deleted successfully"))
}


const getURLAnalytics=async(req,res)=>{
    const {shortId}=req.params;

    const url=await UrlModel.findOne({
        shortId,
        createdBy:req.user._id
    })

    if(!url)throw new ApiError(404,"URL not found");

    return res.status(200).json(new ApiResponse(200,{
        shortId:url.shortId,
        redirectURL:url.redirectURL,
        createdBy:url.createdBy,
        visitHistory:url.visitHistory,
        visitCount:url.visitCount
    },"Analytics fetched successfully"))
}

export { generateShortUrl, redirectURL, getUserURLs, deleteURL, getURLAnalytics };