// Disposable database on the compose Postgres; never the app database.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://saathi:saathi_local_dev@localhost:54329/saathi_test";
