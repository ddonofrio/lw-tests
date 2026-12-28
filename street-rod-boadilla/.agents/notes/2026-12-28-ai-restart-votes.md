# Counted automatic AI restart votes

The [room service](../../game/rooms.mjs) had excluded AI drivers from restart proposals. It recorded one yes per AI driver when a human opened the vote and counted those drivers in the [majority](../../docs/architecture/escape-menus.md#restart-vote). A lone human could restart against bots immediately.

The [room tests](../../tests/game-rooms.test.mjs) reproduced the rejection and covered repeated proposals, mixed grids, ties and departures. Chrome 159 restarted a race with Vega using the compiled client and a disposable service. The browser received 21 fresh AI position corrections over the data channel after the restart. The initial check had incorrectly expected positions in HTTP responses while that channel was active.
