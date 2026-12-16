# World of Cricket: 3D rebuild roadmap

Stage 1 (one ground, bowler, batter, ball, swipe batting on LOW, automatic quality test) is built.

- [x] Stage 2: ball tracking (bounce marker, trail, Hawk-Eye, pitch map, wagon wheel, landing ring) and broadcast cameras (run-up, stump, side-on, spider, chase, ball-follow, fly-in, slow motion). Verified in the preview; median fps at 390x780 with 4x CPU slowdown on software WebGL: LOW 28.6, MEDIUM 12.7, HIGH 9.1, ULTRA 7.5. A real 4 GB Android phone is still untested.
- [x] Stage 3: full match rules and all modes (Quick, PvP, Practice, Super Over, Chase, T20, ODI, Test, Tournament, Series, IPL), teams, LBW, extras, home advantage, pitch wear and competition progression. All 53 rule/app tests pass; Quick Match, Chase, PvP handoff and four-innings Test flow verified in the preview. Medium T20 par remains in the V75 150 to 170 band. Median fps at 390x780 with 4x CPU slowdown on software WebGL: LOW 57.0, MEDIUM 45.3, HIGH 38.7, ULTRA 24.6. A real 4 GB Android phone is still untested.
- [x] Phase 2 (Cricket League): player bowling with an AI batter, field placement, upgrade effects, kits and looks, five league stadiums, detailed players (figureDetail 2), animated stadium, sound, replays. See CHANGES-PHASE2.md. Logic is covered by 94 tests; the 3D and touch feel are NOT yet checked on a real phone.
- [ ] Stage 4 (in progress): all fielders with catch, drop and run-out odds, running between wickets, rigged players on one shared skeleton, V74 star looks table, celebrations
- [ ] Stage 5: real MEDIUM, HIGH and ULTRA content (bloom, depth blur, reflections, crowd figures, physics for stumps on HIGH and ULTRA)
- [ ] Stage 6: all 15 stadiums, reacting crowd, weather, day and night, fireworks
- [ ] Stage 7: menus, team select, toss, scorecard, tutorial, sound, vibration, offline and install (manifest and offline worker with relative paths)

Carried over from stage 1:
- Runs inside the rope are a placeholder by distance until fielders exist (stage 4); scoring is far above par.
- Players are a procedural low-poly puppet, to be replaced by rigged models in stage 4.
- Frame rate has only been measured on the sandbox's software renderer; needs a real 4 GB Android phone.
