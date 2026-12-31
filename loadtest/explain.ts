/** How Postgres runs the list queries with 10,000 entries. Test database only; it is emptied first. */
import pg from 'pg'
import { resetTestServices } from '../backend/test/reset.js'
import { testEnv } from '../backend/test/testEnv.js'

await resetTestServices()
const client = new pg.Client({ connectionString: testEnv.DATABASE_URL })
await client.connect()
await client.query(`
  INSERT INTO users (username, password_hash, role) SELECT 'u' || i, 'x', 'admin' FROM generate_series(1, 100) i;
  INSERT INTO quizzes (owner_id, title) SELECT u.id, 'Quiz ' || i FROM users u, generate_series(1, 100) i;
  INSERT INTO questions (quiz_id, position, type, content, options, correct_option_ids)
    SELECT q.id, i, 'single_choice', 'Question', '[]', '[]' FROM quizzes q, generate_series(1, 10) i;
  INSERT INTO quiz_runs (id, quiz_id, owner_id, room_name, title, started_at, ended_at, participant_count)
    SELECT gen_random_uuid(), id, owner_id, '', title, now(), now() - random() * interval '300 days', 100 FROM quizzes;
  INSERT INTO quiz_run_questions (run_id, position, question, results)
    SELECT r.id, i, '{}', '{}' FROM quiz_runs r, generate_series(1, 10) i;
  ANALYZE;`)

const { rows: [{ id }] } = await client.query('SELECT id FROM users LIMIT 1')
const queries = {
  'quiz list': `SELECT q.*, count(x.id) FROM quizzes q LEFT JOIN questions x ON x.quiz_id = q.id
    WHERE q.owner_id = $1 GROUP BY q.id ORDER BY q.updated_at DESC`,
  'results list': `SELECT r.*, count(x.position) FROM quiz_runs r LEFT JOIN quiz_run_questions x ON x.run_id = r.id
    WHERE r.owner_id = $1 GROUP BY r.id ORDER BY r.ended_at DESC`,
}
for (const [name, query] of Object.entries(queries)) {
  const { rows } = await client.query(`EXPLAIN (ANALYZE, COSTS OFF) ${query}`, [id])
  console.log(`\n--- ${name}\n${rows.map((row) => row['QUERY PLAN']).join('\n')}`)
}
await client.end()
