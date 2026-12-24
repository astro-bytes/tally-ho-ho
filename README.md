# Tally Ho Ho

An unofficial scorekeeper for the card game Skull King. Everyone bids in secret on their own phone, the bids are revealed together, and the app does the scoring. The host picks the game length, scoring and extra cards.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the screens and the connections between phones
- `game.js`: the rules and scoring
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. Not affiliated with or endorsed by Grandpa Beck's Games.
