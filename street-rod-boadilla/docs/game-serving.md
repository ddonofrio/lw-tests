# Serve the game client

Run `npm run game:dev` and open `http://localhost:5174/`. Start the creation viewport separately with `npm run dev`, normally on `http://localhost:5173/`. The [driving guide](game.md) covers the menu and controls.

## Shared standings

The game development and preview commands mount the [API](../game/service.mjs) on the game origin. Two PCs must use the same server. Use Node.js 24.2 or newer. The client posts to `./api/scores`. The [score service](../game/scores.mjs) keeps a SQLite database at `.data/scores.sqlite` outside the static build. Keep the directory private and backed up. Daily records follow Europe/Madrid.

The `players` table holds the identity hash, nickname and plate. The `scores` table stores independent best time and best score plus category history for each player and circuit. The `runs` table records accepted finishes and prevents duplicate retries. Inspect the records with

```sql
SELECT p.nickname, p.plate, s.track_id, s.best_time_ms, s.best_score
FROM scores s JOIN players p ON p.id = s.player_id
ORDER BY s.track_id, s.best_time_ms;
```

Story campaigns use the same SQLite file through `POST /api/story-save`. The server stores three campaign slots per anonymous driver identity in `story_saves`; names and plates are not used as keys. Autosaves happen at story transitions and completed race events. Requests are same-origin only, bounded, validated and committed transactionally. A local save is not required. Back up `scores.sqlite` to preserve both standings and Story campaigns.

Story requires the current slot schema and [campaign fields](architecture/story.md#consequences-and-persistence). The service skips invalid snapshots and performs no legacy migration. Scores and rooms start independently of the Story schema.

The browser keeps its anonymous license identifier private. Opening each circuit imports that license's old local records if no server record exists. Only an acknowledged import clears that circuit's old key. Failed writes retry while the tab stays open. The server validates checkpoint deadlines and score ranges. Driving events are client-reported, so this is a casual leaderboard. A driver who loses browser storage cannot reclaim an identity by name.

For production, run `npm run game:api` in the project checkout as an unprivileged service with `STREET_ROD_DATA` pointing to a persistent writable directory outside releases. The default listener is 127.0.0.1:5175. Serve the game and API over HTTPS. For a game hosted at `/game/`, add this location to the same Nginx server

```nginx
location ^~ /game/api/ {
    client_max_body_size 128k;
    proxy_set_header Host $http_host;
    proxy_pass http://127.0.0.1:5175/api/;
}
```

Story accepts up to 128 KiB per request for completed laps with damage. The existing static publishing job only copies the web bundle. Install the API and proxy before publishing the new client and update the service with future changes to its code or track catalogue.

## Multiplayer

The [room service](../game/rooms.mjs) handles POST requests at `./api/rooms` on the same origin. Use one running API instance for all players. SQLite holds the records. The open rooms, driver presence and live positions stay in memory and disappear on restart. The server assigns public driver IDs for rooms. It keeps a fixed grid after launch. A disconnected driver leaves after 15 seconds of inactivity. Collision response runs on each client using the other drivers' recent positions.

When the host adds an AI, the [worker](../game/ai-worker.mjs) loads the circuit from the checkout. Install dependencies with `npm ci` and run the updated API alongside the matching client. Keep `tools/ai/node-world.mjs`, `src/` and the unpacked `public/` map available to the service. The server and browsers use the [same driving policy](architecture/ai-driver.md#multiplayer). Only the server records the AI results.

The [WebRTC channel](../game/ai-channel.mjs) uses ICE Lite and unordered UDP data with zero retransmissions. The API exchanges the offer and answer over the existing room endpoint. Allow UDP ports 5180 through 5279 directly to the API machine for this transport. Behind NAT, forward the same ports and set `STREET_ROD_ICE_IP` to the reachable public IPv4 address. The HTTPS reverse proxy handles signalling. The channel uses no external STUN service. If UDP fails, the browser obtains corrections from the room snapshots.

To test on a trusted LAN, run `npm run game:build` and then `npm run game:preview -- --host 0.0.0.0` on one machine. Open the same network URL printed by Vite on both PCs. Use the existing browser origin when migrating older records. Keep preview servers off the public Internet.

## Capture one calibration lap

For Track 1 on the machine running the development game, create an empty `.tmp/calibration-armed` file before crossing the finish. Every checkpoint and the finish keep their regular deadlines. A timeout ends the race and leaves the capture armed for a retry. For unlimited calibration, write `unlimited` into the flag before selecting the track. The manual run shows infinity for Time and keeps LAP and the crossing times running. The tally and daily standings still appear. The calibration does not update personal records. The first valid finish consumes the flag, so the next run uses normal deadlines again.

The [local timing middleware](../game/calibration.mjs) accepts a single manual finish from the game on that machine. It writes the track ID, four cumulative checkpoint seconds and total seconds to `.tmp/calibration.json` and consumes the flag. The ghost can run beside the driver. Handing control to the AI disqualifies the lap.

For Track 2 use `.tmp/calibration-track-2-armed` instead. Set its contents to `unlimited` for practice. Each manual finish replaces `.tmp/calibration-track-2.json` until you remove that flag. Reload before selecting the track to pick up catalogue changes. For both tracks subtract each previous crossing from the next, starting at zero and including the finish. Round each difference up to whole seconds and put the five credits in [the catalogue](../public/tracks/index.json).

Subtract consecutive marks at full precision starting at zero, then round each difference up to the next whole second to obtain the opening time and four checkpoint credits. Move the previous capture out of the way before arming another run. The game development server blocks direct file requests for these scratch files. The deployed game has no timing endpoint.

## Build and preview

Run `npm run game:build` to write the standalone web client to `dist-game/`. Run `npm run game:preview` to serve that build locally on `http://localhost:4174/`. The creation viewport uses `npm run build`, `dist/` and `npm run preview`. [Vite static deployment guide](https://vite.dev/guide/static-deploy)

Deploy `dist-game/` to a static web server over HTTPS. Serve the HTML and `map-manifest.json` with revalidation, and give the content-addressed `map/*.bin` files a long immutable cache lifetime. Publish new packs before publishing the new manifest. [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)

## Map download and reuse

The first launch downloads the complete rendered driving map, trees and track definitions. The loader shows verified map bytes against the total size using the supplied cover art. Once the files are local, the renderer prepares the first scene and opens on the parked rally car. It decodes nearby tiles from those local files as the camera moves.

On later visits to the same origin, the client validates the current manifest and reads retained packs from the browser's Cache Storage. A map update can reuse unchanged packs. Deleted or evicted packs download again as needed. Cache Storage requires a secure context, such as HTTPS or localhost. The loader can still hold the map in session memory when persistent browser storage is unavailable. [Cache Storage](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage) · [Storage limits and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
