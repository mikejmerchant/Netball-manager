# Player instructions: what each one means

Agreed one by one with the designer, December 2026. Each entry gives the
designer's reading, then how the engine should do it. An instruction with no
value in a match is removed from the game.

Measured before the review (`insall`: goals per 100 possessions for the side
giving it, plain / suits / doesn't suit): see the commit history.

## 1. Take the safe ball (ballChoice, tier 1): keep

**Meaning:** for a player with poor passing ability. She never tries a long
pass, and holds the ball until a player closer to her comes free.

**Engine:** she does not consider a pass longer than one band, so it rules out
the long ball, whatever it looks like. She waits, inside her three seconds, for
a short option instead of throwing the risky one. The cost: the long ball is
gone when it was on, and the defence gets time to close the short options. It
should help a passer with poor accuracy and feed, whose long balls go astray or
are picked off, and cost a good passer who can hit the long ball.
