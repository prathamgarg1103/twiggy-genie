import { getDb } from "@/src/db/client";
import { handleMcp } from "@/src/mcp/http";

const handler = (request: Request) => handleMcp(request, getDb());

export { handler as GET, handler as POST, handler as DELETE };
