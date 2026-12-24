import { z } from "zod";
import { readBody, userRoute } from "@/src/http/api";
import { removeGuest } from "@/src/services/table";
import { tableView } from "@/src/services/table-view";

/** Only for the host. The seat is free again and the link still works. */
export const POST = userRoute(async ({ request, db, user }) => {
  const { name } = await readBody(request, z.object({ name: z.string().max(100) }));
  await removeGuest(db, user.id, name);
  return Response.json(await tableView(db, user));
});
