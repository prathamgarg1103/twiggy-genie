import { z } from "zod";
import { readBody, userRoute } from "@/src/http/api";
import { listOrders, placeOrder } from "@/src/services/orders";

export const GET = userRoute(async ({ db, user }) => Response.json({ orders: await listOrders(db, user.id) }));

export const POST = userRoute(async ({ request, db, user }) => {
  const { confirmation_id } = await readBody(request, z.object({ confirmation_id: z.string() }));
  const result = await placeOrder(db, user.id, confirmation_id);
  return Response.json(result, { status: result.status === "PLACED" ? 201 : 200 });
});
