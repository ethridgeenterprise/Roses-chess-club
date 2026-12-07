# Aaron's Chess Room

Private two-player online chess for Robert and Rose. Classic wooden board, move validation with chess.js, Socket.IO synchronization, automatic reconnection, room invitations, check/checkmate/draw detection, promotion, castling and en passant.

## Run locally
Install Node.js 18 or later. In this folder:

```bash
npm install
npm start
```

Open http://localhost:3000. To play across the internet, deploy this Node.js project to a host supporting persistent Node processes and WebSockets (for example Render or Railway), then share the resulting HTTPS invite link. Set the start command to `npm start`.

## 3D board and pieces

- Computer games, online games and saved-game replays now have a **3D board**
  with sculpted ivory/ebony pieces, warm wood squares and brass details.
- Use **2D board** to return to the original view at any time. The selected
  view and the angled/overhead setting are remembered in the browser.
- Rotate controls and **Reset view** affect only the view. Switching views
  retains the same position, side, clock, selection and game session.
- Touch the piece or its square, then its destination, as before. The 3D
  keyboard grid supports arrows and Enter. Check and move markers are shared
  with the existing board.
- The 3D renderer loads on demand and draws only when needed. If it cannot
  load or the graphics context becomes unavailable, play continues in 2D.
- Three.js is pinned and served locally with its MIT license in
  `public/vendor/three/`; piece models and textures are generated locally.

## Fischer Random and computer draws

- Select **Fischer Random (Chess960)** before creating a private game or
  sending a challenge, or choose it on the computer screen and click **New game**.
  Both players share the same randomized arrangement. New games randomize again.
- In Chess960, tap the king and then the castling rook to castle. The king
  finishes on c/g and the rook on d/f, including stationary-king castling.
- Computer games offer **Accept draw** and **Keep playing** at threefold
  repetition or 50 moves without a pawn move or capture. Standard/rated games
  retain automatic fivefold-repetition and 75-move draws.
- **Death match** is an unrated computer option that skips repetition and
  move-count limits. Checkmate, stalemate and insufficient material still end
  play. Rated games always enforce the standard limits on the server.
- Variant and starting position are saved in PGN headers, so room recovery,
  computer sessions, downloads and replays need no new database columns.

Run regression tests with `node --test`.

## Original setup notes
- The game is in server memory. Server restarts erase games; the room is retained only while the server runs. Rooms expire after 14 days when inactive.
- Anyone with the room code can join an empty black seat. Do not post room codes publicly.
- The first creator is White. A second player is Black. Browser localStorage remembers the seat token, so returning from the same browser restores it.
- New Game resets immediately after confirmation by either player. Mutual consent and persistence are future enhancements.
- HTTPS is recommended for internet hosting.
