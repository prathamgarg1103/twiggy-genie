import { userRoute } from "@/src/http/api";
import { cancelOrder } from "@/src/services/orders";

export const POST = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await cancelOrder(db, user.id, params.id)),
);
