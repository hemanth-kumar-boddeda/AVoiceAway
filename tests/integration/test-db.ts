// Disposable database on the compose Postgres; never the app database.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_test";
