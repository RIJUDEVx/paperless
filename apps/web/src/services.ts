import { createAuth } from "@paperless/auth";
import { createDb } from "@paperless/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
