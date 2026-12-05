# Sundown

A calm card game for the whole room. Your phone is your hand, and the TV is the table.

Open Sundown on the TV, then everyone scans the QR code with their own phone. Nobody installs
an app and nobody makes an account. Each phone shows only its own cards. The TV shows the shared
table: whose turn it is, the card on top, and each player as a little coloured sun (never a face).

- **Together mode** (the heart of it): the whole family plays against the sunset. Every draw
  brings the sun a little lower. Get every hand empty before dark and everyone wins together.
  Talk it over, plan it out, help each other.
- **Classic mode:** the first one to empty their hand wins the round.
- 2 to 8 players, about age 6 and up. A round takes about 10 minutes.
- No ads, no accounts, no tracking, no notifications, no turn timer. Take your time.
- Works with a TV remote (arrows and OK), a keyboard or a mouse on the TV side.

## Rules

**The cards.** 92 in all. There are four colours, one for each time of day: **Dawn** (pink),
**Noon** (gold), **Dusk** (orange) and **Night** (blue). Each colour has the numbers 1 to 9
twice, plus one of each special card. There are also 4 **Suns**. Every colour also has its own
little picture, so nobody has to tell the colours apart by colour alone.

**On your turn,** play one card that fits the card on top:

- the same **colour**, or
- the same **number**, or a **neighbour**: one higher or one lower, in any colour. A 5 goes on a
  4, 5 or 6. 9 and 1 are neighbours too, like the sun coming round again.
- the same **special card** (Rest on Rest, for example), or
- a **Sun**, any time.

If you can't play, or you'd rather not, **draw one card**. If it fits you may play it right away,
or keep it. Then it's the next person's turn.

**Special cards**

| Card | What it does |
| --- | --- |
| Rest | The next person takes a little rest (skips a turn). |
| Turn back | Play goes the other way round the room. |
| Gift | Give one of your other cards to anyone who still has cards. |
| Swap | Give one of your cards to someone and take one of theirs, without looking. |
| Sun | Fits anything. You pick the colour that comes next. |

**Together mode.** You win or lose as a family. In Together, hands are smaller (5 cards for up to
4 players, 4 for 5 to 6, 3 for 7 to 8). The evening has a set number of draws: a *Long summer
evening* allows 9 per player, a *Gentle evening* 6 and a *Quick sunset* 4 (with a minimum for
small tables). When someone needs to draw and none are left, the sun goes down and the round is
over. Anyone who empties their hand cheers the others on, and a Gift can bring them back in.
You can play cards out loud, plan who should change the colour, and gift cards to whoever can
use them.

**Classic mode.** 7 cards each (6 for 5 to 6 players, 5 for 7 to 8). The draw pile reshuffles
when it runs out. The first one out wins.

The numbers for Together mode come from `tools/sim.js`, which plays thousands of games with simple
robot players. A Gentle evening is won about 70 to 90% of the time by robots that don't talk to
each other. A family that talks should do better.

## Run it

Sundown needs its small server, because the server keeps the cards. That way no phone can peek
at anyone else's hand.

```
npm start        # http://localhost:8788 for the TV, phones join at /play
npm test
npm run sim      # balance check for Together mode
```

There are no dependencies. Node 18 or newer is all it needs. Set `PORT` to change the port. Behind a
reverse proxy it works under any path, because every link inside the app is relative. The server
holds tables in memory only, and forgets a table a few hours after its last move.

To put Sundown inside another Node server, mount its handler under a path:

```js
const { createHandler } = require('./sundown/server.js');
const sundown = createHandler({ prefix: '/sundown' });
// in your request handler: if (sundown(req, res) !== false) return;
```

Inside a frame, Back (Escape) sends `{type: 'sundown:exit'}` to the parent page, and the parent can
send `{type: 'sundown:back'}` to ask for the same thing.

## Files

- `game.js`: the rules, with no network and no screen. Shared by the server and tests.
- `server.js`: tables, joining and moves. Each screen gets only what it may see.
- `index.html`, `js/tv.js`: the TV table.
- `play.html`, `js/phone.js`: the phone hand.
- `js/common.js`, `css/style.css`: cards, suns and looks, drawn in HTML and SVG.
- `vendor/qrcode.js`: QR codes (MIT, Kazuhiko Arase). `fonts/`: Fredoka and Nunito (OFL).

Made by Orangevie LLC. MIT licensed, see LICENSE.
