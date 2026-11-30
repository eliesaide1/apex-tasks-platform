// The two endpoints the browser uses when attachments live on a disk rather than in a
// bucket: it PUTs the file here, and downloads come back through here.
//
// Mounted *before* the session and CSRF middleware, deliberately. The upload is a raw
// PUT from XMLHttpRequest carrying the file as its body — no JSON, and no
// X-Requested-With header, so the CSRF guard would refuse it. What authorises it instead
// is the signed, short-lived token in the path: it names one storage key, expires in five
// minutes, and is only ever handed out by presign(), which has already checked that the
// person may attach to that task.
import { Router } from "express";
import { receiveUpload, serveDownload } from "../Infrastructure/Storage/disk";

export const uploadController = Router();

uploadController.put("/uploads/:token", receiveUpload);
uploadController.get("/uploads/:token", serveDownload);
