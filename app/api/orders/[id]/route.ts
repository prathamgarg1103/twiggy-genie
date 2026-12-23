import { userRoute } from "@/src/http/api";
import { trackOrder } from "@/src/services/orders";

export const GET = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await trackOrder(db, user.id, params.id)),
);
