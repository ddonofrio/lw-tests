# Save selections through the editor machine’s network address

The maintainer reported a rejected save after marking a street. [EDIT-02](../investigations/edit-02.md) traced it to a loopback-only check in the first import. The [editor middleware](../../editor/selections-server.mjs) now accepts a same-origin POST when both socket addresses identify the same machine. It recognizes IPv4 addresses mapped into IPv6 and keeps loopback support. Other computers remain excluded.

The [regression test](../../tests/editor-selection-store.test.mjs) reproduced the 403 before the change. All 90 editor tests and the editor build passed on Node 24. Chrome 159 saved a street on the local network URL and confirmed that a repeated name preserved the existing record.
