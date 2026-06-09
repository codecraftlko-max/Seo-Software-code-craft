// Loads server/.env regardless of the process working directory. Imported first
// in index.mjs so process.env is populated before any other module reads it.
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(dir, ".env") });
