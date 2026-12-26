# Interpolate predicted rivals on the player clock

The browser now renders AI suspension and wheels between fixed ticks. It compares incoming server poses with their matching local samples, uses hysteresis for small errors and damps visible corrections independently of collision physics. Rejoins still reset the visible pose.

The two Node regression checks passed with a simulated 1.4 m correction and delayed packets in a bend. A live match across two machines remains untested.
