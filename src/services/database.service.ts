import { Client } from 'pg';
import ora from 'ora';
import { PostgresConfig } from './postgres.service';
import { generateRandom } from '../utils/inputs';

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

async function createMaintenanceClient(
  config: PostgresConfig
): Promise<Client> {
  const client = new Client({
    host: config.host,
    port: Number(config.port),
    user: config.username,
    password: config.password,
    ssl: config.ssl ? { rejectUnauthorized: false } : false,
    database: "postgres",
    connectionTimeoutMillis: 10000,
  });

  await client.connect();
  return client;
}

export async function createDatabase(config: PostgresConfig, databaseName: string): Promise<string> {

    const spinner = ora("Creating local database...").start()

    let client: Client | undefined;

    try {
        client = await createMaintenanceClient(config);

        const existingDatabase = await client.query(
            "SELECT 1 FROM pg_database WHERE datname = $1",
            [databaseName]
        )

        let destinationName = databaseName;
        if(existingDatabase.rowCount && existingDatabase.rowCount > 0){
            const randomNum = generateRandom()

            destinationName = `${databaseName.slice(0, 61)}${randomNum}`

            spinner.warn(
                `Database already exists, creating ${destinationName}`
            );

        }
        await client.query(`CREATE DATABASE ${quoteIdentifier(destinationName)}`);

        spinner.succeed(
            `Database ${destinationName} created successfully`
        );
        return destinationName;

    } catch (error) {
        spinner.fail("Failed to create local database");
        throw error;
    } finally {
        await client?.end().catch(() => undefined)
    }
}



export async function recreateDatabase(config: PostgresConfig, databaseName: string): Promise<void> {


    const client = await createMaintenanceClient(config);


    try {
        await client.query(
            `SELECT pg_terminate_backend(pid)
            FROM pg_stat_activity
            WHERE datname = $1
             AND pid <> pg_backend_pid()`,
             [databaseName]
        );

        await client.query(
            `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)}`
        )


        await client.query(
            `CREATE DATABASE ${quoteIdentifier(databaseName)}`
        )
    } finally {
        await client.end().catch(() => undefined)
    }
}
