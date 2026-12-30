import { config } from "./Infrastructure/Config/config";
import { connectDb } from "./Infrastructure/Database/database";
import { runMigrations } from "./Infrastructure/Database/migrations";
import { createApp } from "./Controller/app";
import { settleEveryone } from "./Application/Schedule/ShiftService";

const conn = await connectDb();
console.log(`MongoDB connected: ${conn.host}:${conn.port}/${conn.name}`);
await runMigrations();

createApp().listen(config.port, () => {
  console.log(`Apex Tasks API listening on http://localhost:${config.port} (${config.env})`);
});

/*
 * A shift ends when its page stops saying "still here", and somebody has to notice the
 * silence. Every minute, because the grace window is three: noticing late would leave a
 * shift reading as open after its person had gone, though the hours would still be right
 * (they are counted to the last beat, not to the sweep).
 *
 * Unref'd so it never holds the process open, and never allowed to throw: a failed sweep
 * is a late answer, not a reason to take the API down. The same settling runs lazily
 * wherever hours are read, so a missed tick costs nothing.
 */
const SWEEP_EVERY = 60_000;
setInterval(() => {
  void settleEveryone().catch((error) => console.error("Shift sweep failed:", error));
}, SWEEP_EVERY).unref();
