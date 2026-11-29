// The content calendar. Open to everyone signed in; the service shows admins everything
// and everyone else only the content in their own name.
import { Router } from "express";
import * as PostService from "../Application/Marketing/PostService";
import { me } from "./Middleware/auth";

export const marketingController = Router();

type Query = Record<string, string | undefined>;

marketingController.get("/content", async (req, res) => {
  res.json(await PostService.listPosts(me(req), req.query as Query));
});

marketingController.post("/content", async (req, res) => {
  res.status(201).json(await PostService.createPost(me(req), req.body));
});

marketingController.patch("/content/:id", async (req, res) => {
  res.json(await PostService.updatePost(me(req), String(req.params.id), req.body));
});

marketingController.post("/content/:id/status", async (req, res) => {
  res.json(await PostService.setPostStatus(me(req), String(req.params.id), req.body));
});

marketingController.delete("/content/:id", async (req, res) => {
  await PostService.deletePost(me(req), String(req.params.id));
  res.json({ ok: true });
});
