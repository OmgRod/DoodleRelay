import { createClient } from "@base44/sdk";
import { getAccessToken } from "@/lib/app-params";

export const base44 = createClient({ token: getAccessToken() ?? undefined });
