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
    database: "postgres",
    connectionTimeoutMillis: 10000,
  });

  await client.connect();
  return client;
}

export async function createDatabase(config: PostgresConfig, databaseName: string): Promise<void> {

    const spinner = ora("Creating local database...").start()

    const client = await createMaintenanceClient(config)


    try {

        const existingDatabase = await client.query(
            "SELECT 1 FROM pg_database WHERE datname = $1",
            [databaseName]
        )

        const safeDatabaseName = `${databaseName.replace(/"/g, '""')}`


        if(existingDatabase.rowCount && existingDatabase.rowCount > 0){
            const randomNum = generateRandom()

            const newDatabaseName = `${safeDatabaseName}${randomNum}`

            spinner.warn(
                `Database already exists, creating random digit with selected Database name ${newDatabaseName}`
            );

            await client.query(
                `CREATE DATABASE ${newDatabaseName}`
            );
            // throw new Error(`Database ${databaseName} already exists.`)
        } else {
            await client.query(
                `CREATE DATABASE ${safeDatabaseName}`
            );
        }


        


        spinner.succeed(
            `Database ${databaseName} created successfully`
        );

    } catch (error) {
        spinner.fail("Failed to create local database");
        throw error;
    } finally {
        await client.end().catch(() => undefined)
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
    } catch (error) {
        
    } finally {
        await client.end()
    }
}