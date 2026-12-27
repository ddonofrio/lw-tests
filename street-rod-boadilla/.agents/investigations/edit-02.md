# EDIT-02 · Saving through the editor machine's network address

**Status** Confirmed · **Stage** Verified · **Scope** Desktop editor and preview · **Opened** 2026-12-27

## Reason

The maintainer had marked a street and received “Use the local editor to save selections.”

## Explanation

Compare the same POST through loopback and through the editor machine's own interface. A local same-origin save should publish one complete selection. Other computers and unrelated origins must remain unable to write.

## Evidence

On Windows the editor entry on port 5173 served the creation viewport. The entry on 5174 served the game. With a matching Origin, posting an empty JSON object to `/__editor/selections` on 5173 returned 403 over the machine's own IPv4 address and 400 for the missing name over loopback. Neither request could write a selection.

`git log --follow -- editor/selections-server.mjs` traced the address check to the initial import `49f8968` on December 23. `git show d382338 -- vite.config.ts` showed a later change to file-serving exclusions. The [server](../../editor/selections-server.mjs) checked the socket before reading the posted sections. The original [save test](../../tests/editor-selection-store.test.mjs) exercised disk storage directly.

The initial code accepted loopback peers only. The browser connected through the machine's network interface and both ends of the connection had the same non-loopback address. Git establishes when the restriction was present. It does not record which URL the maintainer used for earlier saves.

The middleware test failed with 403 instead of 201 before the [fix](../notes/2026-12-27-editor-local-save.md). After the change, Chrome 159 opened the running editor via the same IPv4 address, selected a section on Avenida de Adolfo Suárez and saved it with a unique name. The JSON on disk matched the submitted sections. Repeating the save returned 409 and left the record intact. The test removed its own record.

## History

- 2026-12-27. Reproduced the difference on the live editor and checked the Git history.
- 2026-12-27. Confirmed the socket check as the cause and verified the corrected route in Chrome.

## Next step

Reopen if the same machine receives 403 again. Compare the socket endpoints and the browser origin with the editor URL.
