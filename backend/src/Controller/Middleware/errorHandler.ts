// Maps application, validation and database errors to JSON HTTP responses.
import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { HttpError } from "../../Application/Common/errors";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: err.issues[0]?.message ?? "Invalid input", code: "VALIDATION" });
    return;
  }
  // A schema rejecting a value is the same class of thing as Zod rejecting one, and the
  // caller can act on both. Reported as a 500 it reads as "the server is broken", which
  // sends you to the logs for what is really a bad field — and in production the real
  // message never leaves the server at all.
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    res.status(400).json({ error: first?.message ?? "Invalid input", code: "VALIDATION" });
    return;
  }
  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0] ?? "value";
    res.status(409).json({ error: `That ${field} is already in use.`, code: "DUPLICATE" });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body too large." });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
};

export const apiNotFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Not found" });
};
