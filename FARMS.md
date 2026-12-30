# Farms

Three known Minecraft farms on their own server, built and measured by a script. They are the baselines from section 6 of the farm
reference: as long as they give the known numbers, the test setup can be trusted to judge new designs.

Status on 2026-12-30: **running on the server PC. All three match.** They were tested on the laptop first.

## Results

Java 26.4.1, in fast motion, after a warm-up of 5 minutes.

| Farm, items an hour | Server PC, 1 hour | Laptop | Reference |
|---|---|---|---|
| Sugar cane row, 32 plants | 112 | 106, over 3 hours | 106: 3.3 per plant, calculated |
| Iron pod, 3 villagers | 338 ingots | 337, over 3 hours and 9 nights | 240 to 400 |
| Gold farm, 4 floors | 3,085 nuggets, about 340 ingots | 2,947 and 2,980, 1 hour each | 3,262 |

Gold is 5 to 10% under its source in all three hours. The reason is not known; the site in the Nether is a different one. 20% is accepted.

## The designs

- **Sugar cane:** every plant has its own observer and piston. The first block always stays. The cane stands on mud, which is lower than a full
  block, so hoppers pick everything up through it.
- **Iron:** 11x11 floor with water and a lava blade, and a glass pod with 3 villagers, 3 beds and Walter, the zombie. Villagers can't sleep while
  they see him, and without sleep they stop calling golems. So a hopper clock closes their windows for about 18 seconds every 4 minutes.
- **Gold:** the zombified piglin by [BuildGrid](https://mcbuildgrid.com/builds/gold-farm), block for block, on the roof of the Nether. The player has to
  stand at Y 254.

## Start it on the server PC

It needs the same `.env` as the arena (`BIND_ADDRESS`, `RCON_PASSWORD`) and 4 GB of memory. In the project folder:

```powershell
docker compose -f docker-compose.farms.yml up -d --wait
```

The firewall has to allow the two new ports from the local network. Once, in PowerShell as administrator:

```powershell
New-NetFirewallRule -DisplayName "Minecraft farms" -Direction Inbound -Protocol TCP -LocalPort 25572,25582 -RemoteAddress LocalSubnet -Action Allow
```

## Build and measure

From the laptop, which finds the server PC through `SERVER_ADDRESS` in `.env`. For a farm server on the same PC, set `FARMS_HOST=127.0.0.1`.

```powershell
node farms.js build
```
```powershell
node farms.js measure
```

`measure` takes about 12 minutes on the server PC for one hour of game time and saves the numbers in `output/farms`. Add a farm (`cane`, `iron`, `gold`) to build or measure
only that one, and `--minutes 180` for a longer test. Ten minutes are too short to judge: cane then gave 120 instead of 106. `status` shows the chests and whether everyone is alive. `build` starts from scratch, so it
also empties the chests.

The farms only run while someone is near. Two stand-in players do that, `afk_farm_field` and `afk_farm_nether`. **They are gone after a restart of the
server.** `node farms.js start` brings them back, `node farms.js stop` sends them away.

## Visit them

Join port 25572 with Minecraft Java 26.4.1 and your normal account. You are in Creative mode and arrive next to the iron pod.

| Farm | Where |
|---|---|
| Iron pod | Overworld, 0 71 0 |
| Sugar cane row | Overworld, 48 64 0 |
| Gold farm | Nether, 0 128 0, on top of the bedrock |

To teleport, make yourself an operator on the PC where the server runs: `docker exec mc-farms rcon-cli "op YourName"`. Then, for the gold farm:
`/execute in minecraft:the_nether run tp @s 0 140 -25`

## Good to know

- Send commands over one RCON connection only. This server mixes up the answers when several connections ask at once.
- The land is flat and without caves, so a farm for overworld monsters would do better here than in a real world. The Nether is a normal one.
- Changing the seed or the place of the gold farm changes its number. It checks that it stands in the Nether Wastes.
