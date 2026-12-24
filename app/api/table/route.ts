import { userRoute } from "@/src/http/api";
import { leaveTable, openTable } from "@/src/services/table";
import { tableView } from "@/src/services/table-view";

export const GET = userRoute(async ({ db, user }) => Response.json(await tableView(db, user)));

export const POST = userRoute(async ({ db, user }) => {
  await openTable(db, user.id);
  return Response.json(await tableView(db, user));
});

/** A guest leaves. For the host, it closes the table for everyone. */
export const DELETE = userRoute(async ({ db, user }) => {
  await leaveTable(db, user.id);
  return Response.json(await tableView(db, user));
});
