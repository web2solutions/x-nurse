-- The database of the laboratory: tables of many sizes, with rows that wait for the cleaning, and statements that
-- are slow for four different reasons. Everything here is invented. It runs only inside the laboratory.
CREATE TABLE IF NOT EXISTS food (id bigserial PRIMARY KEY, name text, brand text, energy numeric, document jsonb);
CREATE TABLE IF NOT EXISTS meal (id bigserial PRIMARY KEY, person_id bigint, food_id bigint, eaten_at timestamptz, grams numeric);
CREATE TABLE IF NOT EXISTS person (id bigserial PRIMARY KEY, name text, created_at timestamptz);
CREATE TABLE IF NOT EXISTS exercise (id bigserial PRIMARY KEY, name text, muscle text, document jsonb);
CREATE TABLE IF NOT EXISTS workout (id bigserial PRIMARY KEY, person_id bigint, done_at timestamptz, note text);
CREATE TABLE IF NOT EXISTS workout_set (id bigserial PRIMARY KEY, workout_id bigint, exercise_id bigint, repetitions int, weight numeric);
CREATE TABLE IF NOT EXISTS measure (id bigserial PRIMARY KEY, person_id bigint, kind text, value numeric, at timestamptz);
CREATE TABLE IF NOT EXISTS session (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_id bigint, seen_at timestamptz);
INSERT INTO food (name, brand, energy, document) SELECT 'food ' || i, 'brand ' || i % 90, i % 900, jsonb_build_object('text', repeat(md5(i::text), 12)) FROM generate_series(1, 40000) i;
INSERT INTO person (name, created_at) SELECT 'person ' || i, now() - i * interval '1 hour' FROM generate_series(1, 5000) i;
INSERT INTO meal (person_id, food_id, eaten_at, grams) SELECT i % 5000, i % 40000, now() - i * interval '1 minute', i % 300 FROM generate_series(1, 250000) i;
INSERT INTO exercise (name, muscle, document) SELECT 'exercise ' || i, 'muscle ' || i % 20, jsonb_build_object('text', repeat(md5(i::text), 30)) FROM generate_series(1, 3000) i;
INSERT INTO workout (person_id, done_at, note) SELECT i % 5000, now() - i * interval '1 hour', md5(i::text) FROM generate_series(1, 30000) i;
INSERT INTO workout_set (workout_id, exercise_id, repetitions, weight) SELECT i % 30000, i % 3000, i % 20, i % 120 FROM generate_series(1, 160000) i;
INSERT INTO measure (person_id, kind, value, at) SELECT i % 5000, (ARRAY['weight', 'sleep', 'steps'])[1 + i % 3], i % 200, now() - i * interval '10 minutes' FROM generate_series(1, 90000) i;
INSERT INTO session (person_id, seen_at) SELECT i % 5000, now() FROM generate_series(1, 20000) i;
ALTER TABLE session SET (autovacuum_enabled = off);
DELETE FROM session WHERE person_id % 3 = 0;
ANALYZE;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO lab_product;
SET ROLE lab_product;
SET jit = off;
\o /dev/null
SELECT p.name, count(*) FROM person p JOIN meal m ON m.person_id = p.id JOIN food f ON f.id = m.food_id WHERE f.brand = 'brand 7' GROUP BY p.name ORDER BY count(*) DESC;
SELECT p.name, count(*) FROM person p JOIN meal m ON m.person_id = p.id JOIN food f ON f.id = m.food_id WHERE f.brand = 'brand 8' GROUP BY p.name ORDER BY count(*) DESC;
SELECT id, name, document FROM food WHERE document::text LIKE '%abc%' ORDER BY name;
SELECT w.id, (SELECT sum(s.weight) FROM workout_set s WHERE s.workout_id = w.id) FROM workout w WHERE w.person_id = 12;
SELECT * FROM meal ORDER BY grams DESC, eaten_at;
SELECT kind, avg(value) FROM measure GROUP BY kind;
SELECT f.brand, count(*), sum(m.grams) FROM meal m JOIN food f ON f.id = m.food_id JOIN person p ON p.id = m.person_id WHERE p.name LIKE '%7%' GROUP BY f.brand ORDER BY sum(m.grams) DESC;
SELECT s.id, s.weight, e.name FROM workout_set s JOIN exercise e ON e.id = s.exercise_id JOIN workout w ON w.id = s.workout_id WHERE e.document::text LIKE '%ab%' ORDER BY s.weight DESC, w.done_at;
