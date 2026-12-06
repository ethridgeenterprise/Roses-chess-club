Chess960 rules from @weshell/chess.js 1.0.0 (BSD-2-Clause), based on
Jeff Hlywa's chess.js 1.4.0. See LICENSE. The JavaScript files are unmodified
ES modules from the pinned npm package, apart from removed source-map links.

To refresh this copy after intentionally changing the pinned dependency:

    cp node_modules/@weshell/chess.js/dist/*.js public/vendor/chess960/

Keep the license alongside these files. Standard games continue to use the
existing chess-rules/chess.js; this copy handles Fischer Random games.
