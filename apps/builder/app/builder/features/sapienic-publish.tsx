/**
 * Sapienic Studio's Publish button (see NOTICE.md). The editor doesn't publish anything itself: the pages go to
 * Sapienic (routes/rest.sapienic.publish.ts), which builds the live site with its own renderer, checks it, and
 * publishes it on Sapienic's hosting after its review. Webstudio's own publish flow is left in the code, unused.
 */
import { useStore } from "@nanostores/react";
import { useState } from "react";
import {
  Button,
  Flex,
  Link,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Text,
  theme,
} from "@webstudio-is/design-system";
import { $hasUnsavedSyncChanges } from "@webstudio-is/sync-client";
import { $authPermit } from "~/shared/nano-states";
import { fetch } from "~/shared/fetch.client";

type Result = {
  ok: boolean;
  status?: string;
  message: string;
  next_url?: string;
  notes: string[];
};

/** Waits (up to 20 seconds) until the editor has saved every change, so Sapienic gets the latest pages. */
const saved = async () => {
  for (let i = 0; i < 80 && $hasUnsavedSyncChanges.get(); i++) {
    await new Promise((r) => setTimeout(r, 250));
  }
  return $hasUnsavedSyncChanges.get() === false;
};

export const SapienicPublishButton = () => {
  const authPermit = useStore($authPermit);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const canEdit = authPermit !== "view";

  const send = async () => {
    setBusy(true);
    setResult(undefined);
    try {
      if ((await saved()) === false) {
        setResult({
          ok: false,
          message:
            "Your latest changes haven't saved yet. Check your connection, then try again.",
          notes: [],
        });
        return;
      }
      const res = await fetch("/rest/sapienic/publish", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      setResult({
        ok: res.ok,
        status: typeof body.status === "string" ? body.status : undefined,
        message:
          (typeof body.message === "string" && body.message) ||
          (typeof body.error === "string" && body.error) ||
          (res.ok ? "Sent." : "That didn't work. Try again in a minute."),
        next_url: typeof body.next_url === "string" ? body.next_url : undefined,
        notes: Array.isArray(body.notes)
          ? body.notes.filter((n): n is string => typeof n === "string")
          : [],
      });
    } catch {
      setResult({
        ok: false,
        message: "That didn't work. Try again in a minute.",
        notes: [],
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next === false) setResult(undefined);
      }}
    >
      <PopoverTrigger asChild>
        <Button color="positive" disabled={canEdit === false}>
          Publish
        </Button>
      </PopoverTrigger>
      <PopoverContent css={{ marginRight: theme.spacing[3], width: 320 }}>
        <PopoverTitle>Publish</PopoverTitle>
        <Flex direction="column" gap="3" css={{ padding: theme.panel.padding }}>
          {result === undefined ? (
            <>
              <Text>Sapienic checks your pages, then puts them live.</Text>
              <Button
                color="positive"
                onClick={send}
                state={busy ? "pending" : undefined}
                disabled={busy}
              >
                {busy ? "Sending…" : "Send to Sapienic"}
              </Button>
            </>
          ) : (
            <>
              <Text role="status" color={result.ok ? "main" : "destructive"}>
                {result.message}
              </Text>
              {result.notes.length > 0 && (
                <Flex
                  direction="column"
                  gap="1"
                  as="ul"
                  css={{ margin: 0, paddingLeft: theme.spacing[7] }}
                >
                  {result.notes.map((note) => (
                    <Text as="li" key={note} color="subtle">
                      {note}
                    </Text>
                  ))}
                </Flex>
              )}
              {result.next_url && (
                <Link
                  href={result.next_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {result.status === "awaiting_payment"
                    ? "Pay to finish (opens in a new tab)"
                    : "See it in Sapienic (opens in a new tab)"}
                </Link>
              )}
            </>
          )}
        </Flex>
      </PopoverContent>
    </Popover>
  );
};
