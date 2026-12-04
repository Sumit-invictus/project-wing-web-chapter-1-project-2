-- Run against the Supabase database after applying supabase/schema.sql.
-- All fixture data is rolled back when the test finishes.
BEGIN;

CREATE TEMP TABLE integrity_assertions (
    assertion TEXT NOT NULL,
    passed BOOLEAN NOT NULL,
    details TEXT
);

CREATE FUNCTION pg_temp.assert_true(assertion_name TEXT, condition BOOLEAN, failure_detail TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO pg_temp.integrity_assertions (assertion, passed, details)
    VALUES (assertion_name, COALESCE(condition, FALSE), failure_detail);
END;
$$;

CREATE FUNCTION pg_temp.assert_rejected(assertion_name TEXT, sql_to_run TEXT, expected_sqlstates TEXT[])
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    actual_sqlstate TEXT;
BEGIN
    BEGIN
        EXECUTE sql_to_run;
        INSERT INTO pg_temp.integrity_assertions (assertion, passed, details)
        VALUES (assertion_name, FALSE, 'The invalid statement was accepted.');
    EXCEPTION
        WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS actual_sqlstate = RETURNED_SQLSTATE;
            INSERT INTO pg_temp.integrity_assertions (assertion, passed, details)
            VALUES (
                assertion_name,
                actual_sqlstate = ANY (expected_sqlstates),
                'Expected SQLSTATE ' || array_to_string(expected_sqlstates, ', ')
                    || '; received ' || actual_sqlstate || '.'
            );
    END;
END;
$$;

INSERT INTO public.societies (id, dex_number, name, domain, types, description)
VALUES ('test001', '#987', 'Integrity test society', 'Testing', ARRAY['Test'], 'Temporary test row.');

-- Valid stat boundaries must be accepted.
INSERT INTO public.society_stats
    (society_id, activity, events, community, innovation, technical_skill)
VALUES
    ('test001', 0, 0, 0, 0, 0),
    ('test001', 100, 100, 100, 100, 100);

SELECT pg_temp.assert_rejected(
    'Reject malformed Dex number',
    $sql$INSERT INTO public.societies (id, dex_number, name, domain, types, description)
         VALUES ('test002', '#12A', 'Invalid Dex', 'Testing', ARRAY['Test'], 'Invalid format.')$sql$,
    ARRAY['23514']
);

SELECT pg_temp.assert_rejected(
    'Reject Dex number with extra character',
    $sql$INSERT INTO public.societies (id, dex_number, name, domain, types, description)
         VALUES ('test002', '#001 ', 'Invalid Dex', 'Testing', ARRAY['Test'], 'Extra character.')$sql$,
    ARRAY['23514']
);

SELECT pg_temp.assert_rejected(
    'Reject null Dex number',
    $sql$INSERT INTO public.societies (id, dex_number, name, domain, types, description)
         VALUES ('test002', NULL, 'Missing Dex', 'Testing', ARRAY['Test'], 'Missing value.')$sql$,
    ARRAY['23502']
);

SELECT pg_temp.assert_rejected(
    'Reject duplicate society primary key',
    $sql$INSERT INTO public.societies (id, dex_number, name, domain, types, description)
         VALUES ('test001', '#988', 'Duplicate ID', 'Testing', ARRAY['Test'], 'Duplicate primary key.')$sql$,
    ARRAY['23505']
);

SELECT pg_temp.assert_rejected(
    'Reject duplicate Dex number',
    $sql$INSERT INTO public.societies (id, dex_number, name, domain, types, description)
         VALUES ('test002', '#987', 'Duplicate Dex', 'Testing', ARRAY['Test'], 'Duplicate unique value.')$sql$,
    ARRAY['23505']
);

DO $$
DECLARE
    stat_column TEXT;
    stat_value INTEGER;
    invalid_sql TEXT;
BEGIN
    FOREACH stat_column IN ARRAY ARRAY['activity', 'events', 'community', 'innovation', 'technical_skill']
    LOOP
        FOREACH stat_value IN ARRAY ARRAY[-1, 101]
        LOOP
            invalid_sql := format(
                'INSERT INTO public.society_stats ' ||
                '(society_id, activity, events, community, innovation, technical_skill) ' ||
                'VALUES (%L, %s, %s, %s, %s, %s)',
                'test001',
                CASE WHEN stat_column = 'activity' THEN stat_value ELSE 50 END,
                CASE WHEN stat_column = 'events' THEN stat_value ELSE 50 END,
                CASE WHEN stat_column = 'community' THEN stat_value ELSE 50 END,
                CASE WHEN stat_column = 'innovation' THEN stat_value ELSE 50 END,
                CASE WHEN stat_column = 'technical_skill' THEN stat_value ELSE 50 END
            );
            PERFORM pg_temp.assert_rejected(
                format('Reject %s value %s', stat_column, stat_value),
                invalid_sql,
                ARRAY['23514']
            );
        END LOOP;

        invalid_sql := format(
            'INSERT INTO public.society_stats ' ||
            '(society_id, activity, events, community, innovation, technical_skill) ' ||
            'VALUES (%L, %s, %s, %s, %s, %s)',
            'test001',
            CASE WHEN stat_column = 'activity' THEN 'NULL' ELSE '50' END,
            CASE WHEN stat_column = 'events' THEN 'NULL' ELSE '50' END,
            CASE WHEN stat_column = 'community' THEN 'NULL' ELSE '50' END,
            CASE WHEN stat_column = 'innovation' THEN 'NULL' ELSE '50' END,
            CASE WHEN stat_column = 'technical_skill' THEN 'NULL' ELSE '50' END
        );
        PERFORM pg_temp.assert_rejected(
            format('Reject null %s stat', stat_column),
            invalid_sql,
            ARRAY['23502']
        );
    END LOOP;
END;
$$;

SELECT pg_temp.assert_rejected(
    'Reject null stats society reference',
    $sql$INSERT INTO public.society_stats
         (society_id, activity, events, community, innovation, technical_skill)
         VALUES (NULL, 50, 50, 50, 50, 50)$sql$,
    ARRAY['23502']
);

SELECT pg_temp.assert_rejected(
    'Reject missing stats society reference',
    $sql$INSERT INTO public.society_stats
         (society_id, activity, events, community, innovation, technical_skill)
         VALUES ('missing', 50, 50, 50, 50, 50)$sql$,
    ARRAY['23503']
);

-- Check the declared primary keys, unique constraints, required fields, and foreign keys.
SELECT pg_temp.assert_true(
    'Societies primary key',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.societies'::regclass AND c.contype = 'p'
    )
);
SELECT pg_temp.assert_true(
    'Societies Dex number unique constraint',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.societies'::regclass AND c.contype = 'u'
          AND pg_get_constraintdef(c.oid) = 'UNIQUE (dex_number)'
    )
);
SELECT pg_temp.assert_true(
    'Society stats primary key',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.society_stats'::regclass AND c.contype = 'p'
    )
);
SELECT pg_temp.assert_true(
    'Profiles primary key',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.profiles'::regclass AND c.contype = 'p'
    )
);
SELECT pg_temp.assert_true(
    'Bookmarks primary key',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.society_bookmarks'::regclass AND c.contype = 'p'
    )
);
SELECT pg_temp.assert_true(
    'Bookmarks user and society pair is unique',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.society_bookmarks'::regclass AND c.contype = 'u'
          AND pg_get_constraintdef(c.oid) = 'UNIQUE (user_id, society_id)'
    )
);

SELECT pg_temp.assert_true(
    'Society stats foreign key cascades on society delete',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.society_stats'::regclass
          AND c.confrelid = 'public.societies'::regclass
          AND c.contype = 'f' AND c.confdeltype = 'c'
    )
);
SELECT pg_temp.assert_true(
    'Profiles foreign key cascades on auth user delete',
    EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.profiles'::regclass
          AND c.confrelid = 'auth.users'::regclass
          AND c.contype = 'f' AND c.confdeltype = 'c'
    )
);
SELECT pg_temp.assert_true(
    'Bookmarks foreign keys cascade on profile and society delete',
    (
        SELECT count(*) = 2 FROM pg_constraint c
        WHERE c.conrelid = 'public.society_bookmarks'::regclass
          AND c.confrelid IN ('public.profiles'::regclass, 'public.societies'::regclass)
          AND c.contype = 'f' AND c.confdeltype = 'c'
    )
);

SELECT pg_temp.assert_true(
    'Required society fields are NOT NULL',
    NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.societies'::regclass
          AND a.attname = ANY (ARRAY['id', 'dex_number', 'name', 'domain', 'types', 'description', 'created_at'])
          AND a.attnotnull = FALSE
    )
);
SELECT pg_temp.assert_true(
    'Society stat fields and society reference are NOT NULL',
    NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.society_stats'::regclass
          AND a.attname = ANY (ARRAY[
              'id', 'society_id', 'activity', 'events', 'community',
              'innovation', 'technical_skill', 'updated_at'
          ])
          AND a.attnotnull = FALSE
    )
);
SELECT pg_temp.assert_true(
    'Required profile fields are NOT NULL',
    NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.profiles'::regclass
          AND a.attname = ANY (ARRAY['id', 'name', 'email', 'created_at'])
          AND a.attnotnull = FALSE
    )
);
SELECT pg_temp.assert_true(
    'Required bookmark fields are NOT NULL',
    NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.society_bookmarks'::regclass
          AND a.attname = ANY (ARRAY['id', 'created_at'])
          AND a.attnotnull = FALSE
    )
);

-- Verify RLS is enabled and each existing public-read policy is present.
SELECT pg_temp.assert_true(
    'RLS enabled on societies and stats',
    (
        SELECT count(*) = 2 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('societies', 'society_stats')
          AND c.relrowsecurity
    )
);
SELECT pg_temp.assert_true(
    'Societies public read policy',
    EXISTS (
        SELECT 1 FROM pg_policies p
        WHERE p.schemaname = 'public' AND p.tablename = 'societies'
          AND p.policyname = 'Public societies are viewable by everyone.'
          AND p.cmd = 'SELECT' AND p.qual = 'true'
          AND 'public' = ANY (p.roles)
    )
);
SELECT pg_temp.assert_true(
    'Society stats public read policy',
    EXISTS (
        SELECT 1 FROM pg_policies p
        WHERE p.schemaname = 'public' AND p.tablename = 'society_stats'
          AND p.policyname = 'Public society stats are viewable by everyone.'
          AND p.cmd = 'SELECT' AND p.qual = 'true'
          AND 'public' = ANY (p.roles)
    )
);

DELETE FROM public.societies WHERE id = 'test001';
SELECT pg_temp.assert_true(
    'Deleting society removes its stats',
    NOT EXISTS (SELECT 1 FROM public.society_stats WHERE society_id = 'test001')
);

SELECT
    count(*) FILTER (WHERE passed) AS passed,
    count(*) FILTER (WHERE NOT passed) AS failed
FROM pg_temp.integrity_assertions;

DO $$
DECLARE
    failure_list TEXT;
BEGIN
    SELECT string_agg(assertion || COALESCE(': ' || details, ''), E'\n')
    INTO failure_list
    FROM pg_temp.integrity_assertions
    WHERE NOT passed;

    IF failure_list IS NOT NULL THEN
        RAISE EXCEPTION E'Data integrity tests failed:\n%', failure_list;
    END IF;
    RAISE NOTICE 'All data integrity assertions passed.';
END;
$$;

ROLLBACK;
