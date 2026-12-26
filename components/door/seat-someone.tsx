import { personBody } from "@/src/http/schemas";
import type { PersonInput } from "@/src/services/table";
import type { Diet } from "@/src/domain/rules";
import { Button } from "../ui";
import { Dialog } from "./dialog";
import css from "./door.module.css";
import { RulesBoard } from "./rules-board";
import { EMPTY, useRulesForm } from "./use-rules-form";

/** Seats a parent or a child without Genie. Like Genie, it starts from the host's own diet. */
export function SeatSomeone({
  diet,
  onSeat,
  onClose,
}: {
  diet: Diet;
  onSeat(person: PersonInput): Promise<void>;
  onClose(): void;
}) {
  const { draft, change, errors, failure, busy, submit } = useRulesForm({ ...EMPTY, diet });
  return (
    <Dialog title="Seat someone yourself" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) =>
          submit(event, personBody, async (person) => {
            await onSeat(person);
            onClose();
          })
        }
      >
        <RulesBoard draft={draft} errors={errors} other onChange={change}>
          {failure && (
            <p className={css.error} role="alert">
              {failure}
            </p>
          )}
          <div className={css.actions}>
            <Button type="submit" look="main" disabled={busy}>
              Seat them
            </Button>
          </div>
        </RulesBoard>
      </form>
    </Dialog>
  );
}
