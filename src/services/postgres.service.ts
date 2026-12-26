import { Client } from 'pg';

export interface PostgresConfig {
    host: string;
    port: string;
    database: string;
    username: string;
    password: string;
    ssl?: boolean;
}




export async function testConnection(config: PostgresConfig): Promise<void> {


    const client = new Client({
        host: config.host,
        port: parseInt(config.port),
        database: config.database,
        user: config.username,
        password: config.password,
        ssl: config.ssl ? { rejectUnauthorized: false } : false,
        connectionTimeoutMillis: 10000
    })



    try {
        await client.connect();

        const result = await client.query("SELECT version(), current_database()");

        console.log("Connection Successful")

        console.log("Database: ", result.rows[0].current_database)

    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
            `Connection to ${config.host}:${config.port}/${config.database} as ${config.username} failed: ${message}`,
            { cause: error }
        );
    } finally {
        await client.end().catch(() => {});
    }
}
