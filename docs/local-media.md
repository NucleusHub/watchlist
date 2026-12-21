# Local media (Jellyfin)

Watchlist plays a title's own file when a connected Jellyfin server has it. Jellyfin scans the folders and converts
what a browser can't play. The Watchlist server passes the video through, so clients never see Jellyfin or its API key.

## Setup

1. Run Jellyfin where it can read the files and the Watchlist server can reach it, for example:

   ```sh
   docker run -d --name jellyfin --restart unless-stopped -p 8096:8096 \
     -v jellyfin_config:/config -v jellyfin_cache:/cache -v /path/to/media:/media:ro jellyfin/jellyfin
   ```

2. Finish its setup page (no libraries needed), then create a key in Dashboard → API Keys.
3. As an admin, open Watchlist → Settings → Local media, enter the address and key, and add the folders.
   `localhost` there means the Watchlist container; use the machine's LAN address.

## Folder layout

```
/media
  /MCU Shows              <- add as shows
    /Loki/S01E01.mp4
  /Shows                  <- add as shows
    /Severance (2022)/Season 01/S01E01.mkv
  /Movies                 <- add as movies
    /MCU Movies/Iron Man (2008)/Iron Man (2008).mp4
```

- **Shows:** the folder you add must hold the shows directly. Add each group (`MCU Shows`) on its own. One level higher,
  Jellyfin takes the group for a show.
- **Movies:** group folders are fine at any level.
- Names must contain the season and episode (`S01E01`). A year in the folder name helps with common titles.

Watchlist only changes its own two Jellyfin libraries, `Watchlist Movies` and `Watchlist Shows`. Others are used but left alone.

## How it works

- Titles match by TMDb id, or by name and year when one side has no id.
- The play URL carries a signed token for one file. Anyone with the URL can watch that file until it expires (12 h).
- Saved time is stored in `playback` with this app's own link (`/watchlist/?item=<id>&play=s1e2` or `play=movie`).
