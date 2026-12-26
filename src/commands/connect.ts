import { Command } from "commander";
import chalk from "chalk";


import { 
     PostgresConfig,
     testConnection
} from "../services/postgres.service"

import { askDatabase, askHost, askPassword, askPort, askRestoreDatabaseName, askUsername } from "../utils/inputs";
import { createBackup } from "../services/backup.service";
import { runConnectWorkflow } from "../services/connect.service";


export function registerConnectCommand(
    program: Command
) {


    program
        .command("start")
        .option('-R, --restore', 'Restore backup into a local database'
        )
        .description("Connect to PostgreSQL and create backup")

        // .requiredOption("--host <host>", "Database host")
        // .option("--port <port>", "Database port", "5432")
        // .requiredOption("--username <username>", "Database username")
        // .requiredOption("--database <database>", "Database name")
    
    
        .action(async (options) => {
            
            try{

                // const config: PostgresConfig = {
                //     host: options.host,
                //     port: options.port,
                //     database: options.database,
                //     username: options.username,
                //     password: await askPassword()
                // }

                console.log(chalk.bold("\nPostgreSQL Backup Utility\n"));

                const sourceConfig: PostgresConfig = {
                    host: await askHost(),
                    port: await askPort(),
                    database: await askDatabase(),
                    username: await askUsername(),
                    password: await askPassword()
                }

                let localConfig: PostgresConfig | undefined
                let restoreDatabaseName: string | undefined


                if (options.restore) {

                    const suggestName = `${sourceConfig.database}_restore`
                            .replace(/[^a-zA-Z0-9_$]/g, "_")
                            .replace(/^[^a-zA-Z_]+/, "_")
                            .slice(0, 63);

                    restoreDatabaseName = await askRestoreDatabaseName(suggestName)

                    localConfig = {
                        host: await askHost("localhost"),
                        port: await askPort(5432),
                        database: "postgres",
                        username: await askUsername(),
                        password: await askPassword()
                    }

                    console.log(chalk.green("\n✔ Configuration completed"));
                }

                await runConnectWorkflow({
                    sourceConfig,
                    localConfig,
                    restoreDatabaseName,
                    shouldRestore: Boolean(options.restore)
                })

                // console.log(chalk.yellow("\n Connecting to PostgreSQL....."))

                // await testConnection(sourceConfig);

                // console.log(chalk.green("\n PostgreSQL Connection verified"))

                // await createBackup(sourceConfig)
            } catch (error) {
                console.error(chalk.red("\n Failed to execute operations"))
                console.error(
                error instanceof Error
                    ? error.message
                    : "Unknown error"
                );
                process.exit(1)
            }
        })
}