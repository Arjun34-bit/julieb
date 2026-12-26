import chalk from "chalk"

import { PostgresConfig, testConnection } from "./postgres.service"
import { createBackup, validateBackup } from "./backup.service"
import { createDatabase, recreateDatabase } from "./database.service"
import { restoreBackup } from "./restore.service"


interface ConnectOptions {
    sourceConfig: PostgresConfig
    localConfig?: PostgresConfig
    restoreDatabaseName?: string
    shouldRestore: boolean
    backupFilePath?: string
    onBackupReady: (path: string | undefined) => void
    onRestoreStart: () => void
    confirmRecreate: (database: string) => Promise<boolean>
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


    if (!options.backupFilePath) {
        console.log(chalk.yellow("\nChecking source PostgreSQL connection..."))
        await testConnection(sourceConfig)
    }


    if(shouldRestore) {

        if(!localConfig || !restoreDatabaseName){
            throw new Error("Local database configuration is missing");
        }

        console.log(chalk.yellow("\nChecking local PostgreSQL connection..."))

        await testConnection(localConfig);

        console.log(chalk.green("✔ Local connection verified"));
    }


    const backupFilePath = options.backupFilePath ?? await createBackup(sourceConfig)
    if (options.backupFilePath) {
        options.onBackupReady(undefined)
        await validateBackup(backupFilePath)
    }
    options.onBackupReady(backupFilePath)

    console.log(chalk.green("\n✔ Backup created and validated"));


    if(!shouldRestore){

        console.log(chalk.bold.green("\nBackup completed successfully!"));
        return;
    }


    options.onRestoreStart()
    const destinationName = await createDatabase(localConfig!, restoreDatabaseName!);

    const restoreConfig: PostgresConfig = {
        ...localConfig!,
        database: destinationName
    }

    await restoreBackup(restoreConfig, backupFilePath, async () => {
        if (!await options.confirmRecreate(destinationName)) {
            throw new Error("Restore stopped before recreating the destination database.");
        }
        console.log(
            `\nRecreating destination database ${destinationName}`
        )

        await recreateDatabase(localConfig!, destinationName)

         console.log("Destination database recreated successfully.");
    })

    console.log(chalk.bold.green("\nBackup and restoration completed successfully!"));
}
