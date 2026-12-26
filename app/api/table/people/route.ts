import { readBody, userRoute } from "@/src/http/api";
import { personBody } from "@/src/http/schemas";
import { addPeople } from "@/src/services/table";
import { tableView } from "@/src/services/table-view";

/** Only for the host: seats somebody who will not use the invite link, such as a parent or a child. */
export const POST = userRoute(async ({ request, db, user }) => {
  await addPeople(db, user.id, [await readBody(request, personBody)]);
  return Response.json(await tableView(db, user));
});
