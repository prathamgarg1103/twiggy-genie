import type { Db } from "../db/client";
import type { InviteView, TableView } from "../http/views";
import type { User } from "./users";

/** The host and up to five friends. */
export const MAX_SEATS = 6;

const notBuilt = () => new Error("Shared tables are not built yet");

/** Everyone whose dishes go into this user's order, host first. Someone eating alone is a table for one. */
export async function party(_db: Db, _user: User): Promise<{ host: User; members: User[] }> {
  throw notBuilt();
}

export async function openTable(_db: Db, _userId: string): Promise<{ code: string }> {
  throw notBuilt();
}

export async function joinTable(_db: Db, _userId: string, _code: string): Promise<void> {
  throw notBuilt();
}

export async function leaveTable(_db: Db, _userId: string): Promise<void> {
  throw notBuilt();
}

export async function inviteView(_db: Db, _code: string): Promise<InviteView> {
  throw notBuilt();
}

export async function tableView(_db: Db, _user: User): Promise<TableView> {
  throw notBuilt();
}
