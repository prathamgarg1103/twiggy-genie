import { userRoute } from "@/src/http/api";
import { getMenu } from "@/src/services/catalog";

export const GET = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await getMenu(db, user, params.id)),
);
