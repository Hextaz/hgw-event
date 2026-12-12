import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createGame,
  createQuest,
  createSubcategory,
  deleteGame,
  deleteQuest,
  deleteSubcategory,
  exportCatalog,
  importCatalog,
  listCatalog,
  listPlayerGamesWithSubcategories,
  normalizeLogoUrl,
  updateGame,
  updateQuest,
  updateSubcategory,
} from '../src/catalog.js';
import { getEventConfig, normalizeJoinUrl, normalizeProofUrl, updateEventConfig } from '../src/config.js';
import { initDb } from '../src/db.js';
import { TMNF_OFFICIAL_TRACKS } from '../src/tmnfCatalog.js';
import { archiveCurrentEdition, listArchivedEditions, startNewEdition } from '../src/editions.js';
import {
  drawDailyQuestsForUser,
  generateBalancedTeams,
  getEventSettings,
  getGlobalLeaderboard,
  getMapLeaderboard,
  getUserRegularitySummary,
  listUserSelectedSubcategories,
  recordTmnfLiveServerFinish,
  rerollDailyAssignment,
  reviewDailyAssignment,
  runNightlyDailyReset,
  saveUserSelectedGames,
  submitDailyProof,
  submitTmnfReplay,
  updateEventSettings,
  updateFallGuysScoresAndRankings,
  updateUserTmnfLogin,
} from '../src/engine.js';
import {
  createFeaturedItem,
  deleteFeaturedItem,
  importOfficialTmnfTracks,
  getFeaturedLadder,
  listFeaturedItems,
  listPendingFeaturedProofs,
  recalculateAllFeaturedStages,
  recalculateFeaturedLadder,
  reviewFeaturedSubmission,
  submitFeaturedStandard,
  updateFeaturedItem,
} from '../src/featured.js';
import { buildSampleChallengeGbx, buildSampleReplayGbx, parseChallengeGbx, parseReplayGbx } from '../src/gbx.js';
import {
  createTournament,
  deleteTournament,
  listTournamentsWithRegistrations,
  updateTournament,
  updateTournamentPlayer,
  updateTournamentRoundScores,
} from '../src/tournaments.js';

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-test-'));
  console.log(`🧪 Exécution de la suite de tests HGW dans ${tmpDir}...`);

  const { db } = initDb(tmpDir);

  // 1. Création d'un joueur et règle des 4 jeux minimum
  db.prepare(`INSERT INTO users (id, username, display_name, is_admin) VALUES ('u1', 'hextaz', 'Hextaz', 1)`).run();

  assert.throws(
    () => saveUserSelectedGames(db, 'u1', ['rocket_league', 'tmnf', 'valorant'], new Date('2026-11-16T12:00:00Z')),
    /au moins 4 jeux/,
    'Moins de 4 jeux doit être refusé'
  );

  const saved = saveUserSelectedGames(
    db,
    'u1',
    ['rocket_league', 'tmnf', 'brawlhalla', 'fall_guys'],
    new Date('2026-11-16T12:00:00Z')
  );
  assert.equal(saved.selectedGames.length, 4);
  assert.equal(saved.assignmentsCreated, 3, '3 défis doivent être tirés immédiatement à l’inscription');

  // 2. Tirage stratifié (10 + 15 + 25 = 50 pts/jour)
  const day1Quests = drawDailyQuestsForUser(db, 'u1', new Date('2026-11-16T12:00:00Z'));
  assert.equal(day1Quests.length, 3);
  assert.equal(day1Quests.reduce((acc, q) => acc + q.points, 0), 50);

  // 3. Reroll quotidien
  const questToReroll = day1Quests[0];
  const afterReroll = rerollDailyAssignment(db, 'u1', questToReroll.id, new Date('2026-11-16T12:05:00Z'));
  assert.equal(afterReroll.length, 3);
  const rerolledSlot = afterReroll.find((q) => q.difficulty === questToReroll.difficulty);
  assert.ok(rerolledSlot);
  assert.notEqual(rerolledSlot.quest_id, questToReroll.quest_id);
  assert.throws(
    () => rerollDailyAssignment(db, 'u1', afterReroll[0].id, new Date('2026-11-16T12:10:00Z')),
    /déjà utilisé votre Reroll/
  );

  // 4. Simulation des 12 jours complets
  for (let dayOffset = 1; dayOffset < 12; dayOffset++) {
    const simDate = new Date(Date.UTC(2026, 10, 16 + dayOffset, 10, 0, 0));
    const resetRes = runNightlyDailyReset(db, simDate);
    assert.equal(resetRes.usersProcessed, 1);
    const drawn = drawDailyQuestsForUser(db, 'u1', simDate);
    assert.equal(drawn.length, 3);
  }

  // 5. Soumission de preuve, refus avec motif, re-soumission et validation
  const simPlayDate = new Date(Date.UTC(2026, 10, 27, 10, 0, 0));
  const latestQuests = drawDailyQuestsForUser(db, 'u1', simPlayDate);
  const qTarget = latestQuests[0];
  submitDailyProof(db, { userId: 'u1', assignmentId: qTarget.id, proofUrl: 'https://medal.tv/clip/1', proofNote: 'Essai 1' }, simPlayDate);
  reviewDailyAssignment(db, { assignmentId: qTarget.id, action: 'reject', reviewerId: 'Modo', rejectReason: 'Coupé' });
  submitDailyProof(db, { userId: 'u1', assignmentId: qTarget.id, proofUrl: 'https://medal.tv/clip/2', proofNote: 'Complet' }, simPlayDate);
  reviewDailyAssignment(db, { assignmentId: qTarget.id, action: 'approve', reviewerId: 'Modo' });

  // 6. Connecteur TMNF .Replay.gbx : Argent (10 pts) puis Auteur (30 pts) -> delta +20 pts
  const mapA01 = listFeaturedItems(db, true).find((m) => m.id === 'medal_1')!;
  const silverReplay = buildSampleReplayGbx({
    mapUid: mapA01.uid,
    bestTimeMs: mapA01.silver_ms - 100,
    playerLogin: 'hextaz_tm',
    nonce: 'run_silver',
  });
  const subSilver = submitTmnfReplay(db, { userId: 'u1', buffer: silverReplay, fileName: 'A01_silver.Replay.gbx' }, simPlayDate);
  assert.equal(subSilver.medal, 'silver');
  assert.equal(subSilver.newPoints, 10);
  assert.equal(subSilver.deltaPoints, 10);

  assert.throws(
    () => submitTmnfReplay(db, { userId: 'u1', buffer: silverReplay, fileName: 'A01_dup.Replay.gbx' }, simPlayDate),
    /déjà été soumis/
  );

  const otherLoginReplay = buildSampleReplayGbx({
    mapUid: mapA01.uid,
    bestTimeMs: mapA01.author_ms - 200,
    playerLogin: 'autre_joueur_tm',
    nonce: 'run_spoof',
  });
  assert.throws(
    () => submitTmnfReplay(db, { userId: 'u1', buffer: otherLoginReplay, fileName: 'spoof.Replay.gbx' }, simPlayDate),
    /enregistré par le compte TMNF/
  );

  const authorReplay = buildSampleReplayGbx({
    mapUid: mapA01.uid,
    bestTimeMs: mapA01.author_ms - 150,
    playerLogin: 'hextaz_tm',
    nonce: 'run_author',
  });
  const subAuthor = submitTmnfReplay(db, { userId: 'u1', buffer: authorReplay, fileName: 'A01_author.Replay.gbx' }, simPlayDate);
  assert.equal(subAuthor.medal, 'author');
  assert.equal(subAuthor.previousPoints, 10);
  assert.equal(subAuthor.newPoints, 30);
  assert.equal(subAuthor.deltaPoints, 20);

  // 7. Tirage équilibré par Chapeaux + retouche manuelle d'équipe + Fall Guys 5-Show
  for (let i = 2; i <= 9; i++) {
    const uid = `u${i}`;
    const pool = ((i - 1) % 3) + 1;
    db.prepare(`INSERT INTO users (id, username, display_name) VALUES (?, ?, ?)`).run(uid, `player${i}`, `Player ${i}`);
    db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES ('rl_rumble', ?, ?, 1)`).run(uid, pool);
    db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES ('fall_guys', ?, ?, 1)`).run(uid, pool);
  }
  db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES ('rl_rumble', 'u1', 1, 1)`).run();
  db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES ('fall_guys', 'u1', 1, 1)`).run();

  const teamDraw = generateBalancedTeams(db, 'rl_rumble', true);
  assert.equal(teamDraw.teams.length, 3);
  for (const t of teamDraw.teams) {
    assert.equal(t.members.length, 3);
    assert.equal(t.averagePool, 2);
  }

  // Retouche manuelle d'équipe en live
  updateTournamentPlayer(db, 'rl_rumble', { userId: 'u2', teamNumber: 1 });
  const regU2 = db
    .prepare(`SELECT team_number FROM tournament_registrations WHERE tournament_id = 'rl_rumble' AND user_id = 'u2'`)
    .get() as { team_number: number };
  assert.equal(regU2.team_number, 1);

  const fgStandings = updateFallGuysScoresAndRankings(db, [
    { userId: 'u1', shows: [10, 10, 6, 6, 10] },
    { userId: 'u2', shows: [6, 6, 10, 3, 6] },
    { userId: 'u3', shows: [3, 3, 3, 3, 3] },
  ]);
  assert.equal(fgStandings[0].user_id, 'u1');
  assert.equal(fgStandings[0].round_total_score, 42);
  assert.equal(fgStandings[0].points_awarded, 200);

  const lb = getGlobalLeaderboard(db);
  assert.equal(lb.find((r) => r.id === 'u1')?.total_points, qTarget.points + 30 + 200);

  // 8. Phasage Acte 1 -> Acte 2 + Webhook XML-RPC Serveur Dédié
  const weeklyMap = listFeaturedItems(db, true).find((m) => m.is_ladder)!;
  updateEventSettings(db, { status_mode: 'week1' });
  assert.equal(getEventSettings(db).tmnf_weekly_unlocked, false);

  const weeklyReplayBuf = buildSampleReplayGbx({
    mapUid: weeklyMap.uid,
    bestTimeMs: 42100,
    playerLogin: 'hextaz_tm',
    nonce: 'week1_blocked_weekly',
  });
  assert.throws(
    () => submitTmnfReplay(db, { userId: 'u1', buffer: weeklyReplayBuf, fileName: 'weekly_s1.Replay.gbx' }),
    /Acte 2/
  );

  updateEventSettings(db, { status_mode: 'week2' });
  assert.equal(getEventSettings(db).tmnf_weekly_unlocked, true);

  const liveFinishWeekly = recordTmnfLiveServerFinish(
    db,
    {
      playerLogin: 'hextaz_tm',
      playerNickname: 'Hextaz',
      mapUid: weeklyMap.uid,
      timeMs: 41250,
    },
    simPlayDate
  );
  assert.equal(liveFinishWeekly.isPersonalBest, true);
  assert.equal(getGlobalLeaderboard(db).find((r) => r.id === 'u1')?.total_points, qTarget.points + 30 + 200 + 150);

  // 8b. Bonus Régularité (4 jours actifs -> +20 pts)
  const otherDays = db
    .prepare(`SELECT id, day_key FROM daily_assignments WHERE user_id = 'u1' AND day_key != '2026-11-27' GROUP BY day_key LIMIT 3`)
    .all() as { id: number; day_key: string }[];
  assert.equal(otherDays.length, 3);
  for (const a of otherDays) {
    db.prepare(`UPDATE daily_assignments SET status = 'open' WHERE id = ?`).run(a.id);
    submitDailyProof(db, { userId: 'u1', assignmentId: a.id, proofUrl: `https://medal.tv/clip/${a.day_key}` }, simPlayDate);
    reviewDailyAssignment(db, { assignmentId: a.id, action: 'approve', reviewerId: 'Modo' });
  }
  const regEntry = db.prepare(`SELECT points FROM points_ledger WHERE source_ref = 'regularity:tier_4:u1'`).get() as
    | { points: number }
    | undefined;
  assert.equal(regEntry?.points, 20);

  // 9. Anti-partage login TMNF + Classement piste + Verrouillage fin d'événement
  assert.throws(
    () =>
      submitTmnfReplay(
        db,
        {
          userId: 'u2',
          buffer: buildSampleReplayGbx({ mapUid: mapA01.uid, bestTimeMs: mapA01.author_ms - 500, playerLogin: 'hextaz_tm', nonce: 'stolen' }),
          fileName: 'stolen.Replay.gbx',
        },
        simPlayDate
      ),
    /appartient déjà au joueur/
  );

  submitTmnfReplay(
    db,
    {
      userId: 'u2',
      buffer: buildSampleReplayGbx({ mapUid: mapA01.uid, bestTimeMs: mapA01.gold_ms - 50, playerLogin: 'player2_tm', nonce: 'u2_gold' }),
      fileName: 'u2_gold.Replay.gbx',
    },
    simPlayDate
  );
  const mapLb = getMapLeaderboard(db, 'medal_1');
  assert.equal(mapLb.entries.length, 2);
  assert.equal(mapLb.entries[0].user_id, 'u1');
  assert.equal(mapLb.entries[0].delta_wr_ms, 0);

  updateEventSettings(db, { status_mode: 'closed' });
  assert.equal(getEventSettings(db).effective_phase, 'closed');
  assert.throws(
    () =>
      submitTmnfReplay(
        db,
        {
          userId: 'u2',
          buffer: buildSampleReplayGbx({ mapUid: mapA01.uid, bestTimeMs: mapA01.author_ms - 10, playerLogin: 'player2_tm', nonce: 'late' }),
          fileName: 'late.Replay.gbx',
        },
        simPlayDate
      ),
    /clôturé/
  );

  // 10. Parser .Challenge.gbx (Import pistes TMNF dans l'admin)
  {
    const challengeBuf = buildSampleChallengeGbx({
      mapUid: 'CUSTOM_UID_2026_ABC',
      name: '$0f0HGW $fffCircuit Test',
      author: '$ff0Hextaz',
      authorMs: 31200,
      goldMs: 33500,
      silverMs: 37000,
      bronzeMs: 44000,
    });
    const parsedChallenge = parseChallengeGbx(challengeBuf);
    assert.equal(parsedChallenge.valid, true);
    assert.equal(parsedChallenge.mapUid, 'CUSTOM_UID_2026_ABC');
    assert.equal(parsedChallenge.name, 'HGW Circuit Test');
    assert.equal(parsedChallenge.authorMs, 31200);
    assert.equal(parsedChallenge.goldMs, 33500);
    console.log('✅ Parser .Challenge.gbx (import pistes admin) OK');
  }

  // 11. Catalogue CRUD, Santé, Export / Import JSON & Seed non destructif
  {
    db.prepare(`UPDATE quests SET title = 'Titre modifié admin' WHERE id = 'wii_easy_1'`).run();
    db.prepare(`DELETE FROM quests WHERE id = 'splatoon_hard_1'`).run();
    initDb(tmpDir);
    assert.equal((db.prepare(`SELECT title FROM quests WHERE id = 'wii_easy_1'`).get() as { title: string }).title, 'Titre modifié admin');
    assert.equal(db.prepare(`SELECT 1 FROM quests WHERE id = 'splatoon_hard_1'`).get(), undefined);

    assert.throws(() => normalizeLogoUrl('javascript:alert(1)'), /invalide|https/);
    assert.throws(() => normalizeLogoUrl('http://exemple.fr/logo.png'), /https/);
    assert.equal(normalizeLogoUrl('/uploads/logos/mk_ab12.png'), '/uploads/logos/mk_ab12.png');

    const mk = createGame(db, { name: 'Mario Kart 8 Deluxe', short_name: 'Mario Kart', logo_url: 'https://cdn.exemple.fr/mk.png' });
    const q1 = createQuest(db, { game_id: mk.id, title: 'Premier tour', description: 'Finir une course 150cc dans le top 3.', difficulty: 'hard' });
    assert.equal(q1.points, 25);
    const q2 = createQuest(db, { game_id: mk.id, title: 'Jamais tiré', description: 'Ce défi ne sera jamais tiré.', difficulty: 'medium' });
    deleteQuest(db, q2.id);

    // Export / Import JSON
    const exported = exportCatalog(db, mk.id);
    assert.equal(exported.games.length, 1);
    assert.equal(exported.quests.length, 1);
    const impRes = importCatalog(db, {
      games: [{ id: 'balatro', name: 'Balatro', short_name: 'Balatro', platforms: 'PC / Mobile' }],
      quests: [
        { game_id: 'balatro', title: 'Première Mise', description: 'Gagner une partie en mise blanche.', difficulty: 'easy', unlock_week: 1 },
        { game_id: 'balatro', title: 'Acte 3 Boss', description: 'Atteindre Ante 10 en mode infini.', difficulty: 'hard', unlock_week: 3 },
      ],
    });
    assert.equal(impRes.gamesCreated, 1);
    assert.equal(impRes.questsCreated, 2);

    const cat = listCatalog(db);
    assert.ok(cat.health.warnings.some((w) => w.gameId === 'balatro'), 'Le diagnostic doit repérer les difficultés manquantes');
    console.log('✅ Catalogue : CRUD, santé, export/import JSON & seed non destructif OK');
  }

  // 12. Tournois modulaires (CRUD + scoring multi-manches sur un nouveau tournoi)
  {
    const mkTourney = createTournament(db, {
      name: 'Grand Prix Mario Kart',
      game_id: 'mario_kart',
      scheduled_label: 'Dimanche 14h',
      team_size: 2,
      scoring_mode: 'rounds',
      rounds_count: 4,
      round_presets: [
        { label: '1er', points: 15 },
        { label: '2e', points: 12 },
      ],
      bracket_url: 'https://tournamenthub.hextaz.dev/mk',
    });
    assert.equal(mkTourney.scoring_mode, 'rounds');
    assert.equal(mkTourney.rounds_count, 4);
    assert.equal(mkTourney.bracket_url, 'https://tournamenthub.hextaz.dev/mk');

    db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES (?, 'u1', 1, 1)`).run(mkTourney.id);
    db.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES (?, 'u2', 2, 1)`).run(mkTourney.id);
    const standings = updateTournamentRoundScores(db, mkTourney.id, [
      { userId: 'u1', scores: [15, 12, 15, 15] },
      { userId: 'u2', scores: [12, 15, 10, 10] },
    ]);
    assert.equal(standings[0].user_id, 'u1');
    assert.equal(standings[0].round_total_score, 57);
    assert.throws(() => deleteTournament(db, mkTourney.id), /Désactive/);
    updateTournament(db, mkTourney.id, { active: false });
    assert.ok(!listTournamentsWithRegistrations(db, false).some((t) => t.id === mkTourney.id));

    const tempT = createTournament(db, { name: 'Tournoi Éphémère' });
    deleteTournament(db, tempT.id);
    console.log('✅ Tournois modulaires : CRUD, presets, multi-manches générique & archivage OK');
  }

  // 13. Cycle Nouvelle Édition & Hall of Fame + Jeu Vedette NON-COURSE (TETR.IO en mode Standard)
  {
    const lbBefore = getGlobalLeaderboard(db);
    const editionRes = startNewEdition(db, {
      newName: 'Hextaz Games Week #2 — TETR.IO',
      leaderboard: lbBefore,
      archiveCurrent: true,
      keepTournaments: true,
      keepFeaturedItems: false,
    });

    assert.ok(editionRes.archived, 'L’édition 1 doit être archivée automatiquement');
    assert.equal(editionRes.eventConfig.effective_phase, 'draft', 'La nouvelle édition démarre en mode Préparation');
    assert.equal(editionRes.eventConfig.event_name, 'Hextaz Games Week #2 — TETR.IO');

    // Vérifier la remise à zéro des scores mais conservation des users et du catalogue
    assert.equal((db.prepare(`SELECT COUNT(*) AS c FROM points_ledger`).get() as { c: number }).c, 0);
    assert.equal((db.prepare(`SELECT COUNT(*) AS c FROM daily_assignments`).get() as { c: number }).c, 0);
    assert.ok((db.prepare(`SELECT COUNT(*) AS c FROM users`).get() as { c: number }).c >= 9, 'Les comptes Discord sont conservés');
    assert.ok((db.prepare(`SELECT COUNT(*) AS c FROM quests`).get() as { c: number }).c > 60, 'Le catalogue de défis est conservé');

    const archives = listArchivedEditions(db);
    assert.equal(archives.length, 1);
    assert.equal(archives[0].snapshot.podium[0].id, 'u1');

    // Configurer un Jeu Vedette NON-COURSE (TETR.IO, score_desc, connecteur standard) + 3 actes + barème custom
    updateEventConfig(db, {
      status_mode: 'act_2',
      acts_count: 3,
      quest_points: { easy: 15, medium: 25, hard: 40 },
      featured: {
        enabled: true,
        title: 'TETR.IO',
        subtitle: 'Défis de score Blitz & Ladder ouvert !',
        connector: 'standard',
        metric_type: 'score_desc',
        metric_unit: 'pts',
        stages_enabled: true,
        stages_title: 'Épreuves Score',
        tiers: [
          { key: 'b', label: 'Rang B', points: 10 },
          { key: 'a', label: 'Rang A', points: 20 },
          { key: 's', label: 'Rang S', points: 35 },
        ],
        ladder_enabled: true,
        ladder_title: 'Ladder Blitz 2 min',
        ladder_unlock_act: 1,
        ladder_points_scale: [120, 80, 50],
      },
    });

    const cfg2 = getEventConfig(db);
    assert.equal(cfg2.acts_count, 3);
    assert.equal(cfg2.quest_points.hard, 40);
    assert.equal(cfg2.featured.connector, 'standard');
    assert.equal(cfg2.featured.metric_type, 'score_desc');

    // Créer une épreuve paliers + un ladder TETR.IO
    const stage1 = createFeaturedItem(db, {
      code: 'BLITZ-1',
      name: 'Blitz 2 minutes',
      thresholds: { b: 50000, a: 100000, s: 180000 },
    });
    const ladder1 = createFeaturedItem(db, {
      code: 'LADDER-BLITZ',
      name: 'Record absolu Blitz',
      is_ladder: true,
    });

    // Soumission preuve standard -> en attente de modération unifiée
    const subA = submitFeaturedStandard(db, {
      userId: 'u1',
      itemId: stage1.id,
      metricValue: 115000, // Rang A (+20 pts)
      proofUrl: 'https://imgur.com/tetrio-a.png',
    });
    assert.equal(subA.status, 'pending');
    assert.equal(listPendingFeaturedProofs(db).length, 1);

    // Validation admin -> crédite +20 pts
    reviewFeaturedSubmission(db, { submissionId: subA.id, action: 'approve', reviewerId: 'Hextaz' });
    assert.equal(getGlobalLeaderboard(db).find((p) => p.id === 'u1')?.total_points, 20);

    // Amélioration vers Rang S (195000 -> 35 pts total, différentiel +15 pts)
    const subS = submitFeaturedStandard(db, {
      userId: 'u1',
      itemId: stage1.id,
      metricValue: 195000,
      proofUrl: 'https://imgur.com/tetrio-s.png',
    });
    reviewFeaturedSubmission(db, { submissionId: subS.id, action: 'approve', reviewerId: 'Hextaz' });
    assert.equal(getGlobalLeaderboard(db).find((p) => p.id === 'u1')?.total_points, 35);

    // Ladder TETR.IO (u2 bat u1 -> u2 prend 120 pts, u1 prend 80 pts)
    const ladU1 = submitFeaturedStandard(db, { userId: 'u1', itemId: ladder1.id, metricValue: 180000, proofUrl: 'https://imgur.com/l1.png' });
    const ladU2 = submitFeaturedStandard(db, { userId: 'u2', itemId: ladder1.id, metricValue: 240000, proofUrl: 'https://imgur.com/l2.png' });
    reviewFeaturedSubmission(db, { submissionId: ladU1.id, action: 'approve', reviewerId: 'Hextaz' });
    reviewFeaturedSubmission(db, { submissionId: ladU2.id, action: 'approve', reviewerId: 'Hextaz' });

    const ladBoard = recalculateFeaturedLadder(db);
    assert.equal(ladBoard[0].user_id, 'u2');
    assert.equal(ladBoard[0].projected_points, 120);
    assert.equal(ladBoard[1].user_id, 'u1');
    assert.equal(ladBoard[1].projected_points, 80);
    assert.equal(getGlobalLeaderboard(db).find((p) => p.id === 'u1')?.total_points, 35 + 80);
    assert.equal(getGlobalLeaderboard(db).find((p) => p.id === 'u2')?.total_points, 120);

    // Suppression d'une épreuve jamais utilisée
    const tmpStage = createFeaturedItem(db, { code: 'TMP', name: 'Épreuve temporaire' });
    updateFeaturedItem(db, tmpStage.id, { name: 'Épreuve renommée' });
    deleteFeaturedItem(db, tmpStage.id);
    console.log('✅ Cycle Nouvelle Édition + Hall of Fame + Jeu Vedette Standard (TETR.IO) OK');
  }

  // 14. Test de migration douce d'une ancienne base V1 (tmnf_maps + ancien CHECK points_ledger)
  {
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-legacy-'));
    fs.mkdirSync(path.join(legacyDir, 'db'), { recursive: true });
    const legacyDb = new Database(path.join(legacyDir, 'db', 'hgw.sqlite'));
    legacyDb.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL, display_name TEXT NOT NULL, avatar TEXT, tmnf_login TEXT, is_admin INTEGER NOT NULL DEFAULT 0, reroll_day_key TEXT, rerolls_used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE tmnf_maps (id TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, uid TEXT NOT NULL UNIQUE, environment TEXT NOT NULL DEFAULT 'Stadium', is_weekly INTEGER NOT NULL DEFAULT 0, author_ms INTEGER NOT NULL, gold_ms INTEGER NOT NULL, silver_ms INTEGER NOT NULL, bronze_ms INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE tmnf_submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, map_id TEXT NOT NULL, time_ms INTEGER NOT NULL, medal TEXT NOT NULL, points_awarded INTEGER NOT NULL DEFAULT 0, player_login TEXT NOT NULL, player_nickname TEXT, replay_sha256 TEXT NOT NULL UNIQUE, file_name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE points_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, source_type TEXT NOT NULL CHECK (source_type IN ('daily', 'tmnf_medal', 'tmnf_weekly', 'tournament', 'manual')), source_ref TEXT NOT NULL UNIQUE, category TEXT NOT NULL CHECK (category IN ('async', 'live')), points INTEGER NOT NULL, label TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO users (id, username, display_name, is_admin) VALUES ('leg_u1', 'legacy', 'Legacy', 1);
      INSERT INTO tmnf_maps (id, code, name, uid, is_weekly, author_ms, gold_ms, silver_ms, bronze_ms, sort_order) VALUES ('m_leg', 'LEG-01', 'Legacy Track', 'LEG_UID_1', 0, 20000, 22000, 25000, 30000, 1);
      INSERT INTO tmnf_submissions (user_id, map_id, time_ms, medal, points_awarded, player_login, replay_sha256, file_name) VALUES ('leg_u1', 'm_leg', 19500, 'author', 30, 'leg_tm', 'hash_legacy_1', 'leg.Replay.gbx');
      INSERT INTO points_ledger (user_id, source_type, source_ref, category, points, label) VALUES ('leg_u1', 'tmnf_medal', 'tmnf_medal:leg_u1:m_leg', 'async', 30, 'Legacy medal');
    `);
    legacyDb.close();

    const upgraded = initDb(legacyDir);
    const migratedItems = listFeaturedItems(upgraded.db, true);
    assert.equal(migratedItems.length, 1);
    assert.equal(migratedItems[0].external_uid, 'LEG_UID_1');
    // Doit maintenant accepter source_type = 'featured_stage'
    upgraded.db
      .prepare(`INSERT INTO points_ledger (user_id, source_type, source_ref, category, points, label) VALUES ('leg_u1', 'featured_stage', 'featured_stage:leg_u1:test', 'async', 10, 'Test migration')`)
      .run();
    upgraded.db.close();
    console.log('✅ Migration douce depuis une ancienne base SQLite V1 OK');
  }

  // 15. Sécurité URLs (proofUrl, join_url) & durcissement parser .Replay.gbx
  {
    assert.throws(() => normalizeProofUrl('javascript:alert(1)'), /https:\/\/ ou http:\/\//);
    assert.throws(() => normalizeProofUrl('data:text/html,<script>alert(1)</script>'), /https:\/\/ ou http:\/\//);
    assert.throws(() => normalizeProofUrl('not a url'), /invalide/);
    assert.equal(normalizeProofUrl('https://medal.tv/clip/ok'), 'https://medal.tv/clip/ok');
    assert.equal(normalizeProofUrl('  '), undefined);

    assert.throws(() => normalizeJoinUrl('javascript:alert(1)'), /protocole/);
    assert.equal(normalizeJoinUrl('tmtp://#join=hgw_srv'), 'tmtp://#join=hgw_srv');
    assert.equal(normalizeJoinUrl('https://trackmania.io/room'), 'https://trackmania.io/room');

    // Vrai replay TMNF (enregistré en jeu) : le login vit dans le chunk binaire 0x03093000, pas dans le XML
    const realReplay = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'A01-Race_hextaz66.Replay.Gbx'));
    const parsedReal = parseReplayGbx(realReplay);
    assert.equal(parsedReal.valid, true, parsedReal.error);
    assert.equal(parsedReal.mapUid, 'BeySZdnfuSh4nHY5xztiXLmlrXe');
    assert.equal(parsedReal.bestTimeMs, 24640);
    assert.equal(parsedReal.formattedTime, '0:24.640');
    assert.equal(parsedReal.playerLogin, 'hextaz66');
    assert.equal(parsedReal.playerNickname, 'hextaz66');
    assert.equal(parsedReal.respawns, 0);
    assert.equal(parsedReal.stuntScore, 33);
    assert.equal(parsedReal.environment, 'Stadium');

    // Chrono du XML falsifié (≠ chrono binaire) : rejet
    const tampered = Buffer.from(realReplay);
    const bestIdx = tampered.indexOf('best="24640"', 0, 'latin1');
    tampered.write('best="19640"', bestIdx, 'latin1');
    const parsedTampered = parseReplayGbx(tampered);
    assert.equal(parsedTampered.valid, false);
    assert.match(parsedTampered.error || '', /incohérent/i);

    // Login binaire absent (chunk 0x03093000 version < 6) : rejet (plus de fallback 'unknown_driver')
    const noLoginBuf = buildSampleReplayGbx({ mapUid: 'TEST_UID', bestTimeMs: 25000, playerLogin: 'x', chunkVersion: 5 });
    const parsedNoLogin = parseReplayGbx(noLoginBuf);
    assert.equal(parsedNoLogin.valid, false);
    assert.match(parsedNoLogin.error || '', /login/i);

    // En-tête tronqué : rejet propre, sans exception
    const truncated = parseReplayGbx(realReplay.subarray(0, 90));
    assert.equal(truncated.valid, false);

    // Une map .Challenge.gbx déposée comme replay : rejet explicite
    const asReplay = parseReplayGbx(
      buildSampleChallengeGbx({ mapUid: 'M', name: 'M', authorMs: 1, goldMs: 2, silverMs: 3, bronzeMs: 4 })
    );
    assert.equal(asReplay.valid, false);
    assert.match(asReplay.error || '', /Challenge/);

    const corruptRes = parseReplayGbx(Buffer.from('NOT_A_GBX_FILE'));
    assert.equal(corruptRes.valid, false);
    console.log('✅ Validation URLs (proofUrl/join_url) & durcissement parser GBX OK');
  }

  // 16. Unicité & verrouillage tmnf_login après premier replay GBX validé
  {
    const secDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-sec-'));
    const { db: secDb } = initDb(secDir);
    secDb.prepare(`INSERT INTO users (id, username, display_name, is_admin) VALUES ('p1', 'p1', 'Player 1', 0)`).run();
    secDb.prepare(`INSERT INTO users (id, username, display_name, is_admin) VALUES ('p2', 'p2', 'Player 2', 0)`).run();
    updateEventConfig(secDb, { status_mode: 'act_2' });

    updateUserTmnfLogin(secDb, 'p1', 'DriverOne');
    assert.throws(() => updateUserTmnfLogin(secDb, 'p2', 'driverone'), /déjà lié au joueur/);

    // Changement autorisé avant tout replay validé
    updateUserTmnfLogin(secDb, 'p1', 'DriverOneV2');

    // Soumission d'un premier replay validé -> verrouille le login pour non-admin
    const map1 = listFeaturedItems(secDb, true).find((m) => m.id === 'medal_1')!;
    submitTmnfReplay(
      secDb,
      {
        userId: 'p1',
        buffer: buildSampleReplayGbx({ mapUid: map1.uid, bestTimeMs: map1.gold_ms - 50, playerLogin: 'driveronev2', nonce: 'lock1' }),
        fileName: 'lock1.Replay.gbx',
      },
      new Date('2026-11-25T12:00:00Z')
    );
    assert.throws(() => updateUserTmnfLogin(secDb, 'p1', 'DriverNew'), /verrouillé/);
    // Un admin peut toujours corriger
    assert.equal(updateUserTmnfLogin(secDb, 'p1', 'DriverAdminFix', { isAdmin: true }), 'DriverAdminFix');

    // 17. Gardes de phase (draft / registration / act_1 / closed) & webhook TMNF
    const ladderMap = listFeaturedItems(secDb, true).find((m) => m.is_ladder)!;

    // En mode draft: toutes les actions joueur + webhook sont bloquées
    updateEventConfig(secDb, { status_mode: 'draft' });
    assert.deepEqual(drawDailyQuestsForUser(secDb, 'p1'), []);
    assert.throws(() => saveUserSelectedGames(secDb, 'p1', ['rocket_league', 'tmnf', 'brawlhalla', 'fall_guys']), /préparation/);
    assert.throws(
      () =>
        recordTmnfLiveServerFinish(secDb, {
          playerLogin: 'DriverAdminFix',
          mapUid: ladderMap.uid,
          timeMs: 39000,
        }),
      /clôturé ou en préparation/
    );

    // En mode registration: sélection de jeux autorisée, mais 0 défis tirés
    updateEventConfig(secDb, { status_mode: 'registration' });
    const regSaved = saveUserSelectedGames(secDb, 'p1', ['rocket_league', 'tmnf', 'brawlhalla', 'fall_guys']);
    assert.equal(regSaved.assignmentsCreated, 0);
    assert.deepEqual(drawDailyQuestsForUser(secDb, 'p1'), []);

    // En Acte I (avant ladder_unlock_act = 2): webhook sur le ladder bloqué
    updateEventConfig(secDb, { status_mode: 'act_1' });
    assert.throws(
      () =>
        recordTmnfLiveServerFinish(secDb, {
          playerLogin: 'DriverAdminFix',
          mapUid: ladderMap.uid,
          timeMs: 39000,
        }),
      /débloque/
    );

    // En mode auto pendant Acte II mais après ladder_cutoff_at: webhook sur le ladder bloqué
    updateEventConfig(secDb, {
      status_mode: 'auto',
      featured: { ladder_cutoff_at: '2026-11-24T00:00:00' },
    });
    assert.throws(
      () =>
        recordTmnfLiveServerFinish(
          secDb,
          {
            playerLogin: 'DriverAdminFix',
            mapUid: ladderMap.uid,
            timeMs: 39000,
          },
          new Date('2026-11-25T12:00:00Z')
        ),
      /clôturé/
    );

    // En mode closed: webhook bloqué
    updateEventConfig(secDb, { status_mode: 'closed' });
    assert.throws(
      () =>
        recordTmnfLiveServerFinish(secDb, {
          playerLogin: 'DriverAdminFix',
          mapUid: map1.uid,
          timeMs: map1.author_ms - 100,
        }),
      /clôturé/
    );

    // 18. Concurrence atomique / Idempotence modération + preuve XSS bloquée
    updateEventConfig(secDb, {
      status_mode: 'act_2',
      featured: { ladder_cutoff_at: '2099-01-01T00:00:00' },
    });
    const drawn = drawDailyQuestsForUser(secDb, 'p1', new Date('2026-11-25T12:00:00Z'));
    assert.equal(drawn.length, 3);
    assert.throws(
      () => submitDailyProof(secDb, { userId: 'p1', assignmentId: drawn[0].id, proofUrl: 'javascript:alert(1)' }),
      /https:\/\/ ou http:\/\//
    );
    submitDailyProof(secDb, { userId: 'p1', assignmentId: drawn[0].id, proofUrl: 'https://medal.tv/clip/safe' });
    reviewDailyAssignment(secDb, { assignmentId: drawn[0].id, action: 'approve', reviewerId: 'Admin1' });
    // Deuxième validation concurrente -> doit échouer sans modifier ni doubler les points
    assert.throws(
      () => reviewDailyAssignment(secDb, { assignmentId: drawn[0].id, action: 'reject', reviewerId: 'Admin2', rejectReason: 'Late' }),
      /déjà été traitée/
    );
    const ledgerCountAfterDouble = (
      secDb.prepare(`SELECT COUNT(*) AS c FROM points_ledger WHERE source_ref = ?`).get(`daily:${drawn[0].id}`) as { c: number }
    ).c;
    assert.equal(ledgerCountAfterDouble, 1);

    // 19. Config prizes (< 3 lots), CQS pur lecture, purge points featured désactivé, binary/time_asc, import overwrite & tournoi unchecked
    updateEventConfig(secDb, { prizes: ['Clavier mécanique', 'Tapis XL'] });
    assert.deepEqual(getEventConfig(secDb).prizes, ['Clavier mécanique', 'Tapis XL']);
    updateEventConfig(secDb, { prizes: ['Trophée unique'] });
    assert.deepEqual(getEventConfig(secDb).prizes, ['Trophée unique']);

    // CQS pur lecture: getFeaturedLadder & getUserRegularitySummary ne mutent pas points_ledger
    const ledgerBeforeRead = secDb.prepare(`SELECT COUNT(*) AS c FROM points_ledger`).get() as { c: number };
    getFeaturedLadder(secDb);
    getUserRegularitySummary(secDb, 'p1');
    const ledgerAfterRead = secDb.prepare(`SELECT COUNT(*) AS c FROM points_ledger`).get() as { c: number };
    assert.equal(ledgerAfterRead.c, ledgerBeforeRead.c);

    // En connecteur tmnf_gbx, submitFeaturedStandard est refusé
    assert.throws(
      () => submitFeaturedStandard(secDb, { userId: 'p1', itemId: map1.id, metricValue: 20000, proofUrl: 'https://imgur.com/x.png' }),
      /connecteur automatique/
    );

    // Désactivation du jeu vedette purge les points featured_stage & featured_ladder
    updateEventConfig(secDb, { featured: { enabled: false } });
    recalculateFeaturedLadder(secDb);
    recalculateAllFeaturedStages(secDb);
    const featuredPtsAfterDisable = (
      secDb
        .prepare(`SELECT COUNT(*) AS c FROM points_ledger WHERE source_type IN ('tmnf_medal', 'tmnf_weekly', 'featured_stage', 'featured_ladder')`)
        .get() as { c: number }
    ).c;
    assert.equal(featuredPtsAfterDisable, 0);

    // Connecteur standard en mode binary + time_asc + idempotence reviewFeaturedSubmission
    updateEventConfig(secDb, {
      featured: {
        enabled: true,
        connector: 'standard',
        metric_type: 'binary',
        stages_enabled: true,
        ladder_enabled: false,
        tiers: [{ key: 'done', label: 'Validé', points: 25 }],
      },
    });
    const binItem = createFeaturedItem(secDb, { code: 'BIN-1', name: 'Défi binaire' });
    const binSub = submitFeaturedStandard(secDb, { userId: 'p2', itemId: binItem.id, metricValue: 1, proofUrl: 'https://imgur.com/bin.png' });
    reviewFeaturedSubmission(secDb, { submissionId: binSub.id, action: 'approve', reviewerId: 'Admin1' });
    assert.throws(
      () => reviewFeaturedSubmission(secDb, { submissionId: binSub.id, action: 'approve', reviewerId: 'Admin2' }),
      /déjà été traitée/
    );
    assert.equal(getGlobalLeaderboard(secDb).find((u) => u.id === 'p2')?.total_points, 25);

    // Connecteur standard en mode time_asc
    updateEventConfig(secDb, {
      featured: {
        enabled: true,
        connector: 'standard',
        metric_type: 'time_asc',
        stages_enabled: true,
        tiers: [
          { key: 'silver', label: 'Argent', points: 10 },
          { key: 'gold', label: 'Or', points: 20 },
        ],
      },
    });
    const timeItem = createFeaturedItem(secDb, { code: 'RUN-1', name: 'Speedrun', thresholds: { silver: 60000, gold: 45000 } });
    const timeSub = submitFeaturedStandard(secDb, { userId: 'p2', itemId: timeItem.id, metricValue: 44500, proofUrl: 'https://imgur.com/run.png' });
    reviewFeaturedSubmission(secDb, { submissionId: timeSub.id, action: 'approve', reviewerId: 'Admin1' });
    const timeLedger = secDb
      .prepare(`SELECT points FROM points_ledger WHERE source_ref = ?`)
      .get(`featured_stage:p2:${timeItem.id}`) as { points: number } | undefined;
    assert.equal(timeLedger?.points, 20);

    // importCatalog mode overwrite_matching met à jour logo_url + difficulty + points
    const gImp = createGame(secDb, { name: 'Import Game', short_name: 'ImpG' });
    const qImp = createQuest(secDb, { game_id: gImp.id, title: 'Quête Imp', description: 'Ancienne desc', difficulty: 'easy' });
    importCatalog(secDb, {
      mode: 'overwrite_matching',
      games: [{ id: gImp.id, name: 'Import Game Updated', short_name: 'ImpG', logo_url: 'https://cdn.exemple.fr/impg.png' }],
      quests: [{ id: qImp.id, game_id: gImp.id, title: 'Quête Imp', description: 'Nouvelle desc', difficulty: 'hard' }],
    });
    const updatedGame = secDb.prepare(`SELECT logo_url FROM games WHERE id = ?`).get(gImp.id) as { logo_url: string | null };
    const updatedQuest = secDb.prepare(`SELECT difficulty, points FROM quests WHERE id = ?`).get(qImp.id) as {
      difficulty: string;
      points: number;
    };
    assert.equal(updatedGame.logo_url, 'https://cdn.exemple.fr/impg.png');
    assert.equal(updatedQuest.difficulty, 'hard');
    assert.equal(updatedQuest.points, getEventConfig(secDb).quest_points.hard);

    // Tournoi multi-manches: décocher un joueur (checked_in = 0) purge ses points & placement
    const rTourney = createTournament(secDb, { name: 'Tournoi Purge', scoring_mode: 'rounds', rounds_count: 2 });
    secDb.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES (?, 'p1', 1, 1)`).run(rTourney.id);
    secDb.prepare(`INSERT INTO tournament_registrations (tournament_id, user_id, pool, checked_in) VALUES (?, 'p2', 1, 1)`).run(rTourney.id);
    updateTournamentRoundScores(secDb, rTourney.id, [
      { userId: 'p1', scores: [10, 10] },
      { userId: 'p2', scores: [5, 5] },
    ]);
    assert.ok(secDb.prepare(`SELECT points FROM points_ledger WHERE source_ref = ?`).get(`tournament:${rTourney.id}:p2`));
    updateTournamentPlayer(secDb, rTourney.id, { userId: 'p2', checkedIn: false });
    updateTournamentRoundScores(secDb, rTourney.id, [{ userId: 'p1', scores: [10, 10] }]);
    assert.equal(secDb.prepare(`SELECT points FROM points_ledger WHERE source_ref = ?`).get(`tournament:${rTourney.id}:p2`), undefined);
    const p2Reg = secDb
      .prepare(`SELECT placement, points_awarded FROM tournament_registrations WHERE tournament_id = ? AND user_id = 'p2'`)
      .get(rTourney.id) as { placement: number | null; points_awarded: number };
    assert.equal(p2Reg.placement, null);
    assert.equal(p2Reg.points_awarded, 0);

    secDb.close();
    console.log('✅ Régression sécurité, phases, concurrence atomique, CQS, config, import & tournois OK');
  }

  // 17. Bibliothèque des 65 pistes TMNF officielles : seed réel, migration des UID fictifs, import admin
  {
    const libDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-tmnf-lib-'));
    const lib = initDb(libDir);
    const officialUids = new Set(TMNF_OFFICIAL_TRACKS.map((t) => t.uid));
    assert.equal(TMNF_OFFICIAL_TRACKS.length, 65);
    assert.equal(officialUids.size, 65);

    // Seed : les pistes à médailles d'une nouvelle installation portent les vrais UID et médailles Nadeo
    const seededStages = lib.db
      .prepare(`SELECT code, external_uid, thresholds_json FROM featured_items WHERE is_ladder = 0`)
      .all() as { code: string; external_uid: string; thresholds_json: string }[];
    assert.ok(seededStages.length > 0);
    for (const st of seededStages) assert.ok(officialUids.has(st.external_uid), `UID réel attendu pour ${st.code}`);
    const seededA01 = seededStages.find((st) => st.code === 'A01-Race');
    assert.deepEqual(JSON.parse(seededA01!.thresholds_json), { author: 24540, gold: 25870, silver: 29190, bronze: 38030 });

    // Migration : une épreuve encore porteuse d'un UID fictif (sans soumission) est corrigée au redémarrage
    lib.db
      .prepare(
        `UPDATE featured_items SET external_uid = '622_5r252525252525252525252_B08', code = 'B08-Obstacle', name = 'B08-Obstacle (Précision)', thresholds_json = '{"author":30150}' WHERE code = 'B08-Endurance'`
      )
      .run();
    lib.db
      .prepare(
        `INSERT INTO featured_items (id, code, name, description, is_ladder, external_uid, thresholds_json, metadata_json, active, sort_order)
         VALUES ('fake_used', 'C04-Race', 'C04 utilisée', '', 0, '622_5r252525252525252525252_C04', '{"author":1}', '{}', 1, 99)`
      )
      .run();
    lib.db
      .prepare(
        `INSERT INTO users (id, username, display_name) VALUES ('lib_u', 'lib', 'Lib')`
      )
      .run();
    lib.db
      .prepare(
        `INSERT INTO featured_submissions (user_id, item_id, metric_value, status, external_hash) VALUES ('lib_u', 'fake_used', 40000, 'validated', 'h_fake_used')`
      )
      .run();
    lib.db.close();
    const relaunched = initDb(libDir);
    const migrated = relaunched.db
      .prepare(`SELECT code, name, external_uid, thresholds_json FROM featured_items WHERE id = 'medal_7'`)
      .get() as { code: string; name: string; external_uid: string; thresholds_json: string };
    assert.equal(migrated.external_uid, 'u8RcNHvafbeKfHcNvgye0uq_jpb');
    assert.equal(migrated.code, 'B08-Endurance');
    assert.equal(migrated.name, 'B08-Endurance');
    assert.deepEqual(JSON.parse(migrated.thresholds_json), { author: 102500, gold: 107960, silver: 122440, bronze: 153670 });
    // Une épreuve fictive qui a déjà des soumissions n'est pas réécrite (historique préservé)
    const untouched = relaunched.db.prepare(`SELECT external_uid FROM featured_items WHERE id = 'fake_used'`).get() as {
      external_uid: string;
    };
    assert.equal(untouched.external_uid, '622_5r252525252525252525252_C04');

    // Import admin : ajoute les pistes choisies, ignore celles déjà présentes, refuse les codes inconnus
    const before = (relaunched.db.prepare(`SELECT COUNT(*) AS c FROM featured_items`).get() as { c: number }).c;
    const imported = importOfficialTmnfTracks(relaunched.db, ['E05-Endurance', 'D15-Endurance', 'B08-Endurance']);
    assert.deepEqual(imported.added.map((it) => it.code), ['D15-Endurance', 'E05-Endurance']);
    assert.deepEqual(imported.skipped, ['B08-Endurance']);
    const e05 = imported.added.find((it) => it.code === 'E05-Endurance')!;
    assert.equal(e05.external_uid, 'eMBnCjky7WmlP9G0R9xOrNFQV7c');
    assert.equal(e05.is_ladder, 0);
    assert.deepEqual(e05.thresholds, { author: 3605940, gold: 3900000, silver: 4500000, bronze: 6000000 });
    assert.equal((relaunched.db.prepare(`SELECT COUNT(*) AS c FROM featured_items`).get() as { c: number }).c, before + 2);
    assert.throws(() => importOfficialTmnfTracks(relaunched.db, ['A01-Race', 'Z99-Fake']), /Z99-Fake/);
    assert.equal(
      (relaunched.db.prepare(`SELECT COUNT(*) AS c FROM featured_items`).get() as { c: number }).c,
      before + 2,
      'un import refusé ne doit rien créer (transaction)'
    );

    // E05-Endurance dure plus d'une heure : son replay doit rester accepté par le parser
    const e05Replay = parseReplayGbx(
      buildSampleReplayGbx({ mapUid: e05.external_uid!, bestTimeMs: 3605940, playerLogin: 'endurance_tm' })
    );
    assert.equal(e05Replay.valid, true, e05Replay.error);
    assert.equal(e05Replay.formattedTime, '60:05.940');

    relaunched.db.close();
    console.log('✅ Bibliothèque TMNF officielle : seed réel, migration des UID fictifs & import admin OK');
  }

  // 18. Sous-catégories par jeu : CRUD, intégrité, tirage/reroll, jeu pack sans défi de base, nouvelle édition, JSON & migration
  {
    const subDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-subcat-'));
    const { db: subDb } = initDb(subDir);
    updateEventConfig(subDb, {
      status_mode: 'manual',
      manual_phase: 'act1',
      min_selected_games: 2,
      max_quests_per_game_per_act: 2,
      daily_quests_count: 3,
      daily_rerolls_max: 5,
    });
    const playDate = new Date('2026-11-17T12:00:00Z');

    // Désactiver les jeux seedés non universels pour maîtriser exactement le pool de test
    subDb.prepare(`UPDATE games SET active = 0 WHERE is_universal = 0`).run();
    subDb.prepare(`UPDATE quests SET active = 0 WHERE game_id IN (SELECT id FROM games WHERE is_universal = 1)`).run();

    // Jeu 1 : Splatoon (défis de base + 2 sous-catégories DLC)
    const splat = createGame(subDb, { name: 'Splatoon Test', short_name: 'SplatTest' });
    const octo = createSubcategory(subDb, splat.id, { name: 'Octo Expansion' });
    const order = createSubcategory(subDb, splat.id, { name: "Tour de l'Ordre" });

    // Refus sur Fil Rouge (universel)
    const universal = subDb.prepare(`SELECT id FROM games WHERE is_universal = 1`).get() as { id: string };
    assert.throws(() => createSubcategory(subDb, universal.id, { name: 'Interdit' }), /Fil Rouge|universel/i);

    // Refus doublon de nom sur le même jeu
    assert.throws(() => createSubcategory(subDb, splat.id, { name: 'Octo Expansion' }), /existe déjà|UNIQUE/i);

    // Jeu 2 : Pack Horreur Coop (0 défi de base, uniquement des sous-catégories)
    const horror = createGame(subDb, { name: 'Horreur Coop', short_name: 'Horreur' });
    const lethal = createSubcategory(subDb, horror.id, { name: 'Lethal Company' });
    const phasmo = createSubcategory(subDb, horror.id, { name: 'Phasmophobia' });

    // Refus cross-game : un défi d'un jeu ne peut pas pointer vers une sous-catégorie d'un autre jeu
    assert.throws(
      () =>
        createQuest(subDb, {
          game_id: horror.id,
          subcategory_id: octo.id,
          title: 'Cross game interdit',
          description: 'Une sous-catégorie d un autre jeu doit être refusée.',
          difficulty: 'easy',
        }),
      /sous-catégorie/i
    );

    // Création défis de base + DLC sur Splatoon
    const qSplatBaseEasy = createQuest(subDb, {
      game_id: splat.id,
      title: 'Base Easy Splat',
      description: 'Défi de base facile Splatoon accessible sans DLC.',
      difficulty: 'easy',
    });
    const qSplatBaseMed = createQuest(subDb, {
      game_id: splat.id,
      title: 'Base Med Splat',
      description: 'Défi de base moyen Splatoon accessible sans DLC.',
      difficulty: 'medium',
    });
    const qSplatBaseHard = createQuest(subDb, {
      game_id: splat.id,
      title: 'Base Hard Splat',
      description: 'Défi de base difficile Splatoon accessible sans DLC.',
      difficulty: 'hard',
    });
    const qOctoEasy = createQuest(subDb, {
      game_id: splat.id,
      subcategory_id: octo.id,
      title: 'Octo Easy',
      description: 'Défi DLC Octo Expansion facile pour test.',
      difficulty: 'easy',
    });
    const qOrderHard = createQuest(subDb, {
      game_id: splat.id,
      subcategory_id: order.id,
      title: 'Tour Ordre Hard',
      description: 'Défi DLC Tour de l Ordre difficile pour test.',
      difficulty: 'hard',
    });

    // Création défis uniquement en sous-catégories sur Horreur Coop
    const qLethalEasy = createQuest(subDb, {
      game_id: horror.id,
      subcategory_id: lethal.id,
      title: 'Quota Lethal',
      description: 'Atteindre le premier quota dans Lethal Company.',
      difficulty: 'easy',
    });
    const qLethalMed = createQuest(subDb, {
      game_id: horror.id,
      subcategory_id: lethal.id,
      title: 'Quota Lethal Med',
      description: 'Survivre à une lune brumeuse dans Lethal Company.',
      difficulty: 'medium',
    });
    const qLethalHard = createQuest(subDb, {
      game_id: horror.id,
      subcategory_id: lethal.id,
      title: 'Quota Lethal Hard',
      description: 'Survivre à une éclipse sur Titan dans Lethal Company.',
      difficulty: 'hard',
    });
    const qPhasmoEasy = createQuest(subDb, {
      game_id: horror.id,
      subcategory_id: phasmo.id,
      title: 'Fantôme Phasmo',
      description: 'Identifier un fantôme en Cauchemar sur Phasmophobia.',
      difficulty: 'easy',
    });

    // Refus de suppression d'une sous-catégorie tant que des défis y sont rattachés
    assert.throws(() => deleteSubcategory(subDb, octo.id), /défi|rattaché/i);

    // Renommage + suppression d'une sous-catégorie vide
    const tempSub = createSubcategory(subDb, splat.id, { name: 'Temporaire' });
    const renamedSub = updateSubcategory(subDb, tempSub.id, { name: 'Temporaire Renommée' });
    assert.equal(renamedSub.name, 'Temporaire Renommée');
    assert.deepEqual(deleteSubcategory(subDb, tempSub.id), { deleted: true });

    // Refus updateQuest cross-game subcategory
    assert.throws(() => updateQuest(subDb, qSplatBaseEasy.id, { subcategory_id: lethal.id }), /sous-catégorie/i);

    // Joueur A : coche Horreur Coop SANS sous-catégorie -> doit être refusé (0 défi de base)
    subDb.prepare(`INSERT INTO users (id, username, display_name) VALUES ('sub_u1', 'ink', 'Inkling')`).run();
    assert.throws(
      () => saveUserSelectedGames(subDb, 'sub_u1', [splat.id, horror.id], playDate, []),
      /sous-catégorie/i,
      'Un jeu pack sans défi de base ne peut pas être coché sans sous-catégorie'
    );

    // Joueur A coche Splatoon (sans DLC) + Horreur Coop (uniquement Lethal Company) + envoie une sous-catégorie orpheline/inexistante
    const savedA = saveUserSelectedGames(subDb, 'sub_u1', [splat.id, horror.id], playDate, [lethal.id, 'inexistante']);
    assert.deepEqual(savedA.selectedGames.sort(), [horror.id, splat.id].sort());
    assert.deepEqual(savedA.selectedSubcategories, [lethal.id]);

    // Vérifier tirage initial + reroll : aucun défi Octo, Tour de l'Ordre ou Phasmophobia ne doit JAMAIS sortir
    const forbiddenIds = new Set([qOctoEasy.id, qOrderHard.id, qPhasmoEasy.id]);
    const drawnA = drawDailyQuestsForUser(subDb, 'sub_u1', playDate);
    assert.equal(drawnA.length, 3);
    for (const a of drawnA) {
      assert.ok(!forbiddenIds.has(a.quest_id), `Défi non coché tiré par erreur: ${a.quest_id}`);
      if (a.quest_id === qLethalEasy.id || a.quest_id === qLethalMed.id || a.quest_id === qLethalHard.id) {
        assert.equal(a.subcategory_id, lethal.id);
        assert.equal(a.subcategory_name, 'Lethal Company');
      }
    }

    // Reroll d'un défi easy : ne doit JAMAIS tomber sur Octo Easy ni Phasmo Easy
    const easySlot = drawnA.find((a) => a.difficulty === 'easy')!;
    const afterRerollA = rerollDailyAssignment(subDb, 'sub_u1', easySlot.id, playDate);
    for (const a of afterRerollA) {
      assert.ok(!forbiddenIds.has(a.quest_id), `Défi non coché tiré lors d'un reroll: ${a.quest_id}`);
    }

    // Joueur B coche Splatoon + Octo Expansion + Horreur + Lethal, mais on désactive tous les autres easy pour prouver qu'Octo Easy est bien tirable
    subDb.prepare(`INSERT INTO users (id, username, display_name) VALUES ('sub_u2', 'octo', 'Octaling')`).run();
    saveUserSelectedGames(subDb, 'sub_u2', [splat.id, horror.id], playDate, [octo.id, lethal.id]);
    // Désactiver les 2 autres easy temporairement et tirer un nouveau jour -> Octo Easy DOIT sortir
    updateQuest(subDb, qSplatBaseEasy.id, { active: false });
    updateQuest(subDb, qLethalEasy.id, { active: false });
    const day2 = new Date('2026-11-18T12:00:00Z');
    const drawnB = drawDailyQuestsForUser(subDb, 'sub_u2', day2);
    const octoDrawn = drawnB.find((a) => a.quest_id === qOctoEasy.id);
    assert.ok(octoDrawn, 'Le défi de sous-catégorie cochée Octo Expansion doit être tiré');
    assert.equal(octoDrawn.subcategory_name, 'Octo Expansion');

    // Désactivation de la sous-catégorie Octo -> exclue du tirage même si cochée par le joueur B
    updateSubcategory(subDb, octo.id, { active: false });
    const day3 = new Date('2026-11-19T12:00:00Z');
    const drawnBDay3 = drawDailyQuestsForUser(subDb, 'sub_u2', day3);
    assert.ok(
      !drawnBDay3.some((a) => a.quest_id === qOctoEasy.id),
      'Une sous-catégorie désactivée ne doit plus être tirée'
    );
    updateSubcategory(subDb, octo.id, { active: true });
    updateQuest(subDb, qSplatBaseEasy.id, { active: true });
    updateQuest(subDb, qLethalEasy.id, { active: true });

    // Plafond max_quests_per_game_per_act partagé entre base + sous-catégories d'un même jeu
    // Valider 1 base Splatoon + 1 Octo Expansion -> quota Splatoon = 2/2 atteint
    const splatAsgn1 = subDb
      .prepare(`INSERT INTO daily_assignments (user_id, quest_id, day_key, week_key, status) VALUES ('sub_u2', ?, '2026-11-17', '2026-W47', 'validated')`)
      .run(qSplatBaseMed.id);
    assert.ok(splatAsgn1.changes === 1);
    const splatAsgn2 = subDb
      .prepare(`INSERT INTO daily_assignments (user_id, quest_id, day_key, week_key, status) VALUES ('sub_u2', ?, '2026-11-17', '2026-W47', 'validated')`)
      .run(qOctoEasy.id);
    assert.ok(splatAsgn2.changes === 1);
    const day4 = new Date('2026-11-20T12:00:00Z');
    const drawnBDay4 = drawDailyQuestsForUser(subDb, 'sub_u2', day4);
    assert.ok(
      drawnBDay4.every((a) => a.game_id === horror.id),
      'Le plafond par jeu doit compter ensemble les défis de base et de sous-catégories'
    );

    // Décocher un jeu retire automatiquement ses sous-catégories dans user_game_subcategories
    const game3 = createGame(subDb, { name: 'Jeu Trois', short_name: 'J3' });
    createQuest(subDb, { game_id: game3.id, title: 'J3 Easy', description: 'Défi facile jeu trois pour test.', difficulty: 'easy' });
    saveUserSelectedGames(subDb, 'sub_u2', [splat.id, game3.id], day4, [octo.id, lethal.id]);
    const u2SubRows = subDb.prepare(`SELECT subcategory_id FROM user_game_subcategories WHERE user_id = 'sub_u2'`).all() as {
      subcategory_id: string;
    }[];
    assert.deepEqual(u2SubRows.map((r) => r.subcategory_id), [octo.id]);

    // listCatalog expose subcategories + stats et computeCatalogHealth vérifie packs & sous-catégories vides
    const emptySubForHealth = createSubcategory(subDb, splat.id, { name: 'SousCat Vide' });
    // Refus doublon insensible à la casse + sort_order null ne remet pas à 0
    assert.throws(() => createSubcategory(subDb, splat.id, { name: 'octo expansion' }), /existe déjà|UNIQUE/i);
    assert.throws(() => updateSubcategory(subDb, emptySubForHealth.id, { name: 'OCTO EXPANSION' }), /existe déjà|UNIQUE/i);
    const prevOrder = emptySubForHealth.sort_order;
    const afterNullOrder = updateSubcategory(subDb, emptySubForHealth.id, {
      sort_order: null,
    });
    assert.equal(afterNullOrder.sort_order, prevOrder, 'sort_order: null ne doit pas écraser sort_order par 0');

    const catView = listCatalog(subDb);
    assert.ok(catView.subcategories.some((s) => s.id === octo.id));
    assert.ok(catView.subcategories.some((s) => s.id === lethal.id));
    assert.ok(
      catView.health.warnings.some((w) => w.message.includes('SousCat Vide') && w.message.includes('sans aucun défi actif')),
      'computeCatalogHealth doit alerter sur une sous-catégorie active vide'
    );
    assert.ok(
      catView.health.warnings.some((w) => w.message.includes('Phasmophobia') && w.message.includes('Acte I')),
      'computeCatalogHealth doit signaler les difficultés Acte I manquantes par sous-catégorie sur un jeu pack'
    );

    // Helpers domaine partagés : listPlayerGamesWithSubcategories & listUserSelectedSubcategories filtrent les sous-catégories vides
    const playerGames = listPlayerGamesWithSubcategories(subDb);
    const playerSplat = playerGames.find((g) => g.id === splat.id);
    assert.ok(playerSplat);
    assert.ok(!playerSplat.subcategories.some((s) => s.id === emptySubForHealth.id));
    saveUserSelectedGames(subDb, 'sub_u2', [splat.id, game3.id], day4, [octo.id, emptySubForHealth.id]);
    assert.deepEqual(listUserSelectedSubcategories(subDb, 'sub_u2'), [octo.id]);
    deleteSubcategory(subDb, emptySubForHealth.id);

    // submitDailyProof + reviewDailyAssignment retournent subcategory_id / subcategory_name et enrichissent points_ledger
    assert.ok(drawnBDay4.length > 0);
    const lethalTarget = drawnBDay4[0];
    const submittedLethal = submitDailyProof(
      subDb,
      {
        userId: 'sub_u2',
        assignmentId: lethalTarget.id,
        proofUrl: 'https://example.com/lethal-proof.png',
      },
      day4
    );
    assert.equal(submittedLethal.subcategory_id, lethal.id);
    assert.equal(submittedLethal.subcategory_name, 'Lethal Company');
    const reviewedLethal = reviewDailyAssignment(subDb, {
      assignmentId: lethalTarget.id,
      action: 'approve',
      reviewerId: 'admin_test',
    });
    assert.equal(reviewedLethal.subcategory_id, lethal.id);
    assert.equal(reviewedLethal.subcategory_name, 'Lethal Company');
    const lethalLedger = subDb
      .prepare(`SELECT label FROM points_ledger WHERE source_ref = ?`)
      .get(`daily:${lethalTarget.id}`) as { label: string } | undefined;
    assert.ok(lethalLedger?.label.includes('Lethal Company'));

    // updateQuest changeant de game_id sans subcategory_id remet subcategory_id à null + deleteGame avec sous-catégories/défis ne viole pas les FK
    const disposableGame = createGame(subDb, { name: 'Jeu Jetable', short_name: 'Jetable' });
    const disposableSub = createSubcategory(subDb, disposableGame.id, { name: 'DLC Jetable' });
    const disposableQuest = createQuest(subDb, {
      game_id: disposableGame.id,
      subcategory_id: disposableSub.id,
      title: 'Quête Jetable',
      description: 'Quête rattachée à une sous-catégorie pour test déplacement et suppression.',
      difficulty: 'easy',
    });
    const movedQuest = updateQuest(subDb, disposableQuest.id, { game_id: game3.id });
    assert.equal(movedQuest.game_id, game3.id);
    assert.equal(movedQuest.subcategory_id, null);
    // Remettre une quête sur disposableSub puis supprimer le jeu entier (transaction quests -> games)
    createQuest(subDb, {
      game_id: disposableGame.id,
      subcategory_id: disposableSub.id,
      title: 'Quête FK Delete',
      description: 'Vérifie que deleteGame supprime proprement un jeu avec sous-catégories et défis.',
      difficulty: 'medium',
    });
    assert.equal(deleteGame(subDb, disposableGame.id).deleted, true);

    // Export / Import JSON round-trip + rétrocompatibilité v1 sans sous-catégories + overwrite_matching
    const exported = exportCatalog(subDb);
    const exportedSplat = exported.games.find((g) => g.id === splat.id);
    assert.ok(exportedSplat);
    assert.equal(exportedSplat.subcategories.length, 2);
    const exportedOctoQuest = exported.quests.find((q) => q.id === qOctoEasy.id);
    assert.equal(exportedOctoQuest?.subcategory_id, octo.id);
    const exportedBaseQuest = exported.quests.find((q) => q.id === qSplatBaseEasy.id);
    assert.equal(exportedBaseQuest?.subcategory_id, null);

    const impDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-subcat-imp-'));
    const { db: impDb } = initDb(impDir);
    const impRes = importCatalog(impDb, exported);
    assert.ok(impRes.subcategoriesCreated >= 4);
    const impOctoQuest = impDb.prepare(`SELECT subcategory_id FROM quests WHERE id = ?`).get(qOctoEasy.id) as {
      subcategory_id: string | null;
    };
    assert.equal(impOctoQuest.subcategory_id, octo.id);

    // overwrite_matching avec JSON v1 sans champ subcategory_id : DOIT préserver le subcategory_id existant (AUD-DAT-01)
    const owLegacy = importCatalog(impDb, {
      mode: 'overwrite_matching',
      subcategories: [
        { id: octo.id, game_id: splat.id, name: 'Octo Expansion Deluxe', active: true },
        { name: 'Orpheline sans game_id' },
      ],
      quests: [
        {
          id: qOctoEasy.id,
          game_id: splat.id,
          title: 'Octo Easy MAJ',
          description: 'Description mise à jour par un import JSON v1 sans champ subcategory_id.',
          difficulty: 'easy',
        },
      ],
    });
    assert.equal(owLegacy.subcategoriesUpdated, 1);
    assert.equal(owLegacy.questsUpdated, 1);
    assert.equal(owLegacy.skipped, 1, 'Une entrée payload.subcategories sans game_id doit incrémenter skipped');
    const afterOwLegacy = impDb.prepare(`SELECT title, subcategory_id FROM quests WHERE id = ?`).get(qOctoEasy.id) as {
      title: string;
      subcategory_id: string | null;
    };
    assert.equal(afterOwLegacy.title, 'Octo Easy MAJ');
    assert.equal(afterOwLegacy.subcategory_id, octo.id, 'overwrite_matching v1 ne doit pas effacer subcategory_id');

    // overwrite_matching avec subcategory_id: null explicite : DOIT repasser le défi en défi de base
    const owReset = importCatalog(impDb, {
      mode: 'overwrite_matching',
      quests: [
        {
          id: qOctoEasy.id,
          game_id: splat.id,
          subcategory_id: null,
          title: 'Octo Easy Base',
          description: 'Réaffectation explicite vers la base du jeu via subcategory_id: null.',
          difficulty: 'easy',
        },
      ],
    });
    assert.equal(owReset.questsUpdated, 1);
    const afterOwReset = impDb.prepare(`SELECT subcategory_id FROM quests WHERE id = ?`).get(qOctoEasy.id) as {
      subcategory_id: string | null;
    };
    assert.equal(afterOwReset.subcategory_id, null);

    // Import rétrocompatible v1 (sans champ subcategories ni subcategory_id) + rejet cross-game à l'import
    const legacyImp = importCatalog(impDb, {
      games: [{ id: 'legacy_v1_game', name: 'Legacy V1', short_name: 'LegV1' }],
      quests: [
        {
          game_id: 'legacy_v1_game',
          title: 'Quête Legacy',
          description: 'Quête importée depuis un JSON v1 sans sous-catégories.',
          difficulty: 'easy',
        },
        {
          game_id: 'legacy_v1_game',
          subcategory_id: octo.id,
          title: 'Quête Cross Invalid',
          description: 'Doit être ignorée car subcategory_id appartient à un autre jeu.',
          difficulty: 'medium',
        },
      ],
    });
    assert.equal(legacyImp.gamesCreated, 1);
    assert.equal(legacyImp.questsCreated, 1);
    assert.equal(legacyImp.skipped, 1);
    impDb.close();

    // startNewEdition vide user_game_subcategories mais conserve game_subcategories et quests.subcategory_id
    startNewEdition(subDb, { newName: 'HGW Saison Suivante', leaderboard: [], archiveCurrent: false });
    assert.equal(
      (subDb.prepare(`SELECT COUNT(*) AS c FROM user_game_subcategories`).get() as { c: number }).c,
      0,
      'startNewEdition doit purger user_game_subcategories'
    );
    assert.ok(
      (subDb.prepare(`SELECT COUNT(*) AS c FROM game_subcategories`).get() as { c: number }).c >= 4,
      'startNewEdition doit conserver le catalogue de sous-catégories'
    );
    const keptSubLink = subDb.prepare(`SELECT subcategory_id FROM quests WHERE id = ?`).get(qOctoEasy.id) as {
      subcategory_id: string | null;
    };
    assert.equal(keptSubLink.subcategory_id, octo.id);
    subDb.close();

    // Migration douce sur une ancienne base SQLite sans subcategory_id ni tables de sous-catégories
    const oldSubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hgw-old-subcat-'));
    fs.mkdirSync(path.join(oldSubDir, 'db'), { recursive: true });
    const oldRaw = new Database(path.join(oldSubDir, 'db', 'hgw.sqlite'));
    oldRaw.exec(`
      CREATE TABLE games (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, short_name TEXT NOT NULL, emoji TEXT NOT NULL,
        platforms TEXT NOT NULL, is_universal INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE quests (
        id TEXT PRIMARY KEY, game_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
        difficulty TEXT NOT NULL, points INTEGER NOT NULL, proof_hint TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO games VALUES ('old_g', 'Old Game', 'Old', '🎮', 'PC', 0, 1);
      INSERT INTO quests VALUES ('old_q', 'old_g', 'Old Quest', 'Ancienne quête sans colonne subcategory_id.', 'easy', 10, 'Screen', 1);
    `);
    oldRaw.close();
    const migratedSub = initDb(oldSubDir);
    const oldQ = migratedSub.db.prepare(`SELECT id, subcategory_id FROM quests WHERE id = 'old_q'`).get() as {
      id: string;
      subcategory_id: string | null;
    };
    assert.equal(oldQ.id, 'old_q');
    assert.equal(oldQ.subcategory_id, null);
    const newSubOnMigrated = createSubcategory(migratedSub.db, 'old_g', { name: 'DLC 1' });
    assert.equal(newSubOnMigrated.game_id, 'old_g');
    migratedSub.db.close();

    console.log('✅ Sous-catégories par jeu : CRUD, tirage/reroll, packs sans base, nouvelle édition, JSON & migration OK');
  }

  console.log('🎉 Tous les tests unitaires, modulaires et de migration HGW sont passés avec succès !');
}

runTests().catch((err) => {
  console.error('❌ Échec des tests:', err);
  process.exit(1);
});
