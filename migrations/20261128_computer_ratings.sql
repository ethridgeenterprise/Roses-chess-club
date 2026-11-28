BEGIN;

CREATE TABLE IF NOT EXISTS public.computer_ratings (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    rating integer NOT NULL DEFAULT 1200
        CHECK (rating >= 100),

    games_played integer NOT NULL DEFAULT 0,
    wins integer NOT NULL DEFAULT 0,
    losses integer NOT NULL DEFAULT 0,
    draws integer NOT NULL DEFAULT 0,

    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.computer_ratings
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.computer_ratings
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.computer_ratings
TO authenticated;

GRANT SELECT, INSERT, UPDATE
ON public.computer_ratings TO service_role;

CREATE POLICY "Members can view their computer rating"
ON public.computer_ratings
FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

ALTER TABLE public.practice_games
    ADD COLUMN IF NOT EXISTS rated boolean
        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS opponent_rating integer,
    ADD COLUMN IF NOT EXISTS rating_before integer,
    ADD COLUMN IF NOT EXISTS rating_after integer;

DROP POLICY IF EXISTS "Members can save their practice games"
ON public.practice_games;

CREATE POLICY "Members can save their practice games"
ON public.practice_games
FOR INSERT TO authenticated
WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND rated = false
    AND opponent_rating IS NULL
    AND rating_before IS NULL
    AND rating_after IS NULL
);

GRANT SELECT, INSERT
ON public.practice_games TO service_role;


CREATE OR REPLACE FUNCTION public.record_computer_game(
    p_game_id uuid,
    p_user_id uuid,
    p_difficulty integer,
    p_side text,
    p_result text,
    p_pgn text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_before integer;
    v_after integer;
    v_opponent integer;
    v_score numeric;
    v_expected numeric;
    v_existing public.practice_games%ROWTYPE;
BEGIN
    IF p_game_id IS NULL OR p_user_id IS NULL
       OR p_difficulty IS NULL
       OR p_difficulty NOT BETWEEN 1 AND 5
       OR p_side IS NULL
       OR p_side NOT IN ('w', 'b')
       OR p_result IS NULL
       OR p_result NOT IN ('1-0', '0-1', '1/2-1/2')
       OR p_pgn IS NULL THEN
        RAISE EXCEPTION 'Invalid game data';
    END IF;

    v_opponent := CASE p_difficulty
        WHEN 1 THEN 800
        WHEN 2 THEN 1200
        WHEN 3 THEN 1600
        WHEN 4 THEN 2000
        WHEN 5 THEN 2400
    END;

    INSERT INTO public.computer_ratings (user_id)
    VALUES (p_user_id)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT rating INTO v_before
    FROM public.computer_ratings
    WHERE user_id = p_user_id
    FOR UPDATE;

    SELECT * INTO v_existing
    FROM public.practice_games
    WHERE id = p_game_id;

    IF FOUND THEN
        IF v_existing.user_id <> p_user_id
           OR NOT v_existing.rated
           OR v_existing.difficulty <> p_difficulty
           OR v_existing.side <> p_side
           OR v_existing.result <> p_result
           OR v_existing.pgn <> p_pgn THEN
            RAISE EXCEPTION 'Game ID conflict';
        END IF;

        RETURN jsonb_build_object(
            'already_saved', true,
            'rating_before', v_existing.rating_before,
            'rating_after', v_existing.rating_after,
            'change', v_existing.rating_after -
                      v_existing.rating_before
        );
    END IF;

    v_score := CASE
        WHEN p_result = '1/2-1/2' THEN 0.5
        WHEN p_result = '1-0'
             AND p_side = 'w' THEN 1
        WHEN p_result = '0-1'
             AND p_side = 'b' THEN 1
        ELSE 0
    END;

    v_expected := 1.0 / (
        1.0 + power(
            10.0,
            (v_opponent - v_before) / 400.0
        )
    );

    v_after := greatest(
        100,
        v_before + round(
            32 * (v_score - v_expected)
        )::integer
    );

    INSERT INTO public.practice_games (
        id, user_id, difficulty, side,
        result, pgn, rated, opponent_rating,
        rating_before, rating_after
    )
    VALUES (
        p_game_id, p_user_id, p_difficulty,
        p_side, p_result, p_pgn, true,
        v_opponent, v_before, v_after
    );

    UPDATE public.computer_ratings
    SET
        rating = v_after,
        games_played = games_played + 1,
        wins = wins + CASE
            WHEN v_score = 1 THEN 1 ELSE 0 END,
        losses = losses + CASE
            WHEN v_score = 0 THEN 1 ELSE 0 END,
        draws = draws + CASE
            WHEN v_score = 0.5 THEN 1 ELSE 0 END,
        updated_at = now()
    WHERE user_id = p_user_id;

    RETURN jsonb_build_object(
        'already_saved', false,
        'rating_before', v_before,
        'rating_after', v_after,
        'change', v_after - v_before
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_computer_game(
    uuid, uuid, integer, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_computer_game(
    uuid, uuid, integer, text, text, text
) TO service_role;



CREATE TABLE IF NOT EXISTS public.computer_game_sessions (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    game_id uuid NOT NULL UNIQUE,

    difficulty integer NOT NULL
        CHECK (difficulty BETWEEN 1 AND 5),

    side text NOT NULL
        CHECK (side IN ('w', 'b')),

    pgn text NOT NULL DEFAULT '',

    result text
        CHECK (result IN ('1-0', '0-1', '1/2-1/2')),

    reason text,
    saved boolean NOT NULL DEFAULT false,
    rating_data jsonb,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.computer_game_sessions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.computer_game_sessions
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.computer_game_sessions TO service_role;


COMMIT;
