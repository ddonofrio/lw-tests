# Lower Story footsteps and roughen the outdoor sound

Story footsteps now render at 40% of their previous level. The outdoor shoe adds more broadband noise to its sole impact, while indoor steps keep their short room reflection. The sound test checks that outdoor samples have a rougher attack and that peaks stay below half the previous maximum.

Validation: `node --test tests/story.test.mjs` and `npm run check` passed.
