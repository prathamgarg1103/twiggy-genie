import { userRoute } from "@/src/http/api";
import { previewOrder } from "@/src/services/orders";

export const POST = userRoute(async ({ db, user }) => Response.json(await previewOrder(db, user.id)));
