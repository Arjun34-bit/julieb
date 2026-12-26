import chalk from "chalk"

import { PostgresConfig, testConnection } from "./postgres.service"
import { createBackup } from "./backup.service"
import { createDatabase, recreateDatabase } from "./database.service"
import { restoreBackup } from "./restore.service"


interface ConnectOptions {
    sourceConfig: PostgresConfig
    localConfig?: PostgresConfig
    restoreDatabaseName?: string
    shouldRestore: boolean
}



export async function runConnectWorkflow(
    options: ConnectOptions
): Promise<void> {


    const {
        sourceConfig,
        localConfig,
        restoreDatabaseName,
        shouldRestore
    } = options


    console.log(chalk.yellow("\nChecking source PostgreSQL connection..."))

    await testConnection(sourceConfig)

    console.log(chalk.green("✔ Source connection verified"))


    if(shouldRestore) {

        if(!localConfig || !restoreDatabaseName){
            throw new Error("Local database configuration is missing");
        }

        console.log(chalk.yellow("\nChecking local PostgreSQL connection..."))

        await testConnection(localConfig);

        console.log(chalk.green("✔ Local connection verified"));
    }


    const backupFilePath = await createBackup(sourceConfig)

    console.log(chalk.green("\n✔ Backup created and validated"));


    if(!shouldRestore){

        console.log(chalk.bold.green("\nBackup completed successfully!"));
        return;
    }


    await createDatabase(localConfig!, restoreDatabaseName!);

    const restoreConfig: PostgresConfig = {
        ...localConfig!,
        database: restoreDatabaseName!
    }

    await restoreBackup(restoreConfig, backupFilePath, async () => {
        console.log(
            `\nRecreating destination database ${restoreDatabaseName}`
        )

        await recreateDatabase(localConfig!, restoreDatabaseName!)

         console.log("Destination database recreated successfully.");
    })

    console.log(chalk.bold.green("\nBackup and restoration completed successfully!"));
}