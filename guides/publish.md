# Sizes, sound and publishing

| Where | size | Notes |
|---|---|---|
| Instagram feed and grid | `[1080,1350]` | the grid shows a 3:4 crop: keep the subject in the centre |
| Reel, TikTok, Shorts | `[1080,1920]` | nothing important in the top 250 and bottom 400 pixels |
| YouTube, screens | `[1920,1080]` | subject in the centre third |
| Square | `[1080,1080]` | |

- A video longer than a minute goes up as a **Reel**, not inside a post with several files. Up to 3 minutes it can still be recommended to people who do not follow; the limit changes often: check it before promising.
- **Cover**: the first frame. When a video starts and ends on its photograph the grid of the profile stays a single picture.
- A picture split over several posts: publish from the bottom right to the top left. Extra versions go out as reels removed from the grid.
- Several versions of the same song: same acts, different `music`: the picture follows the new hits by itself.
- **Sound**: `render` uses Apple's encoder on a Mac (`aac_at`, 320 kbps) and then compares the file with the song. ffmpeg's own `aac` makes clicks on hard kicks: if `sound.clean` is false, do not publish. Song around -10 LUFS with peaks under -1 dB.
- **Weight**: 1080x1350 at 30 fps, about 18 Mbps, 130 MB a minute. Points are hard to compress: do not send them through chat apps, use a cable, AirDrop or a drive.
- `flashes` above 3: soften that moment before publishing.
- Never publish for the person, and never use pictures, voices or brands that are not theirs.
