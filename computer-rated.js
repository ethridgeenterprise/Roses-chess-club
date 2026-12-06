import {Chess,createGame} from './public/chess-game.js';
import {computerOutcome,computerDrawClaim} from './public/computer-rules.js';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {computerMove, COMPUTER_LEVELS} from './computer-engine.js';

export function installComputerRated(io, {database,chooseMove=computerMove}={}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;

  const db = database || (url && key ? createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }) : null);

  const games = new Map();
  const busy = new Set();
  const MAX_GAMES = 100;

  function member(socket) {
    if (!socket.data.clubMember ||
        socket.data.clubMemberExpires <= Date.now()) {
      throw new Error('Please sign in first.');
    }

    if (!db)
      throw new Error('Rating database unavailable.');

    return socket.data.clubMember;
  }


  async function persistSession(r) {
    const {error} = await db
      .from('computer_game_sessions')
      .upsert({
        user_id: r.userId,
        game_id: r.id,
        difficulty: r.level,
        side: r.side,
        pgn: r.game.pgn(),
        result: r.result,
        reason: r.reason,
        saved: r.saved,
        rating_data: r.rating,
        updated_at: new Date().toISOString()
      }, {onConflict:'user_id'});

    if (error) {
      console.error('Computer session save failed:', error.code);
      throw new Error('Game could not be saved. Please retry.');
    }
  }

  async function loadSession(player) {
    const {data, error} = await db
      .from('computer_game_sessions')
      .select('*')
      .eq('user_id', player.id)
      .maybeSingle();

    if (error)
      throw new Error('Could not recover rated game.');

    if (!data) {
      games.delete(player.id);
      return;
    }

    const game = new Chess();

    if (data.pgn)
      game.loadPgn(data.pgn);

    games.set(player.id, {
      id: data.game_id,
      userId: player.id,
      name: player.display_name,
      game,
      level: data.difficulty,
      side: data.side,
      result: data.result,
      reason: data.reason,
      saved: data.saved,
      rating: data.rating_data
    });
  }

  function snapshot(r) {
    return {
      id: r.id,
      fen: r.game.fen(),
      pgn: r.game.pgn(),
      history: r.game.history({verbose:true}),
      side: r.side,
      level: r.level,
      variant: r.game.variant,
      drawClaim: !r.result ? computerDrawClaim(r.game) : null,
      opponentRating: COMPUTER_LEVELS[r.level].rating,
      turn: r.game.turn(),
      check: r.game.isCheck(),
      result: r.result,
      reason: r.reason,
      saved: r.saved,
      rating: r.rating
    };
  }

  function detectResult(r) {
    if (r.result) return;

    const end = computerOutcome(r.game);
    if (end) { r.result=end.result; r.reason=end.reason; }
  }

  async function saveResult(r) {
    if (!r.result || r.saved) return;

    r.game.setHeader('Result', r.result);
    r.game.setHeader('Event', 'Rated Computer Game');

    const opponent = 'Computer - ' +
      COMPUTER_LEVELS[r.level].name;

    r.game.setHeader(
      'White',
      r.side === 'w' ? r.name : opponent
    );

    r.game.setHeader(
      'Black',
      r.side === 'b' ? r.name : opponent
    );

    await persistSession(r);

    const {data, error} = await db.rpc(
      'record_computer_game',
      {
        p_game_id: r.id,
        p_user_id: r.userId,
        p_difficulty: r.level,
        p_side: r.side,
        p_result: r.result,
        p_pgn: r.game.pgn()
      }
    );

    if (error) {
      console.error('Computer rating save failed:', error.code);
      throw new Error('Rating save failed. Please retry.');
    }

    r.saved = true;
    r.rating = data;
    await persistSession(r);
  }

  async function engineTurn(r) {
    detectResult(r);
    await persistSession(r);

    if (!r.result && r.game.turn() !== r.side) {
      const move = await chooseMove(
        r.game.fen(), r.level, {variant:r.game.variant}
      );

      r.game.move(move);
      detectResult(r);
      await persistSession(r);
    }

    await saveResult(r);
  }

  io.on('connection', socket => {
    function action(event, handler) {
      socket.on(event, async (payload, ack) => {
        if (typeof ack !== 'function') return;

        let userId;
        let locked = false;

        try {
          const player = member(socket);
          userId = player.id;

          if (busy.has(userId))
            throw new Error('Please wait for the current action.');

          busy.add(userId);
          locked = true;
          await loadSession(player);

          const state = await handler(
            player, payload || {}
          );

          ack({ok:true, ...state});

        } catch (error) {
          const r = userId && games.get(userId);

          ack({
            ok:false,
            error:error.message || 'Rated game unavailable.',
            game:r ? snapshot(r) : null
          });
        } finally {
          if (locked) {
            games.delete(userId);
            busy.delete(userId);
          }
        }
      });
    }

    action('computerRatedStart', async (player, payload) => {
      const level = Number(payload.level);
      const side = payload.side;

      if (!Number.isInteger(level) ||
          level < 1 || level > 5)
        throw new Error('Invalid difficulty.');

      if (!['w','b'].includes(side))
        throw new Error('Invalid color.');
      const variant = payload.variant || 'standard';
      if (!['standard','chess960'].includes(variant))
        throw new Error('Invalid variant.');

      const existing = games.get(player.id);

      if (existing && (!existing.result || !existing.saved))
        throw new Error('Finish or resign your existing game.');

      if (!existing && games.size >= MAX_GAMES)
        throw new Error('Rated computer games are busy.');

      const r = {
        id:randomUUID(),
        userId:player.id,
        name:player.display_name,
        game:createGame(variant),
        level,
        side,
        result:null,
        reason:null,
        saved:false,
        rating:null
      };

      games.set(player.id, r);

      await engineTurn(r);

      return {game:snapshot(r)};
    });

    action('computerRatedMove', async (player, payload) => {
      const r = games.get(player.id);

      if (!r || r.id !== payload.id)
        throw new Error('Rated game not found.');

      if (r.result)
        throw new Error('Game has ended.');

      if (r.game.turn() !== r.side)
        throw new Error('Wait for the computer.');

      if (!/^[a-h][1-8]$/.test(payload.from) ||
          !/^[a-h][1-8]$/.test(payload.to))
        throw new Error('Invalid move.');

      try {
        r.game.move({
          from:payload.from,
          to:payload.to,
          promotion:payload.promotion || 'q'
        });
      } catch {
        throw new Error('Illegal move.');
      }

      await engineTurn(r);

      return {game:snapshot(r)};
    });

    action('computerRatedResume', async player => {
      const r = games.get(player.id);

      if (!r)
        return {game:null};

      return {game:snapshot(r)};
    });

    action('computerRatedDraw', async (player, payload) => {
      const r = games.get(player.id);
      if (!r || r.id !== payload.id) throw new Error('Rated game not found.');
      if (!r.result) {
        if (r.game.turn() !== r.side) throw new Error('Wait for the computer.');
        const reason = computerDrawClaim(r.game);
        if (!reason) throw new Error('This position does not qualify for a draw.');
        r.result = '1/2-1/2';
        r.reason = reason + ' accepted';
      }
      await saveResult(r);
      return {game:snapshot(r)};
    });

    action('computerRatedRetry', async (player, payload) => {
      const r = games.get(player.id);

      if (!r || r.id !== payload.id)
        throw new Error('Rated game not found.');

      await engineTurn(r);

      return {game:snapshot(r)};
    });

    action('computerRatedResign', async (player, payload) => {
      const r = games.get(player.id);

      if (!r || r.id !== payload.id)
        throw new Error('Rated game not found.');

      if (!r.result) {
        r.result = r.side === 'w' ? '0-1' : '1-0';
        r.reason = 'resignation';
      }

      await saveResult(r);

      return {game:snapshot(r)};
    });
  });

  // Remove completed, successfully saved games from memory.
  const cleanup = setInterval(() => {
    for (const [id, r] of games) {
      if (r.saved && !busy.has(id))
        games.delete(id);
    }
  }, 600000);

  cleanup.unref();
}
