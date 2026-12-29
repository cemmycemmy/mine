# Minecraft AI bots

Three bots fight in a walled arena. Every 5 seconds each one sends its state to DeepSeek and gets a JSON action back.
The match is logged to `output/match_events.json` and recorded. It ends after 60 seconds, or when one bot is left.

```
minecraft-ai-bots/
├─ index.js              match flow: arena, bots, recorder, 60s loop
├─ build.js              Eiffel Tower build and time-lapse
├─ src/
│  ├─ config.js          settings from .env
│  ├─ brain.js           DeepSeek call, JSON validation, scripted fallback
│  ├─ fighter.js         one mineflayer bot (pathfinder + pvp)
│  ├─ arena.js           builds the arena and hands out kits over RCON
│  ├─ eventLog.js        match_events.json
│  ├─ tower.js           the Eiffel Tower design
│  ├─ builder.js         one flying builder bot
│  ├─ buildSite.js       clears and lays out the site
│  └─ recorders/         obs.js; viewer.js and buildFilm.js save the action, render.js + page.js draw the video
├─ docker-compose.yml    local-only Paper 1.21.1 server + match runner
├─ Dockerfile
├─ package.json
└─ .env.example
```

## Setup

```powershell
Copy-Item .env.example .env
```

Put your key in `DEEPSEEK_API_KEY`. Without a key, or when a call fails, a scripted brain decides instead.
Each decision in the log has a `source` of `deepseek` or `scripted`.

Start the arena server. It listens on `127.0.0.1:25570` only.

```powershell
docker compose up -d --wait arena
```

## Option A: record without a Minecraft client

Needs only Docker, no GPU. Movement is saved during the match, then the video is drawn frame by frame and saved as
`output/match.mp4` (1080p, 60 fps). Drawing takes a few minutes. For a quicker, lighter video, lower `VIDEO_SIZE` and
`VIDEO_FPS` in `.env`.

```powershell
docker compose run --rm match
```

## Option B: record your own Minecraft client with OBS

Needs Node.js 22+, OBS Studio 28+ and Minecraft Java 1.21.1.

1. In OBS, open **Tools > WebSocket Server Settings**, enable the server and copy the password to `OBS_PASSWORD` in `.env`.
2. Add a **Game Capture** source for the Minecraft window.
3. Set `SPECTATOR_NAME` in `.env` to your in-game name.
4. Install and start:

```powershell
npm install --omit=optional
```

```powershell
npm start
```

5. In Minecraft, join `127.0.0.1:25570`. The script waits for you, switches you to Spectator mode and moves you above the arena.
6. Press F1 to hide the HUD. OBS starts and stops by itself, and the script prints where the video was saved.

To move yourself again: `docker exec mc-ai-arena rcon-cli "tp YourName 0 73 13 facing 0 65 0"`

## Server on one PC, bots and video on another

The server PC only runs Minecraft. The other PC runs the bots, draws the video and keeps it in its own `output` folder.
Use a private network: the same home network, or a VPN such as Tailscale. Never forward these ports on your router,
because the arena accepts any player name and RCON isn't encrypted.

**Server PC:** in `.env`, set `BIND_ADDRESS` to this PC's address on that network and `RCON_PASSWORD` to a long random
password. Then start the arena:

```powershell
docker compose up -d --wait arena
```

If the bots PC cannot connect, allow TCP ports 25570 and 25580 in the server PC's firewall, from the local network only.

**Bots PC** (needs Docker Desktop): in `.env`, set `SERVER_ADDRESS` to the same address and use the same `RCON_PASSWORD`.
Then run a match or the tower build:

```powershell
docker compose -f docker-compose.laptop.yml run --rm bots
```

```powershell
docker compose -f docker-compose.laptop.yml run --rm bots node build.js
```

## Stop the arena

```powershell
docker compose down -v
```

Each run overwrites the previous video and log. Use this arena rather than a live server: the script changes
game rules and builds over the blocks around 0, 64, 0.

## Eiffel Tower build

Four bots build an 83-block-tall Eiffel Tower in creative mode, one quarter each. The build is filmed as a time-lapse and
saved as `output/eiffel.mp4`, with the log in `output/eiffel_events.json`. The bots follow a fixed design in
`src/tower.js`, so this doesn't use DeepSeek.

```powershell
docker compose run --rm match node build.js
```

This clears everything within 96 blocks of the centre of the arena server's world, so never point it at a live server.
You can visit the finished tower in Minecraft at `127.0.0.1:25570` until you stop the arena or start a new run.
